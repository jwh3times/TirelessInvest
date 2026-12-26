"""Saved backtests re-measured side by side over the dates they all share (#147).

Each run's saved series covers its own period, so its saved figures can't be compared with
another run's over a different one. Here every run, and the benchmark, is cut to the dates all
of them have values for, rescaled to the same start, and measured again with the engine's own
metric code.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import pandas as pd

from .backtest import TbillYields, data_window, known_tbill_returns
from .metrics import drawdown_series, performance, verdict_from_summaries

GROWTH_START = 10_000.0
"""What every series is rescaled to start at: the growth of $10,000."""

UNMEASURED: dict[str, Any] = dict.fromkeys(
    ("summary", "verdict", "sharpe_edge", "growth", "drawdown")
)
"""A run's figures when the runs share too few dates to measure: each key `compare_series` gives
a run, empty."""


@dataclass(frozen=True)
class SavedSeries:
    """A saved run's equity and its benchmark's, as the report stores them, by date."""

    dates: list[str]
    equity: list[float | None]
    benchmark: list[float | None]

    def frame(self) -> pd.DataFrame:
        index = pd.to_datetime(self.dates)
        return pd.DataFrame({"equity": self.equity, "benchmark": self.benchmark}, index=index)


def sharpe_edge(verdict: dict[str, Any]) -> float | None:
    """The run's Sharpe less its benchmark's, or None when either is undefined."""
    if not verdict["comparable"]:
        return None
    return verdict["sharpe"] - verdict["benchmark_sharpe"]


def _rescaled(values: pd.Series) -> pd.Series:
    return values / float(values.iloc[0]) * GROWTH_START


def _round(values: pd.Series, digits: int) -> list[float]:
    return [round(float(v), digits) for v in values]


def compare_series(runs: list[SavedSeries], tbill_yields: TbillYields) -> dict[str, Any] | None:
    """Every run and the benchmark over the dates all the runs have values for, or None when
    they share fewer than two such dates (too few to measure a return). `tbill_yields` gives the
    T-bill yields known over those dates, which every figure is measured against.

    The benchmark series is the first run's: every run is measured against the same one, so the
    benchmark's figures are the same in each run's verdict. Put a run with today's scoring first.
    """
    frames = [run.frame().dropna() for run in runs]
    shared = frames[0].index
    for frame in frames[1:]:
        shared = shared.intersection(frame.index)
    if len(shared) < 2:
        return None

    tbill = known_tbill_returns(shared, tbill_yields)
    benchmark = _rescaled(frames[0].loc[shared, "benchmark"].astype(float))
    benchmark_summary = performance(benchmark, tbill=tbill)
    measured = []
    for frame in frames:
        growth = _rescaled(frame.loc[shared, "equity"].astype(float))
        summary = performance(growth, tbill=tbill, benchmark=benchmark)
        verdict = verdict_from_summaries(summary, benchmark_summary)
        measured.append(
            {
                "summary": summary,
                "verdict": verdict,
                "sharpe_edge": sharpe_edge(verdict),
                "growth": _round(growth, 2),
                "drawdown": _round(drawdown_series(growth), 6),
            }
        )
    return {
        "dates": [d.date().isoformat() for d in shared],
        "shared_window": data_window(shared[0].date(), shared[-1].date()),
        "benchmark": {
            "summary": benchmark_summary,
            "growth": _round(benchmark, 2),
            "drawdown": _round(drawdown_series(benchmark), 6),
        },
        "runs": measured,
    }
