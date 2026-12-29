from __future__ import annotations

import time
from datetime import date
from functools import lru_cache
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.exceptions import RequestValidationError
from psycopg.types.json import Jsonb
from pydantic import Field, ValidationError

from .. import research
from ..access import flags_for, mix_restriction, permissions_for, require_permission
from ..auth import CurrentUser, current_user
from ..config import get_settings
from ..db import connection
from ..engine.backtest import BacktestError, BacktestRequest, data_window, run_backtest
from ..engine.compare import UNMEASURED, SavedSeries, compare_series
from ..engine.data import PriceStore, SyntheticPriceStore
from ..engine.metrics import SCORING, verdict_from_summaries
from ..engine.strategies import STRATEGIES
from ..engine.universes import LEVERAGED_FUNDS, UNIVERSES
from ..market.alpaca import AlpacaClient, AlpacaError
from ..market.store import PostgresPriceStore
from ..market.treasury import TreasuryClient, TreasuryError
from ..research import CUSTOM_UNIVERSE

router = APIRouter(prefix="/backtests", tags=["backtests"])

SUMMARY_KEYS = ("total_return", "cagr", "volatility", "sharpe", "max_drawdown", "end_value")


class CreateBacktest(BacktestRequest):
    name: str | None = Field(None, max_length=120)


@lru_cache
def get_price_store() -> PriceStore:
    s = get_settings()
    if s.price_source == "synthetic":
        return SyntheticPriceStore()
    alpaca = None
    if s.alpaca_configured and s.backfill_on_demand:
        alpaca = AlpacaClient(
            s.alpaca_key_id, s.alpaca_secret_key, base_url=s.alpaca_data_url, feed=s.alpaca_feed
        )
    treasury = TreasuryClient() if s.backfill_on_demand else None
    return PostgresPriceStore(alpaca, s.backfill_floor, treasury)


@router.post("", status_code=status.HTTP_201_CREATED)
def create_backtest(
    body: CreateBacktest,
    user: CurrentUser = Depends(require_permission("backtest:run")),
    store: PriceStore = Depends(get_price_store),
) -> dict:
    # Plain `def` endpoint: FastAPI runs it in a worker thread, so a slow backtest
    # doesn't block the event loop.
    strategy_cls = STRATEGIES.get(body.strategy)
    if strategy_cls is None:
        raise HTTPException(422, "unknown strategy")
    if strategy_cls.feature_flag and not flags_for(user).get(strategy_cls.feature_flag, False):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "this strategy is not enabled for you")
    if body.universe.mix and (
        reason := mix_restriction(permissions_for(user), body.universe.resolve())
    ):
        raise HTTPException(403, reason)
    if body.universe.symbols is not None and "backtest:custom_universe" not in permissions_for(
        user
    ):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "custom symbol lists need permission")
    # `params` is a plain dict in the request model, so check it against the strategy's own model
    # here: a failure is then a 422 at `body.params.<name>`, like any other field.
    try:
        strategy_cls.params_model.model_validate(body.params)
    except ValidationError as exc:
        errors = exc.errors(include_url=False)
        raise RequestValidationError(
            [{**e, "loc": ("body", "params", *e["loc"])} for e in errors]
        ) from exc

    request = BacktestRequest.model_validate(body.model_dump(exclude={"name"}))
    started = time.perf_counter()
    try:
        report = run_backtest(request, store)
    except (AlpacaError, TreasuryError) as exc:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, f"market data error: {exc}") from exc
    except (BacktestError, ValueError) as exc:
        raise HTTPException(422, str(exc)) from exc
    duration_ms = int((time.perf_counter() - started) * 1000)

    summary = {k: report["summary"].get(k) for k in SUMMARY_KEYS}
    summary["benchmark_cagr"] = report["benchmark"]["summary"].get("cagr")
    summary["verdict"] = report["verdict"]
    summary["scoring"] = SCORING
    if body.universe.mix:
        summary["mix_label"] = report["config"]["mix_label"]
    if body.universe.preset:
        # The request saves only the key. Keep the symbols handy even if the preset changes.
        summary["symbols"] = report["config"]["symbols"]
    with connection() as conn:
        row = conn.execute(
            """
            insert into public.backtests
              (user_id, name, strategy, request, summary, report, duration_ms)
            values (%s, %s, %s, %s, %s, %s, %s)
            returning id, created_at
            """,
            (
                user.id,
                body.name,
                body.strategy,
                Jsonb(request.model_dump(mode="json")),
                Jsonb(summary),
                Jsonb(report),
                duration_ms,
            ),
        ).fetchone()
    return {
        "id": str(row["id"]),
        "name": body.name,
        "created_at": row["created_at"],
        "duration_ms": duration_ms,
        "old_scoring": False,
        "leveraged": _leveraged(report["config"]["symbols"]),
        "report": report,
    }


