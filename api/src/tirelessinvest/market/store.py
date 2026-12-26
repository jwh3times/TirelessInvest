"""Postgres-backed store of prices and T-bill yields, with on-demand backfill from Alpaca and the
US Treasury."""

from __future__ import annotations

import logging
from datetime import date, timedelta

import pandas as pd
import psycopg

from ..db import connection
from ..engine.data import Bars, PriceCoverage
from .alpaca import AlpacaClient
from .treasury import FIRST_YEAR, TreasuryClient

log = logging.getLogger(__name__)

LONGEST_GAP = timedelta(days=10)
"""More than the Treasury ever goes between two published yields, so fetching from this long before
a day finds the last one known on it, even on the first trading day of a year."""


class PostgresPriceStore:
    def __init__(
        self,
        alpaca: AlpacaClient | None = None,
        backfill_floor: date | None = None,
        treasury: TreasuryClient | None = None,
    ):
        self.alpaca = alpaca
        self.backfill_floor = backfill_floor or date(2016, 1, 1)
        self.treasury = treasury

    def load(self, symbols: list[str], start: date, end: date) -> Bars:
        if self.alpaca is not None:
            self.ensure_history(symbols, start)
        with connection() as conn:
            rows = conn.execute(
                """
                select symbol, date, open, close from public.prices_daily
                where symbol = any(%s) and date between %s and %s
                order by date
                """,
                (symbols, start, end),
            ).fetchall()
        return Bars.from_long(
            pd.DataFrame(rows, columns=["symbol", "date", "open", "close"]), symbols
        )

    def tbill_yields(self, start: date, end: date) -> pd.Series:
        """The stored yields from `start` to `end`, beginning with the last one published by
        `start`. With none stored that early, fetches them first."""
        yields = self._stored_yields(start, end)
        if self.treasury is not None and (yields.empty or yields.index[0].date() > start):
            log.info("fetching T-bill yields to cover %s", start)
            self._fetch_yields((start - LONGEST_GAP).year)
            yields = self._stored_yields(start, end)
        return yields

    def refresh_tbill_yields(self) -> int:
        """Fetch the latest year's yields again, or every year while the stored ones don't reach
        back to the first. Returns how many were fetched. Idempotent."""
        with connection() as conn:
            stored = conn.execute(
                "select min(date) as first, max(date) as last from public.tbill_yields"
            ).fetchone()
        complete = stored["first"] is not None and stored["first"].year <= FIRST_YEAR
        return self._fetch_yields(stored["last"].year if complete else FIRST_YEAR)

    def _stored_yields(self, start: date, end: date) -> pd.Series:
        with connection() as conn:
            rows = conn.execute(
                """
                select date, annual_yield from public.tbill_yields
                where date <= %(end)s and date >= coalesce(
                  (select max(date) from public.tbill_yields where date <= %(start)s), %(start)s)
                order by date
                """,
                {"start": start, "end": end},
            ).fetchall()
        return pd.Series(
            [r["annual_yield"] for r in rows],
            index=pd.DatetimeIndex([r["date"] for r in rows]),
            dtype=float,
        )

    def _fetch_yields(self, first_year: int) -> int:
        """Store every yield from `first_year` on. Nothing is stored unless every year arrives, so
        the stored yields never have a year missing between them."""
        assert self.treasury is not None
        yields = self.treasury.three_month_yields(first_year, date.today().year)
        with connection() as conn:
            conn.execute(
                """
                insert into public.tbill_yields (date, annual_yield)
                select * from unnest(%s::date[], %s::double precision[])
                on conflict (date) do update set annual_yield = excluded.annual_yield
                """,
                ([d.date() for d in yields.index], yields.tolist()),
            )
        return len(yields)

    def first_dates(self, symbols: list[str]) -> dict[str, date | None]:
        """Each symbol's first stored trading day: the first day a run from any start has data
        for it, the day the run's late-start warning names. Read-only, so it fetches nothing.

        None when that day isn't known yet: nothing is stored, or history was fetched only from
        after the backfill floor, so a run starting earlier fetches more first."""
        with connection() as conn:
            rows = conn.execute(
                """
                select s.symbol,
                  case when coalesce(sy.history_from, %(floor)s) <= %(floor)s then
                    (select min(p.date) from public.prices_daily p where p.symbol = s.symbol)
                  end as first_date
                from unnest(%(symbols)s::text[]) as s(symbol)
                left join public.symbols sy on sy.symbol = s.symbol
                """,
                {"symbols": symbols, "floor": self.backfill_floor},
            ).fetchall()
        return {r["symbol"]: r["first_date"] for r in rows}

    def coverage(self) -> PriceCoverage:
        """The stalest last sync of the symbols that have synced, which is the last complete
        nightly sync (a run that fails partway leaves some symbols older), and the earliest and
        latest stored days across all symbols. A symbol is registered without a sync time only
        for the moment before its first sync sets one."""
        with connection() as conn:
            row = conn.execute(
                """
                select
                  (select min(last_synced_at) from public.symbols) as last_synced_at,
                  (select min(date) from public.prices_daily) as first_date,
                  (select max(date) from public.prices_daily) as last_date
                """
            ).fetchone()
        return PriceCoverage(row["last_synced_at"], row["first_date"], row["last_date"])

    def ensure_history(self, symbols: list[str], start: date) -> None:
        """Backfill any symbol we have never fetched, or not fetched back far enough."""
        assert self.alpaca is not None
        start = max(start, self.backfill_floor)
        with connection() as conn:
            known = {
                r["symbol"]: r["history_from"]
                for r in conn.execute(
                    "select symbol, history_from from public.symbols where symbol = any(%s)",
                    (symbols,),
                )
            }
        needed = [s for s in symbols if s not in known or (known[s] or date.max) > start]
        if not needed:
            return
        log.info("backfilling %s from %s", needed, start)
        bars = self.alpaca.daily_bars(needed, start, date.today())
        found = sorted(set(bars["symbol"])) if not bars.empty else []
        with connection() as conn:
            upsert_bars(conn, bars)
            # Only register symbols Alpaca actually knows, so typos don't get synced forever.
            for symbol in found:
                conn.execute(
                    """
                    insert into public.symbols (symbol, history_from, last_synced_at)
                    values (%s, %s, now())
                    on conflict (symbol) do update set
                      history_from = least(public.symbols.history_from, excluded.history_from),
                      last_synced_at = now()
                    """,
                    (symbol, start),
                )

    def refresh_all(self) -> dict[str, int]:
        """Re-download the full history of every tracked symbol. Idempotent.

        Why full history and not just the last few days: adjusted prices are rewritten
        backwards every time a symbol pays a dividend or splits. Appending only new days
        would mix two adjustment bases and create fake price jumps on those dates."""
        assert self.alpaca is not None
        with connection() as conn:
            tracked = conn.execute(
                "select symbol, coalesce(history_from, %s) as history_from from public.symbols",
                (self.backfill_floor,),
            ).fetchall()
        by_start: dict[date, list[str]] = {}
        for r in tracked:
            by_start.setdefault(r["history_from"], []).append(r["symbol"])
        rows = 0
        for start, symbols in by_start.items():
            bars = self.alpaca.daily_bars(symbols, start, date.today())
            rows += len(bars)
            with connection() as conn:
                upsert_bars(conn, bars)
                conn.execute(
                    "update public.symbols set last_synced_at = now() where symbol = any(%s)",
                    (symbols,),
                )
        return {"symbols": len(tracked), "rows": rows}


def upsert_bars(conn: psycopg.Connection, bars: pd.DataFrame) -> None:
    if bars.empty:
        return
    with conn.cursor() as cur:
        cur.execute(
            "insert into public.symbols (symbol) select unnest(%s::text[]) on conflict do nothing",
            (sorted(set(bars["symbol"])),),
        )
        cur.execute("create temp table _bars (like public.prices_daily) on commit drop")
        with cur.copy(
            "copy _bars (symbol, date, open, high, low, close, volume) from stdin"
        ) as copy:
            for row in bars.itertuples(index=False):
                copy.write_row(row)
        cur.execute(
            """
            insert into public.prices_daily (symbol, date, open, high, low, close, volume)
            select symbol, date, open, high, low, close, volume from _bars
            on conflict (symbol, date) do update set
              open = excluded.open, high = excluded.high, low = excluded.low,
              close = excluded.close, volume = excluded.volume
            """
        )
