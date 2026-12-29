"""API + database integration tests (need TEST_DATABASE_URL; see conftest.py)."""

from __future__ import annotations

import math
import shutil
import statistics
from dataclasses import dataclass
from datetime import UTC, date, datetime

import pandas as pd
import psycopg
import pytest
from conftest import MIGRATIONS, auth, make_user, token_for
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from tirelessinvest.engine.backtest import BacktestRequest, run_backtest
from tirelessinvest.engine.data import SyntheticPriceStore
from tirelessinvest.engine.metrics import performance, verdict_from_summaries
from tirelessinvest.engine.risk import LEGACY_RISK_PRESETS
from tirelessinvest.jobs.migrate import apply_migrations

BACKTEST = {
    "strategy": "momentum",
    "universe": {"preset": "multi_asset"},
    "start_date": "2019-01-01",
    "end_date": "2023-12-31",
    "starting_cash": 25_000,
    "risk_level": 3,
}


def test_health_reports_the_running_commit(client, monkeypatch):
    monkeypatch.setenv("RAILWAY_GIT_COMMIT_SHA", "fab06b3e1f")
    assert client.get("/health").json() == {"status": "ok", "commit": "fab06b3e1f"}


def test_health_reports_no_commit_outside_railway(client, monkeypatch):
    monkeypatch.delenv("RAILWAY_GIT_COMMIT_SHA", raising=False)
    assert client.get("/health").json() == {"status": "ok", "commit": None}


def test_requests_without_valid_token_are_rejected(client, db):
    assert client.get("/me").status_code == 401
    assert client.get("/me", headers=auth("garbage")).status_code == 401
    user_id, _ = make_user(db)
    wrong_key = token_for(
        user_id,
        "x@example.test",
        app_metadata={},
        secret="another-secret-that-is-32-characters-long",
    )
    assert client.get("/me", headers=auth(wrong_key)).status_code == 401
    expired = token_for(user_id, "x@example.test", app_metadata={}, expires_in=-60)
    assert client.get("/me", headers=auth(expired)).status_code == 401


def test_user_metadata_cannot_grant_admin(client, db):
    """Users can edit their own user_metadata, so it must never confer the admin role."""
    user_id, _ = make_user(db)
    sneaky = token_for(user_id, "x@example.test", app_metadata={}, user_metadata={"role": "admin"})
    me = client.get("/me", headers=auth(sneaky)).json()
    assert me["is_admin"] is False
    assert client.get("/admin/users", headers=auth(sneaky)).status_code == 403


@pytest.mark.parametrize("invited", [False, True], ids=["created", "invited"])
def test_new_user_receives_default_permissions(client, db, invited):
    """Sign-up is closed, so accounts come from Supabase invitations (or the dashboard). Either
    way the user is a new auth.users row, and gets the defaults."""
    _, token = make_user(db, invited=invited)
    me = client.get("/me", headers=auth(token)).json()
    assert me["permissions"] == ["backtest:run"]
    assert me["flags"] == {"live_trading": False, "strategy.mean_reversion": False}


def test_me_reports_when_the_account_was_created_and_its_saved_backtests(client, db):
    """Account's profile reads both from /me. The count is the caller's own runs only, so a user
    with none reads 0 while another user has some."""
    alice_id, alice = make_user(db)
    bob_id, bob = make_user(db)
    alice_joined = datetime(2026, 11, 12, 9, 30, tzinfo=UTC)
    bob_joined = datetime(2026, 11, 20, 18, 5, tzinfo=UTC)
    for user_id, joined in ((alice_id, alice_joined), (bob_id, bob_joined)):
        db.execute("update auth.users set created_at = %s where id = %s", (joined, user_id))
    save_run(db, alice_id, "first", sharpe=0.8)
    save_run(db, alice_id, "second", sharpe=0.4)

    me = client.get("/me", headers=auth(alice)).json()
    assert datetime.fromisoformat(me["created_at"]) == alice_joined
    assert me["backtest_count"] == 2

    me = client.get("/me", headers=auth(bob)).json()
    assert datetime.fromisoformat(me["created_at"]) == bob_joined
    assert me["backtest_count"] == 0


def test_backtest_lifecycle_and_isolation(client, db):
    _, alice = make_user(db)
    _, bob = make_user(db)
    created = client.post("/backtests", json={**BACKTEST, "name": "first"}, headers=auth(alice))
    assert created.status_code == 201, created.text
    body = created.json()
    report = body["report"]
    assert report["summary"]["start_value"] == 25_000
    assert len(report["series"]["dates"]) == len(report["series"]["equity"])

    listed = client.get("/backtests", headers=auth(alice)).json()["items"]
    assert [b["id"] for b in listed] == [body["id"]]
    assert listed[0]["summary"]["cagr"] is not None

    # Bob can't see or delete Alice's backtest, and gets 404 rather than 403.
    assert client.get("/backtests", headers=auth(bob)).json() == {"items": [], "total": 0}
    assert client.get(f"/backtests/{body['id']}", headers=auth(bob)).status_code == 404
    assert client.delete(f"/backtests/{body['id']}", headers=auth(bob)).status_code == 404

    assert client.delete(f"/backtests/{body['id']}", headers=auth(alice)).status_code == 204
    assert client.get("/backtests", headers=auth(alice)).json() == {"items": [], "total": 0}


MULTI_ASSET = {"preset": "multi_asset", "symbols": None}


def save_run(
    conn,
    user_id: str,
    name: str | None,
    *,
    strategy: str = "momentum",
    universe: dict = MULTI_ASSET,
    sharpe: float | None,
    benchmark_sharpe: float = 0.6,
    holdout_years: int | None = None,
    holdout_sharpe: float | None = None,
    old_scoring: bool = False,
    saved_before_verdicts: bool = False,
) -> str:
    """Save a backtest row holding only what History and the summary read, as the API stores
    it, and return its ID. With `old_scoring`, it was scored before cash earned the T-bill rate
    (#275). With `saved_before_verdicts`, which was earlier still, the row has no verdict and the
    list derives one from its report. With `holdout_years`, the report's holdout section has a
    Sharpe of `holdout_sharpe` against the benchmark's whole-period one."""
    request = {**BACKTEST, "strategy": strategy, "universe": universe}
    request["holdout_years"] = holdout_years
    summary = {"sharpe": sharpe, "cagr": 0.07, "end_value": 30_000.0, "max_drawdown": -0.2}
    benchmark = {"sharpe": benchmark_sharpe, "cagr": 0.06}
    report: dict = {"benchmark": {"summary": benchmark}}
    if not saved_before_verdicts:
        summary["verdict"] = verdict_from_summaries(summary, benchmark)
        if not old_scoring:
            summary["scoring"] = 2
    if holdout_years is not None:
        held_out = {"sharpe": holdout_sharpe, "cagr": 0.05}
        report["holdout"] = {"verdict": verdict_from_summaries(held_out, benchmark)}
    return str(
        conn.execute(
            """
            insert into public.backtests
              (user_id, name, strategy, request, summary, report, duration_ms)
            values (%s, %s, %s, %s, %s, %s, 1)
            returning id
            """,
            (user_id, name, strategy, Jsonb(request), Jsonb(summary), Jsonb(report)),
        ).fetchone()[0]
    )


def save_series_run(
    conn,
    user_id: str,
    name: str,
    equity: list[float],
    *,
    universe: dict = MULTI_ASSET,
    benchmark: str = "SPY",
    start: str = "2020-01-02",
    old_scoring: bool = False,
    spy: list[float] | None = None,
) -> str:
    """Save a backtest row holding only what Compare reads: its equity, from `start` on business
    days, against `spy`, or else a benchmark that climbs steadily with small swings. Return its
    ID."""
    dates = [d.date().isoformat() for d in pd.bdate_range(start, periods=len(equity))]
    spy = spy or [100.0 * (1.0003**i) * (1 + 0.004 * math.sin(i * 0.9)) for i in range(len(equity))]
    request = {**BACKTEST, "universe": universe, "benchmark": benchmark}
    report = {
        "config": {**request, "symbols": ["SPY", "TLT"], "rebalance": "monthly"},
        "benchmark": {"symbol": benchmark, "summary": {}},
        "series": {"dates": dates, "equity": equity, "benchmark": spy},
    }
    return str(
        conn.execute(
            """
            insert into public.backtests
              (user_id, name, strategy, request, summary, report, duration_ms)
            values (%s, %s, 'momentum', %s, %s, %s, 1)
            returning id
            """,
            (
                user_id,
                name,
                Jsonb(request),
                Jsonb({} if old_scoring else {"scoring": 2}),
                Jsonb(report),
            ),
        ).fetchone()[0]
    )


@dataclass
class History:
    alice: str
    bob: str
    alice_id: str


# Alice's runs, newest first. Better or worse is the run's Sharpe against SPY's 0.6.
ALICE_RUNS = [
    "Old trend",  # better by its own figures, but old scoring: saved before verdicts existed
    "Flat line",  # no Sharpe, so not comparable
    "SPY_TLT 60/40",  # better, on a custom list, with a holdout that was worse
    "Mega-cap momentum",  # better, on a survivorship-biased universe
    "Momentum top 3 sectors",  # worse
    "Trend 200d, multi-asset",  # better
    None,  # worse, unnamed: History shows its strategy's label, "Short-term mean reversion"
]


@pytest.fixture
def history(db) -> History:
    alice_id, alice = make_user(db)
    bob_id, bob = make_user(db)
    save_run(
        db,
        alice_id,
        None,
        strategy="mean_reversion",
        universe={"preset": "us_index", "symbols": None},
        sharpe=0.5,
    )
    save_run(db, alice_id, "Trend 200d, multi-asset", strategy="sma_trend", sharpe=0.84)
    save_run(
        db,
        alice_id,
        "Momentum top 3 sectors",
        universe={"preset": "us_sectors", "symbols": None},
        sharpe=0.4,
    )
    save_run(
        db,
        alice_id,
        "Mega-cap momentum",
        universe={"preset": "mega_caps_today", "symbols": None},
        sharpe=0.92,
    )
    save_run(
        db,
        alice_id,
        "SPY_TLT 60/40",
        strategy="fixed_weights",
        universe={"preset": None, "symbols": ["SPY", "TLT"]},
        sharpe=0.7,
        holdout_years=2,
        holdout_sharpe=0.3,
    )
    save_run(
        db,
        alice_id,
        "Flat line",
        strategy="fixed_weights",
        universe={"preset": "us_index", "symbols": None},
        sharpe=None,
    )
    save_run(
        db,
        alice_id,
        "Old trend",
        strategy="sma_trend",
        universe={"preset": "us_index", "symbols": None},
        sharpe=0.9,
        saved_before_verdicts=True,
    )
    # Bob's run matches Alice's first by name, strategy, universe and verdict.
    save_run(db, bob_id, "Trend 200d, multi-asset", strategy="sma_trend", sharpe=0.84)
    return History(alice, bob, alice_id)


@pytest.mark.parametrize(
    ("query", "expected"),
    [
        ({}, set(ALICE_RUNS)),
        ({"q": "MOMENTUM"}, {"Momentum top 3 sectors", "Mega-cap momentum"}),
        # LIKE's wildcards in a search are plain characters.
        ({"q": "_"}, {"SPY_TLT 60/40"}),
        ({"q": "%"}, set()),
        # An unnamed run is found by the strategy label shown in its place, a named one isn't.
        ({"q": "REVERSION"}, {None}),
        ({"q": "trend following"}, set()),
        ({"strategy": "momentum"}, {"Momentum top 3 sectors", "Mega-cap momentum"}),
        ({"universe": "us_sectors"}, {"Momentum top 3 sectors"}),
        ({"universe": "custom"}, {"SPY_TLT 60/40"}),
        # Neither a biased run nor one with old scoring is Better or Worse, nor one with no Sharpe.
        ({"verdict": "better"}, {"Trend 200d, multi-asset", "SPY_TLT 60/40"}),
        ({"verdict": "worse"}, {"Momentum top 3 sectors", None}),
        ({"strategy": "momentum", "verdict": "better"}, set()),
        ({"q": "trend", "universe": "multi_asset"}, {"Trend 200d, multi-asset"}),
    ],
    ids=[
        "none",
        "search",
        "search-underscore",
        "search-percent",
        "search-unnamed-by-strategy-label",
        "search-named-not-by-strategy-label",
        "strategy",
        "universe",
        "custom-universe",
        "better",
        "worse",
        "strategy-and-verdict",
        "search-and-universe",
    ],
)
def test_history_filters_and_search_set_the_items_and_total(client, history, query, expected):
    body = client.get("/backtests", params=query, headers=auth(history.alice)).json()
    assert {item["name"] for item in body["items"]} == expected
    # Bob's look-alike run would make the total one too many.
    assert body["total"] == len(expected)