BIASED_PRESETS = [u.key for u in UNIVERSES.values() if u.survivorship_biased]

# Whether a run was better risk-adjusted, by its saved verdict (null when either Sharpe is missing).
# Only rows saved before verdicts have none, and their old scoring keeps them out of the filter.
_BETTER_SQL = "(summary #>> '{verdict,better_risk_adjusted}')::boolean"
# The one definition of each list flag: the filters test it and each item carries it.
_OLD_SCORING_SQL = f"(summary ->> 'scoring') is distinct from '{SCORING}'"


def _has_old_scoring(summary: dict) -> bool:
    """`_OLD_SCORING_SQL`, for a row already read."""
    return summary.get("scoring") != SCORING


_BIASED_SQL = "coalesce(request #>> '{universe,preset}' = any(%(biased)s), false)"
_CUSTOM_SQL = "coalesce(jsonb_typeof(request #> '{universe,symbols}') = 'array', false)"
# Only older presets need the large report to recover their original symbols.
_SAVED_SYMBOLS_SQL = """
    case when jsonb_typeof(request #> '{universe,mix}') = 'object'
         then jsonb_path_query_array(request, '$.universe.mix.holdings[*].symbol')
         when jsonb_typeof(request #> '{universe,symbols}') = 'array'
         then request #> '{universe,symbols}'
         else coalesce(summary -> 'symbols', report #> '{config,symbols}') end"""
# Rows saved before the verdict existed need the benchmark's summary from the large report.
_LEGACY_BENCHMARK_SQL = """
    case when summary ? 'verdict' then null
         else report #> '{benchmark,summary}' end as legacy_benchmark"""


def _saved_verdict(summary: dict, legacy_benchmark: dict | None) -> dict:
    """The run's saved verdict, or for a row saved before verdicts, the one its summaries give."""
    verdict = summary.get("verdict")
    return verdict if verdict is not None else verdict_from_summaries(summary, legacy_benchmark)


def _like_pattern(text: str) -> str:
    """A case-insensitive LIKE pattern matching `text` anywhere, its wildcards taken literally."""
    escaped = text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


