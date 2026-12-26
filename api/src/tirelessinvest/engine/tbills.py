"""The T-bill rate: what uninvested cash earns, and what a return is measured against.

The yields are the US Treasury's 3-month yields, as annual fractions by the day they were
published. A day with none published uses the last one known.
"""

from __future__ import annotations

import pandas as pd

TRADING_DAYS = 252


def tbill_returns(yields: pd.Series, dates: pd.DatetimeIndex) -> pd.Series:
    """What T-bills returned on each of `dates`: a trading day's share of the yield known at the
    previous date's close, since a day's own yield is published only that evening.

    A date has none when no yield was known by then, and the first date never has one."""
    known = yields.reindex(yields.index.union(dates)).ffill().reindex(dates)
    return known.shift(1) / TRADING_DAYS


def on_dates(tbill: pd.Series, dates: pd.Index) -> pd.Series:
    """The T-bill return on each of `dates`. A missing one is an error: counting it as zero would
    flatter whatever barely moves."""
    found = tbill.reindex(dates)
    missing = found.index[found.isna()]
    if len(missing):
        raise ValueError(f"no T-bill return for {missing[0].date()}")
    return found