def test_history_pages_keep_the_total(client, history):
    def page(**params) -> dict:
        return client.get("/backtests", params=params, headers=auth(history.alice)).json()

    first, rest = page(limit=4), page(limit=4, offset=4)
    assert (first["total"], rest["total"]) == (7, 7)
    assert [item["name"] for item in first["items"] + rest["items"]] == ALICE_RUNS
    assert page(limit=4, offset=10) == {"items": [], "total": 7}

    better = page(verdict="better", limit=1)
    assert ([item["name"] for item in better["items"]], better["total"]) == (["SPY_TLT 60/40"], 2)


def test_history_verdict_filters_take_ties_as_worse_and_leave_old_scoring_out(client, db):
    """Equal Sharpe ratios are not better, as `verdict_from_summaries` gives for the badge."""
    user_id, token = make_user(db)
    save_run(db, user_id, "Tie", sharpe=0.6, benchmark_sharpe=0.6)
    save_run(db, user_id, "Old, better", sharpe=0.9, old_scoring=True)
    save_run(db, user_id, "Old, worse", sharpe=0.3, old_scoring=True)

    def names(**params) -> list:
        body = client.get("/backtests", params=params, headers=auth(token)).json()
        assert body["total"] == len(body["items"])
        return [item["name"] for item in body["items"]]

    assert (names(verdict="worse"), names(verdict="better")) == (["Tie"], [])
    assert names() == ["Old, worse", "Old, better", "Tie"]


def test_history_labels_runs_with_old_scoring_and_keeps_their_figures(client, history):
    items = client.get("/backtests", headers=auth(history.alice)).json()["items"]
    assert [i["name"] for i in items if i["old_scoring"]] == ["Old trend"]
    [old] = [i for i in items if i["old_scoring"]]
    assert (old["verdict"]["sharpe"], old["verdict"]["benchmark_sharpe"]) == (0.9, 0.6)
    assert all("scoring" not in i["summary"] for i in items)


def test_history_pages_runs_saved_at_the_same_instant_without_repeats(client, db):
    user_id, token = make_user(db)
    for name in ("a", "b", "c"):
        save_run(db, user_id, name, sharpe=0.7)
    db.execute(
        "update public.backtests set created_at = '2026-11-30T12:00:00Z' where user_id = %s",
        (user_id,),
    )
    ids = [
        row[0]
        for row in db.execute(
            "select id::text from public.backtests where user_id = %s order by id desc",
            (user_id,),
        ).fetchall()
    ]

    pages = [
        client.get("/backtests", params={"limit": 1, "offset": n}, headers=auth(token)).json()
        for n in range(3)
    ]
    assert [page["items"][0]["id"] for page in pages] == ids


def test_history_items_carry_holdout_years_and_universe_flags(client, history):
    items = client.get("/backtests", headers=auth(history.alice)).json()["items"]
    fields = {i["name"]: (i["holdout_years"], i["biased"], i["custom"]) for i in items}
    assert fields["SPY_TLT 60/40"] == (2, False, True)
    assert fields["Mega-cap momentum"] == (None, True, False)
    assert fields["Trend 200d, multi-asset"] == (None, False, False)


def test_history_shows_only_the_callers_runs(client, history):
    body = client.get("/backtests", params={"q": "trend"}, headers=auth(history.bob)).json()
    assert ([item["name"] for item in body["items"]], body["total"]) == (
        ["Trend 200d, multi-asset"],
        1,
    )


def test_history_rejects_an_unknown_verdict_filter(client, history):
    r = client.get("/backtests", params={"verdict": "best"}, headers=auth(history.alice))
    assert r.status_code == 422


def summary(client, token: str) -> dict:
    r = client.get("/backtests/summary", headers=auth(token))
    assert r.status_code == 200, r.text
    return r.json()


def test_summary_of_a_user_with_no_runs_is_empty(client, db):
    _, token = make_user(db)
    assert summary(client, token) == {
        "ranking": [],
        "biased": [],
        "old_scoring": [],
        "strategies": {},
        "grid": [],
        "feed": [],
        "top_runs": [],
        "road": None,
    }


def test_summary_ranks_runs_by_sharpe_edge(client, history):
    ranking = summary(client, history.alice)["ranking"]
    # Each run's Sharpe less SPY's 0.6.
    assert [(r["name"], r["sharpe_edge"]) for r in ranking] == [
        ("Trend 200d, multi-asset", pytest.approx(0.24)),
        ("SPY_TLT 60/40", pytest.approx(0.1)),
        (None, pytest.approx(-0.1)),
        ("Momentum top 3 sectors", pytest.approx(-0.2)),
    ]
    trend = ranking[0]
    assert (trend["strategy"], trend["universe"], trend["biased"], trend["custom"]) == (
        "sma_trend",
        "multi_asset",
        False,
        False,
    )


def test_summary_ranks_the_newer_of_two_runs_with_the_same_edge_first(client, db):
    user_id, token = make_user(db)
    save_run(db, user_id, "Older", sharpe=0.8)
    save_run(db, user_id, "Newer", sharpe=0.8)
    ranking = summary(client, token)["ranking"]
    assert [r["name"] for r in ranking] == ["Newer", "Older"]


def test_summary_returns_biased_runs_beside_the_ranking_never_in_it(client, history):
    body = summary(client, history.alice)
    # Mega-cap momentum's edge, 0.32, would top the ranking.
    assert "Mega-cap momentum" not in {r["name"] for r in body["ranking"]}
    assert [(r["name"], r["sharpe_edge"], r["biased"]) for r in body["biased"]] == [
        ("Mega-cap momentum", pytest.approx(0.32), True)
    ]
    assert body["biased"][0]["universe"] == "mega_caps_today"


def test_summary_returns_old_scoring_runs_beside_the_ranking_never_in_it(client, db):
    user_id, token = make_user(db)
    mega_caps = {"preset": "mega_caps_today", "symbols": None}
    save_run(db, user_id, "New", sharpe=0.7)
    save_run(db, user_id, "Old", sharpe=2.0, old_scoring=True, holdout_years=2, holdout_sharpe=1.5)
    save_run(db, user_id, "Old and biased", sharpe=3.0, old_scoring=True, universe=mega_caps)
    save_run(db, user_id, "Biased", sharpe=0.9, universe=mega_caps)
    body = summary(client, token)

    # Every run is listed once, and only the new one counts as a result.
    assert [r["name"] for r in body["ranking"]] == ["New"]
    assert [(r["name"], r["old_scoring"]) for r in body["biased"]] == [("Biased", False)]
    assert [(r["name"], r["biased"], r["old_scoring"]) for r in body["old_scoring"]] == [
        ("Old and biased", True, True),
        ("Old", False, True),
    ]
    assert [r["name"] for r in body["top_runs"]] == ["New"]
    assert (body["road"]["run"]["name"], body["road"]["holdout_verdict"]) == ("New", None)
    assert body["strategies"]["momentum"] == {
        "runs": 4,
        "ranked": 1,
        "old_scoring": 2,
        "beat_benchmark": 1,
        "best_sharpe_edge": pytest.approx(0.1),
    }
    cells = {
        c["universe"]: (c["runs"], c["old_scoring"], c["best_sharpe_edge"]) for c in body["grid"]
    }
    assert cells == {
        "multi_asset": (2, 1, pytest.approx(0.1)),
        "mega_caps_today": (2, 1, pytest.approx(0.3)),
    }
    flags = {item["name"]: item["old_scoring"] for item in body["feed"]}
    assert flags == {"New": False, "Old": True, "Old and biased": True, "Biased": False}


def test_summary_ranks_nothing_while_every_run_has_old_scoring(client, db):
    user_id, token = make_user(db)
    save_run(db, user_id, "Old", sharpe=2.0, old_scoring=True)
    body = summary(client, token)
    assert (body["ranking"], body["top_runs"], body["road"]) == ([], [], None)
    figures = body["strategies"]["momentum"]
    assert (figures["runs"], figures["ranked"], figures["best_sharpe_edge"]) == (1, 0, None)
    assert body["grid"][0]["best_sharpe_edge"] is None


def test_summary_ranks_custom_list_runs_and_flags_them(client, history):
    ranking = summary(client, history.alice)["ranking"]
    custom = [(r["name"], r["universe"], r["custom"]) for r in ranking if r["custom"]]
    assert custom == [("SPY_TLT 60/40", "custom", True)]


def test_summary_leaves_runs_with_no_comparable_verdict_unranked(client, history):
    body = summary(client, history.alice)
    listed = {r["name"] for r in body["ranking"] + body["biased"]}
    assert "Flat line" not in listed


def test_summary_ranks_a_holdout_run_on_its_whole_period(client, history):
    ranking = summary(client, history.alice)["ranking"]
    held_out = next(r for r in ranking if r["name"] == "SPY_TLT 60/40")
    # Its holdout's edge is -0.3; the whole period's, which its headline verdict uses, is 0.1.
    assert (held_out["sharpe_edge"], held_out["holdout_years"]) == (pytest.approx(0.1), 2)
    assert [r["name"] for r in ranking].index("SPY_TLT 60/40") == 1


def test_summary_gives_each_strategys_runs_best_edge_and_ranked_runs_beating_spy(client, history):
    figures = {
        key: (s["runs"], s["best_sharpe_edge"], s["beat_benchmark"], s["ranked"])
        for key, s in summary(client, history.alice)["strategies"].items()
    }
    assert figures == {
        # The old-scoring run counts as a run, and not in the best edge or the ranked runs.
        "sma_trend": (2, pytest.approx(0.24), 1, 1),
        # So does the biased run.
        "momentum": (2, pytest.approx(-0.2), 0, 1),
        # And the run with no comparable verdict.
        "fixed_weights": (2, pytest.approx(0.1), 1, 1),
        "mean_reversion": (1, pytest.approx(-0.1), 0, 1),
    }


def test_summary_grid_gives_each_strategy_and_universe_tried_its_runs_and_best_edge(
    client, db, history
):
    save_run(db, history.alice_id, "Trend 200d, slower", strategy="sma_trend", sharpe=0.7)
    cells = {
        (c["strategy"], c["universe"]): (c["runs"], c["best_sharpe_edge"], c["biased"])
        for c in summary(client, history.alice)["grid"]
    }
    assert cells == {
        ("sma_trend", "multi_asset"): (2, pytest.approx(0.24), False),
        # Its only run has old scoring.
        ("sma_trend", "us_index"): (1, None, False),
        ("momentum", "us_sectors"): (1, pytest.approx(-0.2), False),
        # Flagged, so Overview shows its edge only beside the ranking.
        ("momentum", "mega_caps_today"): (1, pytest.approx(0.32), True),
        # Custom lists share one column.
        ("fixed_weights", "custom"): (1, pytest.approx(0.1), False),
        # A run with no comparable verdict has no edge to be best.
        ("fixed_weights", "us_index"): (1, None, False),
        ("mean_reversion", "us_index"): (1, pytest.approx(-0.1), False),
    }


def test_summary_feed_lists_the_five_newest_runs_with_verdicts_and_holdouts(client, history):
    feed = summary(client, history.alice)["feed"]
    assert [item["name"] for item in feed] == ALICE_RUNS[:5]
    by_name = {item["name"]: item for item in feed}

    held_out = by_name["SPY_TLT 60/40"]
    assert (held_out["strategy"], held_out["universe"], held_out["custom"]) == (
        "fixed_weights",
        "custom",
        True,
    )
    assert held_out["verdict"]["better_risk_adjusted"] is True
    assert (held_out["holdout_years"], held_out["holdout_verdict"]["better_risk_adjusted"]) == (
        2,
        False,
    )
    # Saved before verdicts: one is derived. No holdout, so no holdout verdict.
    old = by_name["Old trend"]
    assert (old["verdict"]["better_risk_adjusted"], old["holdout_verdict"]) == (True, None)
    assert old["created_at"] > by_name["Flat line"]["created_at"]
    # The list's badge reads the flag, so a biased run never shows as better.
    assert by_name["Mega-cap momentum"]["biased"] is True
    assert by_name["Flat line"]["verdict"]["comparable"] is False