@router.get("")
def list_backtests(
    user: CurrentUser = Depends(current_user),
    q: str | None = Query(
        None,
        max_length=120,
        description="Part of the backtest's name, or of its strategy's label for an unnamed "
        "backtest, which lists show under that label.",
    ),
    strategy: str | None = Query(None, max_length=64),
    universe: str | None = Query(
        None, max_length=64, description="A preset's key, `custom` or `mix`."
    ),
    verdict: Literal["better", "worse"] | None = Query(
        None,
        description="Better or worse risk-adjusted. A run on a survivorship-biased universe, or "
        "with old scoring, matches neither, as its list badge shows no verdict.",
    ),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
) -> dict:
    """A page of the caller's backtests, newest first, and how many match the filters."""
    where = ["user_id = %(user_id)s"]
    params: dict = {"user_id": user.id, "biased": BIASED_PRESETS}
    if q:
        where.append("(name ilike %(q)s or (name is null and strategy = any(%(labelled)s)))")
        params["q"] = _like_pattern(q)
        params["labelled"] = [k for k, s in STRATEGIES.items() if q.lower() in s.label.lower()]
    if strategy:
        where.append("strategy = %(strategy)s")
        params["strategy"] = strategy
    if universe == CUSTOM_UNIVERSE:
        where.append(_CUSTOM_SQL)
    elif universe == "mix":
        where.append("jsonb_typeof(request #> '{universe,mix}') = 'object'")
    elif universe:
        where.append("request #>> '{universe,preset}' = %(universe)s")
        params["universe"] = universe
    if verdict:
        where.append(f"not {_BIASED_SQL}")
        where.append(f"not ({_OLD_SCORING_SQL})")
        where.append(f"{_BETTER_SQL} = %(better)s")
        params["better"] = verdict == "better"
    matching = " and ".join(where)

    with connection() as conn:
        total = conn.execute(
            f"select count(*) as n from public.backtests where {matching}", params
        ).fetchone()["n"]
        rows = conn.execute(
            f"""
            select id, name, strategy, summary, created_at, duration_ms,
                   request -> 'universe' as universe,
                   {_SAVED_SYMBOLS_SQL} as saved_symbols,
                   request ->> 'start_date' as start_date,
                   request ->> 'end_date' as end_date,
                   request ->> 'starting_cash' as starting_cash,
                   (request ->> 'risk_level')::int as risk_level,
                   -- Set on backtests saved on the old five-level dial (#22).
                   (request ->> 'legacy_risk_level')::int as legacy_risk_level,
                   (request ->> 'holdout_years')::int as holdout_years,
                   {_BIASED_SQL} as biased,
                   {_CUSTOM_SQL} as custom,
                   {_OLD_SCORING_SQL} as old_scoring,
                   {_LEGACY_BENCHMARK_SQL}
            from public.backtests where {matching}
            order by created_at desc, id desc limit %(limit)s offset %(offset)s
            """,
            {**params, "limit": limit, "offset": offset},
        ).fetchall()
    return {"items": [_list_item(r) for r in rows], "total": total}


def _leveraged(symbols: list[str] | None) -> bool:
    return not LEVERAGED_FUNDS.isdisjoint(symbols or ())


def _list_item(row: dict) -> dict:
    summary = dict(row["summary"])
    verdict = _saved_verdict(summary, row["legacy_benchmark"])
    summary.pop("verdict", None)
    summary.pop("scoring", None)
    summary.pop("symbols", None)
    item = {k: v for k, v in row.items() if k not in ("legacy_benchmark", "saved_symbols")}
    item["leveraged"] = _leveraged(row["saved_symbols"])
    if "mix_label" in summary:
        item["mix_label"] = summary.pop("mix_label")
    return {**item, "id": str(row["id"]), "summary": summary, "verdict": verdict}


def _with_derived_fields(report: dict) -> dict:
    """Reports saved before the verdict or the data window existed get them derived from what
    they stored: the verdict from their summaries, the data window from their series' dates."""
    report = dict(report)
    if "verdict" not in report:
        report["verdict"] = verdict_from_summaries(
            report["summary"], report["benchmark"]["summary"]
        )
    if "data_window" not in report:
        dates = report["series"]["dates"]
        report["data_window"] = data_window(
            date.fromisoformat(dates[0]), date.fromisoformat(dates[-1])
        )
    return report


def _visible(row: dict | None, user: CurrentUser) -> dict:
    """The backtest row, when the caller may see it: their own, or any for the admin."""
    # 404 (not 403) for other people's backtests so IDs can't be probed.
    if row is None or (row["user_id"] != user.id and not user.is_admin):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "backtest not found")
    return row