def test_summary_top_runs_are_the_two_highest_ranked(client, history):
    body = summary(client, history.alice)
    # Not the biased run or the one with old scoring, whose edges are higher than both.
    assert [run["name"] for run in body["top_runs"]] == ["Trend 200d, multi-asset", "SPY_TLT 60/40"]


def test_summary_road_follows_the_top_ranked_run_without_a_holdout(client, history):
    road = summary(client, history.alice)["road"]
    assert road["run"]["name"] == "Trend 200d, multi-asset"
    assert road["sharpe_edge"] == pytest.approx(0.24)
    assert (road["holdout_years"], road["holdout_verdict"]) == (None, None)


def test_summary_road_gives_the_top_ranked_runs_holdout_verdict(client, db):
    user_id, token = make_user(db)
    top = save_run(db, user_id, "Held out", sharpe=0.9, holdout_years=3, holdout_sharpe=0.8)
    # A newer run, so the feed's holdout lookups alone would miss the top run's.
    for n in range(5):
        save_run(db, user_id, f"Later {n}", sharpe=0.65)
    road = summary(client, token)["road"]
    assert road["run"] == {"id": top, "name": "Held out"}
    assert road["sharpe_edge"] == pytest.approx(0.3)
    assert road["holdout_years"] == 3
    assert road["holdout_verdict"]["better_risk_adjusted"] is True


def test_summary_has_no_road_or_top_runs_without_a_ranked_run(client, db):
    user_id, token = make_user(db)
    save_run(db, user_id, "Biased", universe={"preset": "mega_caps_today"}, sharpe=0.9)
    save_run(db, user_id, "Flat", sharpe=None)
    body = summary(client, token)
    assert (body["ranking"], body["top_runs"], body["road"]) == ([], [], None)
    assert len(body["feed"]) == 2


def test_summary_counts_only_the_callers_runs(client, db, history):
    bob = summary(client, history.bob)
    assert [r["name"] for r in bob["ranking"]] == ["Trend 200d, multi-asset"]
    assert bob["strategies"] == {
        "sma_trend": {
            "runs": 1,
            "ranked": 1,
            "old_scoring": 0,
            "beat_benchmark": 1,
            "best_sharpe_edge": pytest.approx(0.24),
        }
    }
    assert [item["name"] for item in bob["feed"]] == ["Trend 200d, multi-asset"]
    # The admin may open anyone's run, but their summary is their own research.
    _, admin = make_user(db, admin=True)
    assert summary(client, admin)["feed"] == []


def test_summary_covers_every_run_past_one_list_page(client, db):
    user_id, token = make_user(db)
    save_run(db, user_id, "Oldest and best", sharpe=1.6)
    for n in range(204):
        save_run(db, user_id, f"Run {n}", sharpe=0.5 + n / 1000)
    body = summary(client, token)
    # The list's largest page is 200, newest first, which would leave the best run out.
    assert len(body["ranking"]) == 205
    assert body["ranking"][0]["name"] == "Oldest and best"
    assert body["road"]["run"]["name"] == "Oldest and best"
    figures = body["strategies"]["momentum"]
    # Runs 0 to 100 have Sharpe 0.5 to 0.6, which doesn't beat SPY's 0.6; the rest do.
    assert (figures["runs"], figures["ranked"], figures["beat_benchmark"]) == (205, 205, 104)
    assert body["grid"] == [
        {
            "strategy": "momentum",
            "universe": "multi_asset",
            "biased": False,
            "runs": 205,
            "old_scoring": 0,
            "best_sharpe_edge": pytest.approx(1.0),
        }
    ]


def run_over(client, token: str, name: str, start: str, end: str) -> dict:
    """Run and save a backtest over `start` to `end`; return the saved record."""
    body = {**BACKTEST, "name": name, "start_date": start, "end_date": end}
    created = client.post("/backtests", json=body, headers=auth(token))
    assert created.status_code == 201, created.text
    return created.json()


def compare(client, token: str, *ids: str):
    return client.get("/backtests/compare", params={"ids": list(ids)}, headers=auth(token))


def test_compare_remeasures_each_run_over_the_dates_they_share(client, db):
    _, alice = make_user(db)
    early = run_over(client, alice, "Early", "2019-01-01", "2023-12-31")
    late = run_over(client, alice, "Late", "2021-01-01", "2024-06-28")

    r = compare(client, alice, early["id"], late["id"])
    assert r.status_code == 200, r.text
    body = r.json()
    early_dates = early["report"]["series"]["dates"]
    late_dates = late["report"]["series"]["dates"]
    shared = [d for d in early_dates if d in set(late_dates)]
    assert body["dates"] == shared
    assert (body["shared_window"]["first_date"], body["shared_window"]["last_date"]) == (
        late_dates[0],
        early_dates[-1],
    )

    runs = {run["name"]: run for run in body["runs"]}
    stored = {"Early": early["report"], "Late": late["report"]}
    for name, run in runs.items():
        # Measured over the shared dates only, so not the figures each run saved.
        assert run["summary"]["sharpe"] != pytest.approx(stored[name]["summary"]["sharpe"])
        assert run["verdict"]["benchmark_sharpe"] != pytest.approx(
            stored[name]["verdict"]["benchmark_sharpe"]
        )
        assert run["sharpe_edge"] == pytest.approx(
            run["verdict"]["sharpe"] - run["verdict"]["benchmark_sharpe"]
        )
        assert len(run["growth"]) == len(run["drawdown"]) == len(shared)
        assert run["growth"][0] == pytest.approx(10_000)
        assert run["config"]["start_date"] == stored[name]["config"]["start_date"]
    series = early["report"]["series"]
    in_shared = pd.Series(series["equity"], index=pd.to_datetime(early_dates))[shared[0] :]
    # Synthetic prices come with T-bills that yield 3% a year.
    tbill = pd.Series(0.03 / 252, index=in_shared.index)
    assert runs["Early"]["summary"]["sharpe"] == pytest.approx(
        performance(in_shared, tbill=tbill)["sharpe"]
    )
    assert body["benchmark"]["symbol"] == "SPY"
    assert body["benchmark"]["growth"][0] == pytest.approx(10_000)
    assert len(body["benchmark"]["drawdown"]) == len(shared)


def test_compare_says_when_runs_share_no_dates(client, db):
    _, alice = make_user(db)
    first = run_over(client, alice, "2015", "2015-01-01", "2016-06-30")
    second = run_over(client, alice, "2019", "2019-01-01", "2020-06-30")

    body = compare(client, alice, first["id"], second["id"]).json()
    assert (body["shared_window"], body["dates"], body["benchmark"]) == (None, [], None)
    assert [run["name"] for run in body["runs"]] == ["2015", "2019"]
    for run in body["runs"]:
        assert (run["summary"], run["verdict"], run["sharpe_edge"], run["growth"]) == (
            None,
            None,
            None,
            None,
        )
    assert body["runs"][1]["window"]["first_date"] == second["report"]["series"]["dates"][0]


@pytest.mark.parametrize("count", [0, 1, 5], ids=["none", "one", "five"])
def test_compare_takes_two_to_four_backtests(client, db, count):
    user_id, alice = make_user(db)
    ids = [save_series_run(db, user_id, f"run {n}", [100.0, 101.0, 102.0]) for n in range(count)]
    r = compare(client, alice, *ids)
    assert (r.status_code, r.json()["detail"]) == (422, "compare 2 to 4 backtests")


def test_compare_takes_up_to_four_backtests(client, db):
    user_id, alice = make_user(db)
    ids = [
        save_series_run(db, user_id, f"run {n}", wave(30, 0.001, 0.01, 1 + n / 10))
        for n in range(4)
    ]
    r = compare(client, alice, *ids)
    assert r.status_code == 200, r.text
    assert sorted(run["id"] for run in r.json()["runs"]) == sorted(ids)


def test_compare_takes_each_backtest_once(client, db):
    user_id, alice = make_user(db)
    run = save_series_run(db, user_id, "Twice", [100.0, 101.0, 100.5])
    r = compare(client, alice, run, run)
    assert (r.status_code, r.json()["detail"]) == (422, "name each backtest once")


def test_compare_needs_two_shared_dates_to_measure(client, db):
    user_id, alice = make_user(db)
    first = save_series_run(db, user_id, "First", [100.0, 101.0, 100.5])
    # Starts on the first run's last day: one date in common, too few for a return.
    last = save_series_run(db, user_id, "Last", [100.0, 99.0, 100.5], start="2020-01-06")
    body = compare(client, alice, first, last).json()
    assert (body["shared_window"], body["dates"]) == (None, [])


def test_compare_measures_runs_that_share_two_dates(client, db):
    user_id, alice = make_user(db)
    first = save_series_run(db, user_id, "First", [100.0, 101.0, 100.5])
    # Starts on the first run's second day: two dates in common, one return to measure.
    later = save_series_run(db, user_id, "Later", [100.0, 99.0, 100.5], start="2020-01-03")
    body = compare(client, alice, first, later).json()
    assert body["dates"] == ["2020-01-03", "2020-01-06"]
    assert body["shared_window"] is not None
    assert all(run["growth"] is not None for run in body["runs"])


def test_compare_ranks_runs_by_sharpe_edge(client, db):
    user_id, alice = make_user(db)
    days = 300
    weaker = save_series_run(db, user_id, "Weaker", wave(days, 0.0003, 0.012, 1.3))
    stronger = save_series_run(db, user_id, "Stronger", wave(days, 0.0015, 0.004, 1.1))
    runs = compare(client, alice, weaker, stronger).json()["runs"]
    assert [run["name"] for run in runs] == ["Stronger", "Weaker"]
    assert runs[0]["sharpe_edge"] > runs[1]["sharpe_edge"]
    assert all(run["ranked"] for run in runs)


def test_compare_refuses_runs_measured_against_different_benchmarks(client, db):
    user_id, alice = make_user(db)
    spy = save_series_run(db, user_id, "Against SPY", [100.0, 101.0, 100.5])
    qqq = save_series_run(db, user_id, "Against QQQ", [100.0, 99.0, 100.5], benchmark="QQQ")
    r = compare(client, alice, spy, qqq)
    assert r.status_code == 422
    assert "benchmark" in r.json()["detail"]


def test_compare_hides_another_users_backtest(client, db):
    alice_id, alice = make_user(db)
    bob_id, _ = make_user(db)
    mine = save_series_run(db, alice_id, "Mine", [100.0, 101.0, 100.5])
    theirs = save_series_run(db, bob_id, "Theirs", [100.0, 99.0, 100.5])
    r = compare(client, alice, mine, theirs)
    assert r.status_code == 404
    assert "Theirs" not in r.text


def test_compare_says_a_missing_backtest_is_not_found(client, db):
    user_id, alice = make_user(db)
    mine = save_series_run(db, user_id, "Mine", [100.0, 101.0, 100.5])
    r = compare(client, alice, mine, "00000000-0000-4000-8000-000000000000")
    assert (r.status_code, r.json()["detail"]) == (404, "backtest not found")


def test_admin_can_compare_another_users_backtests(client, db):
    alice_id, _ = make_user(db)
    _, admin = make_user(db, admin=True)
    first = save_series_run(db, alice_id, "First", [100.0, 101.0, 100.5])
    second = save_series_run(db, alice_id, "Second", [100.0, 99.0, 100.5])
    r = compare(client, admin, first, second)
    assert r.status_code == 200, r.text
    assert sorted(run["name"] for run in r.json()["runs"]) == ["First", "Second"]


def wave(n: int, drift: float, swing: float, step: float) -> list[float]:
    """A price path that climbs by `drift` a day with a `swing` that varies by `step`."""
    values = [100.0]
    for i in range(1, n):
        values.append(values[-1] * (1 + drift + swing * math.sin(i * step)))
    return values


def test_compare_never_puts_a_biased_or_incomparable_run_first(client, db):
    user_id, alice = make_user(db)
    days = 300
    biased = save_series_run(
        db,
        user_id,
        "Biased",
        wave(days, 0.002, 0.002, 1.7),
        universe={"preset": "mega_caps_today", "symbols": None},
    )
    flat = save_series_run(db, user_id, "Flat", [100.0] * days)
    plain = save_series_run(db, user_id, "Plain", wave(days, 0.0005, 0.01, 1.3))

    runs = compare(client, alice, biased, flat, plain).json()["runs"]
    assert [run["name"] for run in runs] == ["Plain", "Flat", "Biased"]
    by_name = {run["name"]: run for run in runs}
    # The biased run has the higher edge, and still comes last, flagged and unranked.
    assert by_name["Biased"]["sharpe_edge"] > by_name["Plain"]["sharpe_edge"]
    assert (by_name["Biased"]["biased"], by_name["Biased"]["ranked"]) == (True, False)
    assert by_name["Plain"]["ranked"] is True
    # No volatility, so no Sharpe: the verdict's comparable-false shape, and no edge.
    assert by_name["Flat"]["verdict"]["comparable"] is False
    assert by_name["Flat"]["verdict"]["better_risk_adjusted"] is None
    assert (by_name["Flat"]["sharpe_edge"], by_name["Flat"]["ranked"]) == (None, False)


def test_compare_lists_old_scoring_runs_last_measured_by_todays_rules(client, db):
    user_id, alice = make_user(db)
    days = 300
    mega_caps = {"preset": "mega_caps_today", "symbols": None}
    old_path = wave(days, 0.003, 0.002, 1.7)
    old = save_series_run(db, user_id, "Old", old_path, old_scoring=True)
    biased = save_series_run(
        db, user_id, "Biased", wave(days, 0.002, 0.002, 1.7), universe=mega_caps
    )
    plain = save_series_run(db, user_id, "Plain", wave(days, 0.0005, 0.01, 1.3))

    runs = compare(client, alice, old, biased, plain).json()["runs"]
    assert [(r["name"], r["old_scoring"], r["ranked"]) for r in runs] == [
        ("Plain", False, True),
        ("Biased", False, False),
        ("Old", True, False),
    ]
    # Its Sharpe is over T-bills like the others', and would have come first.
    returns = pd.Series(old_path).pct_change().dropna() - 0.03 / 252
    assert runs[2]["summary"]["sharpe"] == pytest.approx(returns.mean() / returns.std() * 252**0.5)
    assert runs[2]["sharpe_edge"] > max(runs[0]["sharpe_edge"], runs[1]["sharpe_edge"])


@pytest.mark.parametrize("old_first", [True, False])
def test_compare_takes_the_benchmark_from_a_run_with_todays_scoring(client, db, old_first):
    """An old run's benchmark holds the cash that waited for its first fill at 0%, so a run that
    is the benchmark would beat it."""
    user_id, alice = make_user(db)
    spy = wave(60, 0.0005, 0.01, 1.3)
    old_spy = [spy[0], *(value * 0.999 for value in spy[1:])]
    old = save_series_run(db, user_id, "Old", old_spy, spy=old_spy, old_scoring=True)
    new = save_series_run(db, user_id, "New", spy, spy=spy)

    body = compare(client, alice, *([old, new] if old_first else [new, old])).json()
    assert body["runs"][0]["name"] == "New"
    assert body["runs"][0]["sharpe_edge"] == 0
    assert body["benchmark"]["growth"] == body["runs"][0]["growth"]


def test_compare_measures_each_day_against_the_rate_known_the_day_before(client, db, yield_table):
    from tirelessinvest.market.store import PostgresPriceStore
    from tirelessinvest.routes.backtests import get_price_store

    user_id, alice = make_user(db)
    equity = wave(80, 0.001, 0.004, 1.3)
    early = save_series_run(db, user_id, "Early", equity)
    late = save_series_run(db, user_id, "Late", equity[:50], start="2020-02-03")
    # The rate jumps from 1% to 12% inside the shared dates, which start on 3 February.
    with db.cursor() as cur:
        cur.executemany(
            "insert into public.tbill_yields (date, annual_yield) values (%s, %s)",
            [("2020-01-02", 0.01), ("2020-03-02", 0.12)],
        )
    overrides = client.app.dependency_overrides
    overrides[get_price_store] = lambda: PostgresPriceStore(None, BACKFILL_FLOOR, None)
    try:
        body = compare(client, alice, early, late).json()
    finally:
        overrides.pop(get_price_store)

    dates = body["dates"]
    assert dates[0] == "2020-02-03"
    saved = dict(zip(pd.bdate_range("2020-01-02", periods=80), equity, strict=True))
    values = [saved[pd.Timestamp(d)] for d in dates]
    excess = [
        today / before - 1 - (0.12 if day_before >= "2020-03-02" else 0.01) / 252
        for before, today, day_before in zip(values, values[1:], dates, strict=False)
    ]
    expected = statistics.mean(excess) / statistics.stdev(excess) * math.sqrt(252)
    figures = {run["name"]: run["summary"] for run in body["runs"]}
    assert figures["Early"]["sharpe"] == pytest.approx(expected, rel=1e-6)


def test_compare_is_refused_when_no_t_bill_yield_is_known(client, db, yield_table):
    from tirelessinvest.market.store import PostgresPriceStore
    from tirelessinvest.market.treasury import TreasuryError
    from tirelessinvest.routes.backtests import get_price_store

    user_id, alice = make_user(db)
    ids = [save_series_run(db, user_id, f"run {n}", [100.0, 101.0, 100.0 + n]) for n in range(2)]
    overrides = client.app.dependency_overrides
    try:
        for treasury, status in ((None, 422), (FakeTreasury(TreasuryError("HTTP 503")), 502)):
            store = PostgresPriceStore(None, BACKFILL_FLOOR, treasury)
            overrides[get_price_store] = lambda store=store: store
            r = compare(client, alice, *ids)
            assert r.status_code == status, r.text
    finally:
        overrides.pop(get_price_store)


VERDICT_KEYS = {
    "comparable",
    "better_risk_adjusted",
    "sharpe",
    "benchmark_sharpe",
    "cagr_difference",
}


def assert_well_formed_verdict(verdict: dict, summary: dict, benchmark: dict) -> None:
    assert set(verdict) == VERDICT_KEYS
    assert verdict["comparable"] is True
    assert verdict["sharpe"] == pytest.approx(summary["sharpe"])
    assert verdict["benchmark_sharpe"] == pytest.approx(benchmark["sharpe"])
    assert verdict["better_risk_adjusted"] is (summary["sharpe"] > benchmark["sharpe"])
    assert verdict["cagr_difference"] == pytest.approx(summary["cagr"] - benchmark["cagr"])


def test_backtest_report_carries_a_risk_adjusted_verdict(client, db):
    _, token = make_user(db)
    created = client.post("/backtests", json=BACKTEST, headers=auth(token))
    assert created.status_code == 201, created.text
    report = created.json()["report"]
    assert_well_formed_verdict(report["verdict"], report["summary"], report["benchmark"]["summary"])

    listed = client.get("/backtests", headers=auth(token)).json()["items"]
    assert listed[0]["verdict"] == report["verdict"]


def test_a_backtest_with_old_scoring_says_so_and_opens_with_its_original_figures(client, db):
    _, token = make_user(db)
    created = client.post("/backtests", json=BACKTEST, headers=auth(token)).json()
    path = f"/backtests/{created['id']}"
    assert created["old_scoring"] is False
    assert client.get(path, headers=auth(token)).json()["old_scoring"] is False

    # As the release before saved it: no marker, and no interest.
    db.execute(
        """
        update public.backtests
        set summary = summary - 'scoring', report = report #- '{summary,total_interest}'
        where id = %s
        """,
        (created["id"],),
    )
    opened = client.get(path, headers=auth(token)).json()
    assert opened["old_scoring"] is True
    del created["report"]["summary"]["total_interest"]
    assert opened["report"] == created["report"]


def test_backtest_saved_before_the_verdict_still_shows_one(client, db):
    _, token = make_user(db)
    backtest_id = client.post("/backtests", json=BACKTEST, headers=auth(token)).json()["id"]
    # Make the row look like one saved before verdicts existed.
    db.execute(
        """
        update public.backtests
        set report = report - 'verdict', summary = summary - 'verdict'
        where id = %s
        """,
        (backtest_id,),
    )

    report = client.get(f"/backtests/{backtest_id}", headers=auth(token)).json()["report"]
    assert_well_formed_verdict(report["verdict"], report["summary"], report["benchmark"]["summary"])
    listed = client.get("/backtests", headers=auth(token)).json()["items"]
    assert listed[0]["verdict"] == report["verdict"]


POST_2016_WINDOW = {
    "first_date": "2019-01-01",
    "last_date": "2023-12-29",
    "notice": "Tested only from 2019-01-01 to 2023-12-29: this period has no long bear market.",
}


def test_backtest_over_a_post_2016_period_carries_the_data_window_notice(client, db):
    _, token = make_user(db)
    created = client.post("/backtests", json=BACKTEST, headers=auth(token))
    assert created.status_code == 201, created.text
    assert created.json()["report"]["data_window"] == POST_2016_WINDOW

    saved = client.get(f"/backtests/{created.json()['id']}", headers=auth(token)).json()
    assert saved["report"]["data_window"] == POST_2016_WINDOW


def test_backtest_saved_before_the_data_window_still_shows_one(client, db):
    _, token = make_user(db)
    backtest_id = client.post("/backtests", json=BACKTEST, headers=auth(token)).json()["id"]
    db.execute(
        "update public.backtests set report = report - 'data_window' where id = %s",
        (backtest_id,),
    )

    report = client.get(f"/backtests/{backtest_id}", headers=auth(token)).json()["report"]
    assert report["data_window"] == POST_2016_WINDOW


def test_holdout_backtest_reports_in_sample_and_held_out_sections_with_verdicts(client, db):
    _, token = make_user(db)
    body = {**BACKTEST, "holdout_years": 2}
    created = client.post("/backtests", json=body, headers=auth(token))
    assert created.status_code == 201, created.text
    report = created.json()["report"]
    assert report["config"]["holdout_years"] == 2

    in_sample, holdout = report["in_sample"], report["holdout"]
    assert (in_sample["first_date"], in_sample["last_date"]) == ("2019-01-01", "2021-12-30")
    assert (holdout["first_date"], holdout["last_date"]) == ("2021-12-31", "2023-12-29")
    for section in (in_sample, holdout):
        summary, benchmark = section["summary"], section["benchmark"]["summary"]
        assert_well_formed_verdict(section["verdict"], summary, benchmark)
    # One continuous run: the holdout starts where the in-sample period ended.
    assert holdout["summary"]["start_value"] == pytest.approx(in_sample["summary"]["end_value"])
    assert holdout["summary"]["end_value"] == pytest.approx(report["summary"]["end_value"])

    saved = client.get(f"/backtests/{created.json()['id']}", headers=auth(token)).json()
    assert (saved["report"]["in_sample"], saved["report"]["holdout"]) == (in_sample, holdout)


def test_invalid_holdout_is_422(client, db):
    _, token = make_user(db)
    too_long = client.post("/backtests", json={**BACKTEST, "holdout_years": 5}, headers=auth(token))
    assert too_long.status_code == 422
    assert "at least one year in-sample" in too_long.text
    zero = client.post("/backtests", json={**BACKTEST, "holdout_years": 0}, headers=auth(token))
    assert zero.status_code == 422
    assert client.get("/backtests", headers=auth(token)).json() == {"items": [], "total": 0}


def test_request_level_422_messages_read_without_pydantics_prefix(client, db):
    # The Lab shows each 422 item's `msg` as it comes; Pydantic prefixes a raised ValueError.
    _, token = make_user(db)
    r = client.post("/backtests", json={**BACKTEST, "holdout_years": 5}, headers=auth(token))
    assert r.status_code == 422
    [item] = r.json()["detail"]
    assert item["msg"].startswith("a 5-year holdout needs at least one year in-sample"), item