def _owned(conn, backtest_id: UUID, user: CurrentUser) -> dict:
    row = conn.execute("select * from public.backtests where id = %s", (backtest_id,)).fetchone()
    return _visible(row, user)


MIN_COMPARED, MAX_COMPARED = 2, 4


def _compare_order(run: dict) -> tuple:
    """Ranked runs first, by Sharpe edge; then those with no edge; then biased runs, so that
    hindsight can never put one first; and runs with old scoring always last."""
    edge = run["sharpe_edge"]
    return (
        run["old_scoring"],
        run["biased"],
        not run["ranked"],
        -edge if edge is not None else 0.0,
    )


@router.get("/compare")
def compare_backtests(
    user: CurrentUser = Depends(current_user),
    store: PriceStore = Depends(get_price_store),
    ids: list[UUID] = Query(
        [], description=f"{MIN_COMPARED} to {MAX_COMPARED} of the caller's backtests, each once."
    ),
) -> dict:
    """The backtests re-measured over the dates they all share, against their benchmark, with
    growth and drawdown series rescaled to $10,000. Every run is scored by today's rules, but one
    with old scoring keeps a growth in which its cash earned nothing, so it is never ranked.
    `shared_window` is null when they share fewer than two dates, too few to measure a return,
    and then no run carries figures."""
    if not MIN_COMPARED <= len(ids) <= MAX_COMPARED:
        raise HTTPException(422, f"compare {MIN_COMPARED} to {MAX_COMPARED} backtests")
    if len(set(ids)) != len(ids):
        raise HTTPException(422, "name each backtest once")
    with connection() as conn:
        rows = conn.execute(
            f"""
            select id, user_id, name, strategy, created_at,
                   report -> 'config' as config,
                   report -> 'series' as series,
                   report #>> '{{benchmark,symbol}}' as benchmark_symbol,
                   {_BIASED_SQL} as biased,
                   {_CUSTOM_SQL} as custom,
                   {_OLD_SCORING_SQL} as old_scoring
            from public.backtests where id = any(%(ids)s)
            """,
            {"ids": ids, "biased": BIASED_PRESETS},
        ).fetchall()
    by_id = {row["id"]: row for row in rows}
    ordered = [_visible(by_id.get(backtest_id), user) for backtest_id in ids]
    if len({row["benchmark_symbol"] for row in ordered}) > 1:
        raise HTTPException(422, "these backtests use different benchmarks")
    # The first run's benchmark measures them all, and in an old run's, cash earned nothing.
    ordered.sort(key=lambda row: row["old_scoring"])

    saved = [
        SavedSeries(r["series"]["dates"], r["series"]["equity"], r["series"]["benchmark"])
        for r in ordered
    ]
    try:
        measured = compare_series(saved, store.tbill_yields)
    except TreasuryError as exc:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, f"market data error: {exc}") from exc
    except BacktestError as exc:
        raise HTTPException(422, str(exc)) from exc
    runs = []
    for i, row in enumerate(ordered):
        series = row["series"]
        figures = measured["runs"][i] if measured else UNMEASURED
        runs.append(
            {
                "id": str(row["id"]),
                "name": row["name"],
                "strategy": row["strategy"],
                "created_at": row["created_at"],
                "config": row["config"],
                "leveraged": _leveraged(row["config"]["symbols"]),
                "biased": row["biased"],
                "custom": row["custom"],
                "old_scoring": row["old_scoring"],
                "ranked": research.is_ranked(
                    biased=row["biased"],
                    old_scoring=row["old_scoring"],
                    sharpe_edge=figures["sharpe_edge"],
                ),
                "window": {"first_date": series["dates"][0], "last_date": series["dates"][-1]},
                **figures,
            }
        )
    runs.sort(key=_compare_order)
    return {
        "shared_window": measured["shared_window"] if measured else None,
        "dates": measured["dates"] if measured else [],
        "benchmark": (
            {"symbol": ordered[0]["benchmark_symbol"], **measured["benchmark"]}
            if measured
            else None
        ),
        "runs": runs,
    }


def _saved_run(row: dict) -> research.SavedRun:
    return research.SavedRun(
        id=row["id"],
        name=row["name"],
        strategy=row["strategy"],
        created_at=row["created_at"],
        universe=row["universe"],
        mix_label=row["summary"].get("mix_label"),
        leveraged=_leveraged(row["saved_symbols"]),
        biased=row["biased"],
        custom=row["custom"],
        old_scoring=row["old_scoring"],
        holdout_years=row["holdout_years"],
        verdict=_saved_verdict(row["summary"], row["legacy_benchmark"]),
    )


def _holdout_verdicts(conn, ids: list[UUID]) -> dict[UUID, dict]:
    """The holdout verdict of each of these runs that had a holdout."""
    rows = conn.execute(
        """
        select id, report #> '{holdout,verdict}' as verdict
        from public.backtests where id = any(%s) and report #> '{holdout,verdict}' is not null
        """,
        (ids,),
    ).fetchall()
    return {row["id"]: row["verdict"] for row in rows}


@router.get("/summary")
def summarise_backtests(user: CurrentUser = Depends(current_user)) -> dict:
    """The caller's research so far, over all of their runs: what Overview and Research show.
    Only the caller's own runs count, the admin's included."""
    with connection() as conn:
        rows = conn.execute(
            f"""
            select id, name, strategy, created_at,
                   {_SAVED_SYMBOLS_SQL} as saved_symbols,
                   case when jsonb_typeof(request #> '{{universe,mix}}') = 'object' then 'mix'
                        else coalesce(request #>> '{{universe,preset}}', %(custom)s)
                   end as universe,
                   (request ->> 'holdout_years')::int as holdout_years,
                   {_BIASED_SQL} as biased,
                   {_CUSTOM_SQL} as custom,
                   {_OLD_SCORING_SQL} as old_scoring,
                   summary,
                   {_LEGACY_BENCHMARK_SQL}
            from public.backtests where user_id = %(user_id)s
            """,
            {"user_id": user.id, "biased": BIASED_PRESETS, "custom": CUSTOM_UNIVERSE},
        ).fetchall()
        runs = [_saved_run(row) for row in rows]
        ranked, recent = research.ranking(runs), research.feed(runs)
        # Holdout verdicts live in the large report, so only the runs that show one read it.
        holdouts = _holdout_verdicts(conn, [run.id for run in recent + ranked[:1]])
    return {
        "ranking": [run.entry() for run in ranked],
        "biased": [run.entry() for run in research.biased(runs)],
        "old_scoring": [run.entry() for run in research.old_scoring(runs)],
        "strategies": research.strategy_figures(runs),
        "grid": research.grid(runs),
        "feed": [research.feed_item(run, holdouts.get(run.id)) for run in recent],
        "top_runs": research.top_runs(ranked),
        "road": research.road(ranked, holdouts.get(ranked[0].id) if ranked else None),
    }


@router.get("/{backtest_id}")
def get_backtest(backtest_id: UUID, user: CurrentUser = Depends(current_user)) -> dict:
    with connection() as conn:
        row = _owned(conn, backtest_id, user)
    return {
        "id": str(row["id"]),
        "name": row["name"],
        "created_at": row["created_at"],
        "duration_ms": row["duration_ms"],
        "old_scoring": _has_old_scoring(row["summary"]),
        "leveraged": _leveraged(row["report"]["config"]["symbols"]),
        "report": _with_derived_fields(row["report"]),
    }


@router.delete("/{backtest_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_backtest(backtest_id: UUID, user: CurrentUser = Depends(current_user)) -> None:
    with connection() as conn:
        row = _owned(conn, backtest_id, user)
        conn.execute("delete from public.backtests where id = %s", (row["id"],))