def test_strategy_param_422s_name_each_param_and_read_as_written(client, db):
    _, token = make_user(db)
    r = client.post("/backtests", json={**BACKTEST, "params": {"top_n": 0}}, headers=auth(token))
    assert r.status_code == 422
    assert isinstance(r.json()["detail"], list), r.json()["detail"]
    [item] = r.json()["detail"]
    assert (item["loc"], item["msg"]) == (
        ["body", "params", "top_n"],
        "Input should be greater than or equal to 1",
    )
    weights = {**BACKTEST, "strategy": "fixed_weights", "params": {"weights": {"SPY": 2}}}
    r = client.post("/backtests", json=weights, headers=auth(token))
    assert r.status_code == 422
    [item] = r.json()["detail"]
    assert (item["loc"], item["msg"]) == (
        ["body", "params", "weights"],
        "weights must sum to at most 1",
    )


def test_invalid_backtest_is_422(client, db):
    _, token = make_user(db)
    bad = {**BACKTEST, "end_date": "2018-01-01"}
    assert client.post("/backtests", json=bad, headers=auth(token)).status_code == 422
    bad = {**BACKTEST, "strategy": "nope"}
    assert client.post("/backtests", json=bad, headers=auth(token)).status_code == 422


def mix_request(*pairs, **changes):
    holdings = [{"symbol": symbol, "fraction": fraction} for symbol, fraction in pairs]
    return {
        **BACKTEST,
        "strategy": "fixed_weights",
        "universe": {"mix": {"holdings": holdings}},
        **changes,
    }


@pytest.mark.parametrize(
    ("request_body", "problem"),
    [
        (mix_request(), "1 to 50"),
        (mix_request(*[(f"S{i}", 0.01) for i in range(51)]), "1 to 50"),
        (mix_request(("SPY", 0.7), ("GLD", 0.31)), "100%"),
        (mix_request(("SPY", 0.1), (" spy ", 0.1)), "repeated symbol SPY"),
        (mix_request(("A!", 1)), "invalid symbol"),
        (mix_request(("GLD", 0)), "above zero"),
        (mix_request(("GLD", -0.5)), "above zero"),
        (mix_request(("SPY", 1), strategy="momentum"), "cannot use a mix"),
        (mix_request(("SPY", 1), params={"weights": {"SPY": 1}}), "weights"),
        (
            mix_request(universe={"preset": "us_index", **mix_request(("SPY", 1))["universe"]}),
            "exactly one",
        ),
    ],
)
def test_mix_refusals_name_the_problem(client, db, request_body, problem):
    _, token = make_user(db)
    response = client.post("/backtests", json=request_body, headers=auth(token))
    assert response.status_code == 422
    assert problem in response.json()["detail"][0]["msg"]


def test_trend_core_requires_matching_mix_and_fixed_slots(client, db):
    _, token = make_user(db)
    trend = mix_request(("SPY", 1), strategy="sma_trend")
    for changes, message in [
        ({"universe": {"preset": "us_index"}, "params": {"core": ["SPY"]}}, "requires a mix"),
        ({"params": {"core": ["GLD"]}}, "outside the mix"),
        ({"params": {"concentrate": True}}, "split"),
    ]:
        response = client.post("/backtests", json={**trend, **changes}, headers=auth(token))
        assert response.status_code == 422
        assert message in response.json()["detail"][0]["msg"]


def test_catalogue_lists_leveraged_funds_but_excludes_plain_inverse_funds(client, db):
    _, token = make_user(db)
    funds = client.get("/catalog", headers=auth(token)).json()["leveraged_funds"]
    assert {"SSO", "SQQQ", "SOXL", "SCO", "TMF", "TSLL"} <= set(funds)
    assert not {"SH", "TSLS", "SPY"}.intersection(funds)


def test_leveraged_label_follows_mix_and_custom_symbols_across_views(client, db):
    _, token = make_user(db, admin=True)
    headers = auth(token)
    expected = {}
    for symbol, leveraged in [("sso", True), ("SH", False)]:
        for body in (
            mix_request(("SPY", 0.6), (symbol, 0.4)),
            {**BACKTEST, "universe": {"symbols": ["SPY", symbol]}},
        ):
            created = client.post("/backtests", headers=headers, json=body).json()
            assert created["leveraged"] is leveraged
            expected[created["id"]] = leveraged
            saved = client.get(f"/backtests/{created['id']}", headers=headers).json()
            assert saved["leveraged"] is leveraged
            assert saved["report"]["verdict"] == created["report"]["verdict"]

    research = summary(client, token)
    compared = compare(client, token, *expected).json()["runs"]
    assert all(run["ranked"] for run in compared)
    history = client.get("/backtests", headers=headers).json()["items"]
    for runs in (history, research["ranking"], research["feed"], compared):
        assert {r["id"]: r["leveraged"] for r in runs} == expected


def test_saved_run_derives_leverage_from_symbols_without_changing_rank(client, db):
    user_id, token = make_user(db)
    plain = save_run(db, user_id, "Plain", sharpe=0.8)
    top = save_run(db, user_id, "Custom", universe={"symbols": ["SPY", "TQQQ"]}, sharpe=1.2)
    body = summary(client, token)
    assert [(r["id"], r["leveraged"]) for r in body["ranking"]] == [(top, True), (plain, False)]
    assert body["ranking"][0]["sharpe_edge"] == pytest.approx(0.6)


def test_leveraged_label_uses_the_saved_preset_even_after_its_symbols_change(client, db):
    _, token = make_user(db)
    headers = auth(token)
    current = client.post("/backtests", headers=headers, json=BACKTEST).json()["id"]
    earlier = client.post("/backtests", headers=headers, json=BACKTEST).json()["id"]
    # Before the preset changed, the report alone recorded its resolved symbols.
    db.execute(
        """
        update public.backtests set summary = summary - 'symbols',
            report = jsonb_set(report, '{config,symbols}', '["SPY","SSO"]')
        where id = %s
        """,
        (earlier,),
    )
    history = client.get("/backtests", headers=headers).json()["items"]
    compared = compare(client, token, earlier, current).json()["runs"]
    for runs in (history, summary(client, token)["ranking"], compared):
        assert {r["id"]: r["leveraged"] for r in runs} == {earlier: True, current: False}
    assert client.get(f"/backtests/{earlier}", headers=headers).json()["leveraged"] is True


def test_mix_snapshots_labels_ranking_and_filters(client, db):
    _, token = make_user(db)
    headers = auth(token)
    body = mix_request((" qqq ", 0.6), ("GLD", 0.4))
    first = client.post("/backtests", headers=headers, json=body).json()
    body["universe"]["mix"]["holdings"][0]["fraction"] = 0.555
    body["universe"]["mix"]["name"] = "My mix"
    second = client.post("/backtests", headers=headers, json=body).json()
    long = mix_request(("GLD", 0.255), ("SPY", 0.2), ("QQQ", 0.2), ("TLT", 0.2))
    third = client.post("/backtests", headers=headers, json=long).json()
    client.post("/backtests", headers=headers, json=BACKTEST).raise_for_status()
    saved = client.get(f"/backtests/{first['id']}", headers=headers).json()["report"]["config"]
    assert saved["universe"]["mix"]["holdings"] == [
        {"symbol": "QQQ", "fraction": 0.6},
        {"symbol": "GLD", "fraction": 0.4},
    ]
    labels = {
        first["id"]: "QQQ 60 / GLD 40",
        second["id"]: "My mix",
        third["id"]: "GLD 25.5 / SPY 20 / QQQ 20 +1",
    }
    assert saved["mix_label"] == labels[first["id"]]
    history = client.get("/backtests?universe=mix", headers=headers).json()
    assert history["total"] == 3
    assert {r["id"]: r["mix_label"] for r in history["items"]} == labels
    assert client.get("/backtests?universe=custom", headers=headers).json()["total"] == 0
    research = summary(client, token)
    ranked = [r for r in research["ranking"] if r["universe"] == "mix"]
    assert {r["id"]: r["mix_label"] for r in ranked if not r["custom"]} == labels
    assert [c["runs"] for c in research["grid"] if c["universe"] == "mix"] == [3]
    compared = compare(client, token, *labels).json()["runs"]
    assert {r["id"]: r["config"]["mix_label"] for r in compared if r["ranked"]} == labels


def saved_mix(name="Balance", symbol="GLD"):
    return {
        "name": name,
        "holdings": [{"symbol": symbol, "fraction": 0.4}, {"symbol": "SPY", "fraction": 0.5}],
    }


def test_saved_mix_round_trip_preserves_order_and_supports_rename(client, db):
    _, token = make_user(db)
    headers = auth(token)
    created = client.post("/mixes", headers=headers, json=saved_mix("  Balance  ", " gld "))
    assert created.status_code == 201
    mix = created.json()
    assert mix["name"] == "Balance" and mix["holdings"] == saved_mix()["holdings"]
    assert client.get("/mixes", headers=headers).json() == [mix]
    path = f"/mixes/{mix['id']}"
    changed = saved_mix("New balance", "QQQ")
    changed["holdings"].reverse()
    updated = client.put(path, headers=headers, json=changed).json()
    assert updated["id"] == mix["id"]
    assert updated["created_at"] == mix["created_at"]
    assert updated["updated_at"] > mix["updated_at"]
    assert updated["name"] == "New balance" and updated["holdings"] == changed["holdings"]
    # Renaming in a stale tab must not replace a newer set of holdings.
    stale = client.put(
        path, headers=headers, params={"updated_at": mix["updated_at"]}, json=saved_mix("Old")
    )
    assert stale.status_code == 409 and "changed" in stale.json()["detail"]
    assert client.get(path, headers=headers).json() == updated
    renamed = client.put(
        path,
        headers=headers,
        params={"updated_at": updated["updated_at"]},
        json={**changed, "name": "Renamed"},
    )
    assert renamed.status_code == 200 and renamed.json()["name"] == "Renamed"
    assert renamed.json()["holdings"] == changed["holdings"]
    assert client.delete(path, headers=headers).status_code == 204
    assert client.get("/mixes", headers=headers).json() == []


def test_saved_mix_rejects_invalid_holdings_and_name_clashes_on_create_and_edit(client, db):
    _, token = make_user(db)
    headers = auth(token)
    client.post("/mixes", headers=headers, json=saved_mix()).raise_for_status()
    other = client.post("/mixes", headers=headers, json=saved_mix("B" * 60)).json()
    path = f"/mixes/{other['id']}"
    for method, url in [("POST", "/mixes"), ("PUT", path)]:
        for body, reason in [
            (saved_mix("   "), "1 to 60"),
            (saved_mix("X" * 61), "1 to 60"),
            (saved_mix("Bad", "spy"), "repeated symbol SPY"),
        ]:
            response = client.request(method, url, headers=headers, json=body)
            assert response.status_code == 422
            assert reason in response.json()["detail"][0]["msg"]
        conflict = client.request(method, url, headers=headers, json=saved_mix(" BALANCE "))
        assert conflict.status_code == 409
        assert "BALANCE" in conflict.json()["detail"]
    assert client.get(path, headers=headers).json() == other


def test_saved_mix_permissions_apply_to_writes_but_never_hide_or_prevent_deletion(client, db):
    user_id, token = make_user(db)
    _, admin = make_user(db, admin=True)
    headers = auth(token)

    def grant(*keys):
        client.put(
            f"/admin/users/{user_id}/permissions",
            headers=auth(admin),
            json={"permissions": list(keys)},
        ).raise_for_status()

    path = "/mixes"
    basic = client.post(path, headers=headers, json=saved_mix()).json()
    target = f"{path}/{basic['id']}"
    assert client.put(target, headers=headers, json=saved_mix("Sector", "XLK")).status_code == 200
    for symbol in ("AAPL", "XYZ"):
        body = saved_mix(symbol, symbol)
        for method, url in [("POST", path), ("PUT", target)]:
            denied = client.request(method, url, headers=headers, json=body)
            assert denied.status_code == 403
            assert symbol in denied.json()["detail"]
    grant("backtest:run", "backtest:custom_universe")
    client.post(path, headers=headers, json=saved_mix("Stock", "XYZ")).raise_for_status()
    client.put(target, headers=headers, json=saved_mix("Tech", "AAPL")).raise_for_status()
    grant("backtest:run")
    mixes = client.get(path, headers=headers).json()
    assert [m["name"] for m in mixes] == ["Stock", "Tech"]
    assert "AAPL" in mixes[1]["unavailable_reason"]
    grant("backtest:custom_universe")
    assert client.post(path, headers=headers, json=saved_mix()).status_code == 403
    assert client.put(target, headers=headers, json=saved_mix()).status_code == 403
    assert "backtest:run" in client.get(path, headers=headers).json()[0]["unavailable_reason"]
    assert client.delete(target, headers=headers).status_code == 204


def test_saved_mixes_are_private_even_from_admins(client, db):
    _, owner = make_user(db)
    headers = auth(owner)
    original = client.post("/mixes", headers=headers, json=saved_mix()).json()
    path = f"/mixes/{original['id']}"
    for is_admin in (False, True):
        _, other = make_user(db, admin=is_admin)
        theirs = auth(other)
        assert client.get("/mixes", headers=theirs).json() == []
        assert client.post("/mixes", headers=theirs, json=saved_mix()).status_code == 201
        assert client.get(path, headers=theirs).status_code == 404
        for symbol in ("GLD", "AAPL"):
            change = client.put(path, headers=theirs, json=saved_mix("Edited", symbol))
            assert change.status_code == 404
        assert client.delete(path, headers=theirs).status_code == 404
    assert client.get("/mixes", headers=headers).json() == [original]


def test_saved_mix_changes_and_deletion_leave_the_backtest_snapshot_intact(client, db):
    _, token = make_user(db)
    headers = auth(token)
    mix = client.post("/mixes", headers=headers, json=saved_mix()).json()
    path = f"/mixes/{mix['id']}"
    snapshot = {"name": mix["name"], "holdings": mix["holdings"]}
    request = mix_request(universe={"mix": snapshot})
    run = client.post("/backtests", headers=headers, json=request).json()
    report = run["report"]
    assert report["config"]["universe"]["mix"] == saved_mix()
    for method, body in [("PUT", saved_mix("Renamed", "TLT")), ("DELETE", None)]:
        client.request(method, path, headers=headers, json=body).raise_for_status()
        assert client.get(f"/backtests/{run['id']}", headers=headers).json()["report"] == report
        history = client.get("/backtests", headers=headers).json()
        assert history["items"][0]["mix_label"] == "Balance"


def test_mix_catalogue_and_permissions_exclude_biased_presets(client, db):
    user_id, token = make_user(db)
    _, admin = make_user(db, admin=True)
    catalog = client.get("/catalog", headers=auth(token)).json()
    assert [s["key"] for s in catalog["strategies"] if s["supports_mix"]] == [
        "fixed_weights",
        "sma_trend",
    ]
    bodies = [mix_request(("QQQ", 0.5), (symbol, 0.5)) for symbol in ("XLK", "AAPL", "XYZ")]
    for allowed, expected in [(False, [201, 403, 403]), (True, [201, 201, 201])]:
        if allowed:
            client.put(
                f"/admin/users/{user_id}/permissions",
                headers=auth(admin),
                json={"permissions": ["backtest:run", "backtest:custom_universe"]},
            ).raise_for_status()
        assert [
            client.post("/backtests", headers=auth(token), json=body).status_code for body in bodies
        ] == expected


def test_custom_universe_needs_permission_granted_by_admin(client, db):
    user_id, token = make_user(db)
    _, admin = make_user(db, admin=True)
    custom = {**BACKTEST, "universe": {"symbols": ["aapl", "msft"]}}
    assert client.post("/backtests", json=custom, headers=auth(token)).status_code == 403

    r = client.put(
        f"/admin/users/{user_id}/permissions",
        headers=auth(admin),
        json={"permissions": ["backtest:run", "backtest:custom_universe"]},
    )
    assert r.status_code == 200, r.text
    assert client.post("/backtests", json=custom, headers=auth(token)).status_code == 201

    # Removing backtest:run locks the user out of running anything.
    client.put(f"/admin/users/{user_id}/permissions", headers=auth(admin), json={"permissions": []})
    assert client.post("/backtests", json=BACKTEST, headers=auth(token)).status_code == 403


def test_flagged_strategy_respects_global_flag_and_user_override(client, db):
    user_id, token = make_user(db)
    _, admin = make_user(db, admin=True)
    mr = {**BACKTEST, "strategy": "mean_reversion"}
    assert client.post("/backtests", json=mr, headers=auth(token)).status_code == 403

    catalog = client.get("/catalog", headers=auth(token)).json()
    assert {s["key"]: s["available"] for s in catalog["strategies"]}["mean_reversion"] is False

    r = client.put(
        f"/admin/flags/strategy.mean_reversion/overrides/{user_id}",
        json={"enabled": True},
        headers=auth(admin),
    )
    assert r.status_code == 200
    assert client.post("/backtests", json=mr, headers=auth(token)).status_code == 201

    flags = client.get("/admin/flags", headers=auth(admin)).json()
    mr_flag = next(f for f in flags if f["key"] == "strategy.mean_reversion")
    assert mr_flag["enabled"] is False and mr_flag["overrides"][0]["user_id"] == user_id

    client.delete(f"/admin/flags/strategy.mean_reversion/overrides/{user_id}", headers=auth(admin))
    assert client.post("/backtests", json=mr, headers=auth(token)).status_code == 403


def test_admin_endpoints(client, db):
    _, user = make_user(db)
    _, admin = make_user(db, admin=True)
    for path in ("/admin/users", "/admin/flags", "/admin/permissions", "/admin/audit"):
        assert client.get(path, headers=auth(user)).status_code == 403
        assert client.get(path, headers=auth(admin)).status_code == 200

    r = client.post(
        "/admin/flags",
        headers=auth(admin),
        json={"key": "ui.dark_charts", "description": "Try dark charts"},
    )
    assert r.status_code == 201
    assert (
        client.post(
            "/admin/flags",
            headers=auth(admin),
            json={"key": "ui.dark_charts", "description": "dup"},
        ).status_code
        == 409
    )
    assert (
        client.post(
            "/admin/flags", headers=auth(admin), json={"key": "Bad Key", "description": "x"}
        ).status_code
        == 422
    )
    r = client.patch("/admin/flags/ui.dark_charts", headers=auth(admin), json={"enabled": True})
    assert r.json()["enabled"] is True
    assert client.get("/me", headers=auth(user)).json()["flags"]["ui.dark_charts"] is True
    assert client.delete("/admin/flags/ui.dark_charts", headers=auth(admin)).status_code == 204

    actions = [a["action"] for a in client.get("/admin/audit", headers=auth(admin)).json()]
    assert {"flag.create", "flag.update", "flag.delete"} <= set(actions)

    users = client.get("/admin/users", headers=auth(admin)).json()
    assert any(u["is_admin"] for u in users)


def test_client_roles_cannot_read_tables_directly(database_url):
    """RLS + revoked grants: Supabase's public REST API (anon/authenticated) sees nothing."""
    with psycopg.connect(database_url, autocommit=True) as conn:
        for role in ("anon", "authenticated"):
            conn.execute(f"set role {role}")
            for table in (
                "backtests",
                "mixes",
                "feature_flags",
                "user_permissions",
                "prices_daily",
                "tbill_yields",
            ):
                with pytest.raises(psycopg.errors.InsufficientPrivilege):
                    conn.execute(f"select * from public.{table}")
            conn.execute("reset role")
        unprotected = conn.execute(
            """
            select relname from pg_class
            where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity
            """
        ).fetchall()
        assert unprotected == []


class FakeAlpaca:
    def __init__(self):
        self.calls = []

    def daily_bars(self, symbols, start, end):
        self.calls.append((tuple(symbols), start))
        dates = pd.bdate_range(start, end)[:30]
        known = [s for s in symbols if s != "TYPO"]
        return pd.DataFrame(
            [(s, d.date(), 10.0, 11.0, 9.0, 10.5, 1000) for s in known for d in dates],
            columns=["symbol", "date", "open", "high", "low", "close", "volume"],
        )


def test_price_store_backfills_once_and_skips_unknown_symbols(client, db):
    from tirelessinvest.market.store import PostgresPriceStore

    alpaca = FakeAlpaca()
    store = PostgresPriceStore(alpaca, backfill_floor=date(2016, 1, 1))
    bars = store.load(["AAA", "TYPO"], date(2020, 1, 1), date(2020, 3, 1))
    assert bars.close["AAA"].notna().sum() == 30
    assert bars.close["TYPO"].isna().all()
    tracked = {r[0] for r in db.execute("select symbol from public.symbols")}
    assert "AAA" in tracked and "TYPO" not in tracked

    # Already backfilled from 2020-01-01: loading the same range again doesn't refetch AAA.
    store.load(["AAA"], date(2020, 1, 1), date(2020, 3, 1))
    assert all("AAA" not in call[0] for call in alpaca.calls[1:])
    # Reloading is idempotent (upsert, no duplicates).
    store.refresh_all()
    count = db.execute("select count(*) from public.prices_daily where symbol='AAA'").fetchone()
    assert count[0] == 30


class FakeTreasury:
    """Publishes one yield a year, on 2 January, from 1990 to this year; or fails."""

    def __init__(self, error: Exception | None = None):
        self.error = error
        self.years: list[tuple[int, int]] = []
        self.published = {
            pd.Timestamp(year, 1, 2): (year - 1980) / 1000
            for year in range(1990, date.today().year + 1)
        }

    def three_month_yields(self, first_year, last_year):
        self.years.append((first_year, last_year))
        if self.error is not None:
            raise self.error
        found = {d: y for d, y in self.published.items() if first_year <= d.year <= last_year}
        return pd.Series(found, dtype=float)


@pytest.fixture
def yield_table(client, db):
    """No stored T-bill yields. What other tests stored is put back afterwards."""
    db.execute("create temp table kept_yields as select * from public.tbill_yields")
    db.execute("delete from public.tbill_yields")
    yield
    with db.transaction():
        db.execute("delete from public.tbill_yields")
        db.execute("insert into public.tbill_yields select * from kept_yields")


def test_t_bill_yields_are_fetched_once_and_begin_with_the_last_one_known(yield_table):
    from tirelessinvest.market.store import PostgresPriceStore

    treasury = FakeTreasury()
    store = PostgresPriceStore(None, BACKFILL_FLOOR, treasury)
    yields = store.tbill_yields(date(2018, 6, 1), date(2020, 6, 1))
    # The first is January 2018's, still the last one known in June.
    assert yields.to_dict() == pytest.approx(
        {
            pd.Timestamp("2018-01-02"): 0.038,
            pd.Timestamp("2019-01-02"): 0.039,
            pd.Timestamp("2020-01-02"): 0.040,
        }
    )
    assert len(treasury.years) == 1
    store.tbill_yields(date(2018, 6, 1), date(2020, 6, 1))
    store.tbill_yields(date(2019, 6, 3), date.today())
    store.tbill_yields(date(2018, 1, 2), date(2020, 6, 1))  # starts on the first one stored
    assert len(treasury.years) == 1  # all already stored

    # A run that starts on the first trading day of a year needs the year before's last yield,
    # and one that ends within the stored years still needs those before them.
    early = store.tbill_yields(date(2016, 1, 1), date(2020, 6, 1))
    assert [d.year for d in early.index] == [2015, 2016, 2017, 2018, 2019, 2020]


def test_stored_t_bill_yields_are_used_when_the_treasury_is_down(yield_table):
    from tirelessinvest.market.store import PostgresPriceStore
    from tirelessinvest.market.treasury import TreasuryError

    PostgresPriceStore(None, BACKFILL_FLOOR, FakeTreasury()).refresh_tbill_yields()
    down = PostgresPriceStore(None, BACKFILL_FLOOR, FakeTreasury(TreasuryError("HTTP 503")))
    assert len(down.tbill_yields(date(2018, 6, 1), date(2020, 6, 1))) == 3
    with pytest.raises(TreasuryError):
        down.refresh_tbill_yields()
    assert len(down.tbill_yields(date(2018, 6, 1), date(2020, 6, 1))) == 3


def test_refreshing_t_bill_yields_reaches_back_to_1990_then_updates_the_latest_year(
    yield_table, db
):
    from tirelessinvest.market.store import PostgresPriceStore

    this_year = date.today().year
    treasury = FakeTreasury()
    store = PostgresPriceStore(None, BACKFILL_FLOOR, treasury)
    # A backtest got here first and stored only the years it needed.
    store.tbill_yields(date(2018, 6, 1), date(2020, 6, 1))
    store.refresh_tbill_yields()
    first, count = db.execute("select min(date), count(*) from public.tbill_yields").fetchone()
    assert (first, count) == (date(1990, 1, 2), this_year - 1990 + 1)

    treasury.published[pd.Timestamp(this_year, 1, 2)] = 0.09  # revised
    store.refresh_tbill_yields()
    assert treasury.years[-1] == (this_year, this_year)
    latest = "select annual_yield from public.tbill_yields order by date desc limit 1"
    assert db.execute(latest).fetchone()[0] == pytest.approx(0.09)

    # The first refresh of a year still fetches the end of the year before.
    db.execute("delete from public.tbill_yields where date >= %s", (date(this_year, 1, 1),))
    store.refresh_tbill_yields()
    assert treasury.years[-1] == (this_year - 1, this_year)


@pytest.mark.parametrize("fetches", [True, False], ids=["fetch-fails", "fetching-off"])
def test_a_backtest_with_no_t_bill_yield_is_refused_and_not_saved(
    client, db, stored_prices, yield_table, fetches
):
    from tirelessinvest.market.store import PostgresPriceStore
    from tirelessinvest.market.treasury import TreasuryError
    from tirelessinvest.routes.backtests import get_price_store

    treasury = FakeTreasury(TreasuryError("HTTP 503")) if fetches else None
    store = PostgresPriceStore(None, BACKFILL_FLOOR, treasury)
    client.app.dependency_overrides[get_price_store] = lambda: store
    user_id, token = make_user(db)
    request = {**BACKTEST, "end_date": "2020-12-31"}
    r = client.post("/backtests", json=request, headers=auth(token))
    assert r.status_code == (502 if fetches else 422), r.text
    assert ("HTTP 503" if fetches else "no T-bill rate is known") in r.json()["detail"]
    saved = db.execute("select count(*) from public.backtests where user_id = %s", (user_id,))
    assert saved.fetchone()[0] == 0


@pytest.mark.parametrize("on_demand", [True, False])
def test_production_runs_fetch_missing_yields_unless_fetching_is_off(
    client, yield_table, monkeypatch, on_demand
):
    """The first backtest after a release can come before the first nightly sync."""
    from tirelessinvest.config import Settings
    from tirelessinvest.routes import backtests

    settings = Settings(_env_file=None, price_source="db", backfill_on_demand=on_demand)
    monkeypatch.setattr(backtests, "get_settings", lambda: settings)
    monkeypatch.setattr(backtests, "TreasuryClient", FakeTreasury)
    store = backtests.get_price_store.__wrapped__()
    assert store.tbill_yields(date(2018, 6, 1), date(2020, 6, 1)).empty is not on_demand


def test_make_admin_refuses_second_admin(client, db, capsys):
    from tirelessinvest.cli import make_admin

    make_user(db, admin=True)
    _, _ = make_user(db)
    email = db.execute(
        "select email from auth.users where raw_app_meta_data->>'role' is null limit 1"
    ).fetchone()[0]
    assert make_admin(email, force=False) == 1
    assert "refusing" in capsys.readouterr().out


LEGACY_MIGRATION = "20261113000000_legacy_risk_levels.sql"


def old_scale_save(conn, user_id: str, **request) -> str:
    """Save a backtest the way the five-level dial did: `risk_level` alone, no explicit `risk`
    and no `legacy_risk_level` key, with the result that dial's preset produced."""
    saved = BacktestRequest.model_validate({**BACKTEST, **request}).model_dump(mode="json")
    del saved["legacy_risk_level"]
    run = dict(saved)
    if run["risk"] is None:
        run["risk"] = LEGACY_RISK_PRESETS[run["risk_level"]][1].model_dump(mode="json")
    report = run_backtest(BacktestRequest.model_validate(run), SyntheticPriceStore())
    del report["config"]["legacy_risk_level"]
    return insert_backtest(conn, user_id, saved, report["summary"], report)


def insert_backtest(conn, user_id: str, request: dict, summary: dict, report: dict) -> str:
    return conn.execute(
        """
        insert into public.backtests (user_id, strategy, request, summary, report, duration_ms)
        values (%s, %s, %s, %s, %s, 1) returning id
        """,
        (user_id, request["strategy"], Jsonb(request), Jsonb(summary), Jsonb(report)),
    ).fetchone()[0]


@pytest.fixture
def old_scale_database(empty_database_url, tmp_path):
    """A database migrated up to, but not including, the legacy-risk-level migration."""
    before = tmp_path / "before"
    before.mkdir()
    for path in MIGRATIONS.glob("*.sql"):
        if path.name < LEGACY_MIGRATION:
            shutil.copy(path, before / path.name)
    apply_migrations(empty_database_url, before)
    with psycopg.connect(empty_database_url, autocommit=True) as conn:
        user_id = conn.execute(
            "insert into auth.users (email) values ('old@example.test') returning id"
        ).fetchone()[0]
    return empty_database_url, str(user_id)


def saved_rows(url: str) -> dict:
    with psycopg.connect(url, row_factory=dict_row) as conn:
        rows = conn.execute("select id, request, summary, report from public.backtests").fetchall()
    return {row["id"]: row for row in rows}


def test_migration_rewrites_old_scale_requests_to_explicit_old_settings(old_scale_database):
    url, user_id = old_scale_database
    explicit = {
        "max_position_weight": 0.3,
        "target_volatility": None,
        "vol_lookback_days": 63,
        "cash_buffer": 0.0,
    }
    with psycopg.connect(url, autocommit=True) as conn:
        by_level = {level: old_scale_save(conn, user_id, risk_level=level) for level in range(1, 6)}
        explicit_id = old_scale_save(conn, user_id, risk_level=2, risk=explicit)
    before = saved_rows(url)

    apply_migrations(url, MIGRATIONS)

    after = saved_rows(url)
    for level, backtest_id in by_level.items():
        old = LEGACY_RISK_PRESETS[level][1].model_dump(mode="json")
        assert after[backtest_id]["request"] == {
            **before[backtest_id]["request"],
            "risk": old,
            "legacy_risk_level": level,
        }
        assert after[backtest_id]["report"]["config"]["legacy_risk_level"] == level
        assert after[backtest_id]["summary"] == before[backtest_id]["summary"]
    assert after[explicit_id] == before[explicit_id]


def test_old_scale_backtest_reruns_identically_after_the_migration(client, db, old_scale_database):
    url, old_user = old_scale_database
    with psycopg.connect(url, autocommit=True) as conn:
        old_id = old_scale_save(conn, old_user, risk_level=3)
    apply_migrations(url, MIGRATIONS)
    migrated = saved_rows(url)[old_id]

    # The migrated row, served by the API, shows it used the old scale.
    user_id, token = make_user(db)
    backtest_id = insert_backtest(
        db, user_id, migrated["request"], migrated["summary"], migrated["report"]
    )
    shown = client.get(f"/backtests/{backtest_id}", headers=auth(token)).json()["report"]
    assert shown["config"]["legacy_risk_level"] == 3
    [listed] = client.get("/backtests", headers=auth(token)).json()["items"]
    assert (listed["risk_level"], listed["legacy_risk_level"]) == (3, 3)

    # Re-running its request reproduces the original result, still marked legacy.
    rerun = client.post("/backtests", json=migrated["request"], headers=auth(token))
    assert rerun.status_code == 201, rerun.text
    report = rerun.json()["report"]
    assert report["summary"] == migrated["report"]["summary"]
    assert report["config"]["legacy_risk_level"] == 3
    newest = client.get("/backtests", headers=auth(token)).json()["items"][0]
    assert newest["legacy_risk_level"] == 3


def test_new_backtests_carry_no_legacy_marker(client, db):
    _, token = make_user(db)
    created = client.post("/backtests", json={**BACKTEST, "risk_level": 10}, headers=auth(token))
    assert created.status_code == 201, created.text
    assert created.json()["report"]["config"]["legacy_risk_level"] is None
    [listed] = client.get("/backtests", headers=auth(token)).json()["items"]
    assert (listed["risk_level"], listed["legacy_risk_level"]) == (10, None)


def test_catalog_serves_the_ten_level_dial(client, db):
    _, token = make_user(db)
    levels = client.get("/catalog", headers=auth(token)).json()["risk_levels"]
    assert [(r["level"], r["label"]) for r in levels] == [
        (1, "Preservation"),
        (2, "Preservation"),
        (3, "Conservative"),
        (4, "Conservative"),
        (5, "Moderate"),
        (6, "Moderate"),
        (7, "Growth"),
        (8, "Growth"),
        (9, "Aggressive"),
        (10, "Unconstrained"),
    ]
    assert levels[4]["settings"] == {
        "max_position_weight": 0.4,
        "target_volatility": 0.12,
        "vol_lookback_days": 63,
        "cash_buffer": 0.0,
    }


def test_catalog_names_the_dials_default_level(client, db):
    """Research highlights it and New backtest starts on it, both from the live catalogue."""
    _, token = make_user(db)
    assert client.get("/catalog", headers=auth(token)).json()["default_risk_level"] == 5


def test_catalog_templates_each_run_with_default_permissions(client, db, stored_prices):
    """Use the same stored prices for both versions of the balanced starter."""
    _, token = make_user(db)
    catalog = client.get("/catalog", headers=auth(token)).json()
    templates = catalog["templates"]
    assert [t["name"] for t in templates] == [
        "60/40 SPY + TLT",
        "60% QQQ / 40% gold",
        "80% SPY / 20% gold",
        "40% gold always held, 60% QQQ on trend",
        "Trend 200d on multi-asset",
        "Momentum top 3 on US sectors",
        "Buy and hold SPY",
    ]
    for template, weights in zip(
        templates[:3],
        [{"SPY": 0.6, "TLT": 0.4}, {"QQQ": 0.6, "GLD": 0.4}, {"SPY": 0.8, "GLD": 0.2}],
        strict=True,
    ):
        config = template["config"]
        assert config["params"] == {}
        assert config["universe"] == {
            "mix": {"holdings": [{"symbol": s, "fraction": w} for s, w in weights.items()]}
        }
        assert config["rebalance"] == "quarterly"
        assert config["holdout_years"] == 2
    for template in templates:
        request = {**template["config"], "end_date": "2020-12-31"}
        r = client.post("/backtests", json=request, headers=auth(token))
        assert r.status_code == 201, (template["key"], r.text)
        if template["key"] == "core_trend":
            assert r.json()["report"]["config"]["params"] == {"sma_days": 200, "core": ["GLD"]}
        if template["key"] == "sixty_forty":
            legacy = {
                **request,
                "universe": {"preset": "multi_asset"},
                "params": {"weights": {"SPY": 0.6, "TLT": 0.4}},
            }
            previous = client.post("/backtests", json=legacy, headers=auth(token)).json()["report"]
            current = r.json()["report"]
            for key in ("series", "summary", "verdict", "in_sample", "holdout"):
                assert current[key] == previous[key]
    # A fixed mix is held as written: its level caps no symbol, so 60% SPY stays 60%.
    caps = {r["level"]: r["settings"]["max_position_weight"] for r in catalog["risk_levels"]}
    for template in templates:
        if template["config"]["strategy"] == "fixed_weights":
            assert caps[template["config"]["risk_level"]] == 1.0, template["key"]


BACKFILL_FLOOR = date(2016, 1, 1)


@pytest.fixture
def stored_prices(client, db):
    """Prices stored the way price-sync stores them: every preset symbol from the backfill floor's
    first trading day, except XLC, which began trading in June 2018. PART was first fetched for a
    run starting in 2020, so its history before then is unknown. Runs and the catalogue read
    them while the fixture is in use."""
    from tirelessinvest.engine.data import synthetic_bars
    from tirelessinvest.engine.universes import UNIVERSES
    from tirelessinvest.market.store import PostgresPriceStore, upsert_bars
    from tirelessinvest.routes.backtests import get_price_store

    preset = sorted({s for u in UNIVERSES.values() for s in u.symbols})
    first = {**dict.fromkeys(preset, "2016-01-04"), "XLC": "2018-06-19", "PART": "2020-01-02"}
    bars = synthetic_bars(list(first), date(2016, 1, 4), date(2020, 12, 31))
    rows = [
        (
            s,
            d.date(),
            bars.open.at[d, s],
            bars.close.at[d, s],
            bars.close.at[d, s],
            bars.close.at[d, s],
            1000,
        )
        for s, begins in first.items()
        for d in bars.dates[bars.dates >= pd.Timestamp(begins)]
    ]
    columns = ["symbol", "date", "open", "high", "low", "close", "volume"]
    with db.transaction():
        upsert_bars(db, pd.DataFrame(rows, columns=columns))
        db.execute(
            "update public.symbols set history_from = %s where symbol = any(%s)",
            (BACKFILL_FLOOR, preset),
        )
        db.execute("update public.symbols set history_from = '2020-01-01' where symbol = 'PART'")
        db.execute(
            "insert into public.tbill_yields (date, annual_yield) values ('2015-12-31', 0.02)"
            " on conflict do nothing"
        )
    overrides = client.app.dependency_overrides
    overrides[get_price_store] = lambda: PostgresPriceStore(None, BACKFILL_FLOOR)
    yield
    overrides.pop(get_price_store)


def test_catalog_gives_every_preset_symbols_first_trading_date(client, db, stored_prices):
    _, token = make_user(db)
    universes = client.get("/catalog", headers=auth(token)).json()["universes"]
    for universe in universes:
        dates = universe["first_dates"]
        assert sorted(dates) == sorted(universe["symbols"])
        assert all(dates.values()), universe["key"]
    sectors = next(u for u in universes if u["key"] == "us_sectors")["first_dates"]
    assert (sectors["XLK"], sectors["XLC"]) == ("2016-01-04", "2018-06-19")


def test_a_run_warns_about_the_late_first_trading_date_the_catalogue_gives(
    client, db, stored_prices
):
    """New backtest's pre-run check warns from the catalogue's dates before the run does, in the
    run's own words, so the two must name the same day."""
    _, token = make_user(db)
    universes = client.get("/catalog", headers=auth(token)).json()["universes"]
    xlc = next(u for u in universes if u["key"] == "us_sectors")["first_dates"]["XLC"]
    run = {
        "strategy": "momentum",
        "universe": {"preset": "us_sectors"},
        "start_date": "2017-06-01",
        "end_date": "2020-12-31",
    }
    r = client.post("/backtests", json=run, headers=auth(token))
    assert r.status_code == 201, r.text
    assert r.json()["report"]["warnings"] == [
        f"Some symbols have no data at the start date and join later: XLC ({xlc})."
    ]


def test_catalog_serves_the_long_bear_markets_the_data_window_notice_looks_for(client, db):
    _, token = make_user(db)
    assert client.get("/catalog", headers=auth(token)).json()["long_bear_markets"] == [
        {"peak": "2000-03", "trough": "2002-10"},
        {"peak": "2007-10", "trough": "2009-03"},
    ]


def test_first_trading_dates_of_a_custom_list_need_the_custom_universe_permission(
    client, db, stored_prices
):
    user_id, token = make_user(db)
    _, admin = make_user(db, admin=True)
    lookup = "/catalog/first-dates?symbols=xlc,SPY,PART,NEWCO"
    assert client.get(lookup, headers=auth(token)).status_code == 403

    client.put(
        f"/admin/users/{user_id}/permissions",
        headers=auth(admin),
        json={"permissions": ["backtest:run", "backtest:custom_universe"]},
    )
    r = client.get(lookup, headers=auth(token))
    assert r.status_code == 200, r.text
    # PART's history before 2020 hasn't been fetched, and NEWCO's not at all: a run from 2016
    # fetches them first, so neither date is known yet.
    assert r.json() == {
        "first_dates": {"XLC": "2018-06-19", "SPY": "2016-01-04", "PART": None, "NEWCO": None}
    }
    bad = client.get("/catalog/first-dates?symbols=SPY,bad!", headers=auth(token))
    assert bad.status_code == 422
    assert bad.json()["detail"][0]["msg"] == "invalid symbols: BAD!"
    assert bad.json()["detail"][0]["loc"][:2] == ["query", "symbols"]


# --- status -----------------------------------------------------------------------------


@pytest.fixture
def price_table(client, db):
    """An empty price table, read the way production reads it. Returns a function that stores
    each symbol's days, with when the symbol last synced. What other tests stored is put back
    afterwards, since the database is shared by the session."""
    from tirelessinvest.market.store import PostgresPriceStore
    from tirelessinvest.routes.backtests import get_price_store

    # Temporary tables live as long as this test's connection.
    db.execute("create temp table kept_symbols as select * from public.symbols")
    db.execute("create temp table kept_prices as select * from public.prices_daily")
    db.execute("delete from public.symbols")  # and, by cascade, every stored price

    def store(symbol: str, synced: datetime, days: list[date]) -> None:
        db.execute(
            "insert into public.symbols (symbol, last_synced_at) values (%s, %s)", (symbol, synced)
        )
        for day in days:
            db.execute(
                "insert into public.prices_daily (symbol, date, open, high, low, close)"
                " values (%s, %s, 101.5, 102, 100, 101.75)",
                (symbol, day),
            )

    overrides = client.app.dependency_overrides
    overrides[get_price_store] = lambda: PostgresPriceStore(None, BACKFILL_FLOOR)
    yield store
    overrides.pop(get_price_store)
    with db.transaction():
        db.execute("delete from public.symbols")
        db.execute("insert into public.symbols select * from kept_symbols")
        db.execute("insert into public.prices_daily select * from kept_prices")


def test_status_gives_the_last_full_sync_and_the_stored_data_window(client, db, price_table):
    """The last sync is the stalest symbol's, when every symbol had last synced; the window runs
    from the earliest stored day to the latest, whichever symbols hold them."""
    nightly = datetime(2026, 12, 2, 22, 31, tzinfo=UTC)
    earlier = datetime(2026, 12, 1, 22, 32, tzinfo=UTC)
    price_table("SPY", nightly, [date(2016, 6, 1), date(2026, 11, 27)])
    price_table("TLT", earlier, [date(2016, 5, 31), date(2026, 11, 25)])
    _, token = make_user(db, invited=True)

    r = client.get("/status", headers=auth(token))
    assert r.status_code == 200, r.text
    status = r.json()
    assert datetime.fromisoformat(status["last_synced_at"]) == earlier
    assert status["data_window"] == {
        "first_date": "2016-05-31",
        "last_date": "2026-11-27",
        "notice": "Tested only from 2016-05-31 to 2026-11-27: this period has no long bear market.",
    }
    # Metadata only: no price, and nothing per symbol.
    assert sorted(status) == ["data_window", "last_synced_at"]


@pytest.mark.parametrize(
    "first, last",
    # Each from its peak's month to its trough's: 2000–02, then 2008–09.
    [(date(2000, 3, 1), date(2002, 10, 31)), (date(2007, 10, 1), date(2009, 3, 31))],
    ids=["2000-02", "2008-09"],
)
def test_status_has_no_notice_when_the_data_window_spans_a_long_bear_market(
    client, db, price_table, first, last
):
    price_table("SPY", datetime(2026, 12, 2, 22, 31, tzinfo=UTC), [first, last])
    _, token = make_user(db)
    window = client.get("/status", headers=auth(token)).json()["data_window"]
    assert window == {"first_date": str(first), "last_date": str(last), "notice": None}


def test_status_of_an_empty_price_table_has_no_sync_and_no_window(client, db, price_table):
    _, token = make_user(db)
    r = client.get("/status", headers=auth(token))
    assert r.status_code == 200, r.text
    assert r.json() == {"last_synced_at": None, "data_window": None}


def test_status_needs_a_signed_in_user(client):
    assert client.get("/status").status_code == 401


# --- account deletion -------------------------------------------------------------------


def _owned_rows(db, user_id: str) -> dict[str, int]:
    """What a user leaves in the database. Deletion must leave none of it."""
    return {
        table: db.execute(
            f"select count(*) from public.{table} where user_id = %s", (user_id,)
        ).fetchone()[0]
        for table in ("backtests", "mixes", "user_permissions", "feature_flag_overrides")
    }


def test_user_deletes_their_own_account_and_everything_they_own(client, db):
    user_id, user = make_user(db)
    client.post("/mixes", headers=auth(user), json=saved_mix()).raise_for_status()
    _, admin = make_user(db, admin=True)
    email = client.get("/me", headers=auth(user)).json()["email"]
    run = client.post("/backtests", json={**BACKTEST, "name": "mine"}, headers=auth(user))
    assert run.status_code == 201, run.text
    client.put(
        f"/admin/flags/strategy.mean_reversion/overrides/{user_id}",
        headers=auth(admin),
        json={"enabled": True},
    )
    assert all(_owned_rows(db, user_id).values())

    # The typed confirmation is compared without regard to case or surrounding spaces.
    r = client.request(
        "DELETE", "/me", headers=auth(user), json={"confirm_email": f"  {email.upper()} "}
    )
    assert r.status_code == 204, r.text

    assert _owned_rows(db, user_id) == {
        "backtests": 0,
        "mixes": 0,
        "user_permissions": 0,
        "feature_flag_overrides": 0,
    }
    listed = client.get("/admin/users", headers=auth(admin)).json()
    assert user_id not in {u["id"] for u in listed}
    # The old token is still unexpired, but it no longer names a user.
    assert client.get("/me", headers=auth(user)).status_code == 401
    assert client.get("/backtests", headers=auth(user)).status_code == 401


def test_account_deletion_needs_the_users_own_email_typed_as_confirmation(client, db):
    user_id, user = make_user(db)
    _, other = make_user(db)
    other_email = client.get("/me", headers=auth(other)).json()["email"]
    before = _owned_rows(db, user_id)

    for body in ({"confirm_email": other_email}, {"confirm_email": ""}, {}, None):
        r = client.request("DELETE", "/me", headers=auth(user), json=body)
        assert r.status_code == 422, (body, r.text)

    assert client.get("/me", headers=auth(user)).status_code == 200
    assert _owned_rows(db, user_id) == before


def test_the_admin_account_cannot_be_deleted_through_the_app(client, db):
    admin_id, _ = make_user(db, admin=True)
    email = db.execute("select email from auth.users where id = %s", (admin_id,)).fetchone()[0]
    # A token minted before the role was granted still carries no role; the check reads the
    # database, so it holds either way.
    stale = token_for(admin_id, email, app_metadata={})

    r = client.request("DELETE", "/me", headers=auth(stale), json={"confirm_email": email})
    assert r.status_code == 403
    assert "admin" in r.json()["detail"]
    assert client.get("/me", headers=auth(stale)).status_code == 200


def test_account_deletion_keeps_audit_entries_about_the_user_without_their_identity(client, db):
    user_id, user = make_user(db)
    bystander_id, _ = make_user(db)
    _, admin = make_user(db, admin=True)
    email = client.get("/me", headers=auth(user)).json()["email"]
    for who in (user_id, bystander_id):
        client.put(
            f"/admin/users/{who}/permissions",
            headers=auth(admin),
            json={"permissions": ["backtest:run"]},
        )
        client.put(
            f"/admin/flags/live_trading/overrides/{who}",
            headers=auth(admin),
            json={"enabled": False},
        )

    def entries_about(who: str) -> list[dict]:
        log = client.get("/admin/audit", params={"limit": 500}, headers=auth(admin)).json()
        return [a for a in log if who in (a["target"], a["detail"].get("user_id"))]

    about_user = entries_about(user_id)
    assert {a["action"] for a in about_user} == {"permissions.set", "flag.override.set"}
    about_bystander = entries_about(bystander_id)

    r = client.request("DELETE", "/me", headers=auth(user), json={"confirm_email": email})
    assert r.status_code == 204, r.text

    assert entries_about(user_id) == []
    log = client.get("/admin/audit", params={"limit": 500}, headers=auth(admin)).json()
    by_id = {a["id"]: a for a in log}
    for entry in about_user:
        kept = by_id[entry["id"]]
        assert kept["action"] == entry["action"]
        assert "deleted user" in (kept["target"], kept["detail"].get("user_id"))
    assert entries_about(bystander_id) == about_bystander

    # An admin acting on the deleted user afterwards (a stale dashboard) finds no user, and
    # writes no new entry naming them.
    r = client.delete(f"/admin/flags/live_trading/overrides/{user_id}", headers=auth(admin))
    assert r.status_code == 404
    assert entries_about(user_id) == []
