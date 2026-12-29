"""The caller's research so far, over all of their saved runs (#145): the ranking Overview and
Research show, and the figures built on it.

The ranking rules (#134, and the glossary's **Sharpe edge** and **Ranked**):

- runs are ranked by Sharpe edge, highest first;
- a run on a survivorship-biased preset is never ranked, though it is returned beside the ranking;
- nor is a run with old scoring (`metrics.SCORING`), whose edge isn't comparable with a new one's;
- a run on a custom symbol list is ranked, and flagged;
- a run whose verdict is not comparable (a Sharpe undefined) is not ranked;
- a run with a holdout ranks on its whole-period Sharpe edge, the one its headline verdict uses.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Any
from uuid import UUID

from .engine.compare import sharpe_edge

CUSTOM_UNIVERSE = "custom"
"""The universe key of a run on a custom symbol list rather than a preset."""


def is_ranked(*, biased: bool, old_scoring: bool, sharpe_edge: float | None) -> bool:
    """Whether a run takes a place in the ranking: not on a biased preset, scored by today's
    rules, and with an edge."""
    return not biased and not old_scoring and sharpe_edge is not None


@dataclass(frozen=True)
class SavedRun:
    """What the summary reads of one saved backtest."""

    id: UUID
    name: str | None
    strategy: str
    created_at: datetime
    universe: str
    """A preset's key, `mix` or `CUSTOM_UNIVERSE`."""
    mix_label: str | None
    leveraged: bool
    biased: bool
    custom: bool
    old_scoring: bool
    holdout_years: int | None
    verdict: dict[str, Any]
    """The whole-period verdict, as the run's headline shows it."""

    @property
    def sharpe_edge(self) -> float | None:
        return sharpe_edge(self.verdict)

    @property
    def ranked(self) -> bool:
        return is_ranked(
            biased=self.biased, old_scoring=self.old_scoring, sharpe_edge=self.sharpe_edge
        )

    def ref(self) -> dict[str, Any]:
        """The run's identity, as Top runs and the road name it."""
        return {"id": str(self.id), "name": self.name}

    def entry(self) -> dict[str, Any]:
        """The run as the ranking, and the lists beside it, show it."""
        return {
            **self.ref(),
            "strategy": self.strategy,
            "universe": self.universe,
            **({"mix_label": self.mix_label} if self.mix_label else {}),
            "biased": self.biased,
            "leveraged": self.leveraged,
            "custom": self.custom,
            "old_scoring": self.old_scoring,
            "holdout_years": self.holdout_years,
            "sharpe_edge": self.sharpe_edge,
            "created_at": self.created_at,
        }


def _by_edge(run: SavedRun) -> tuple:
    # Highest edge first, then runs with no edge; between equals, the newer run first, so the
    # order never shifts.
    edge = run.sharpe_edge
    return (edge is None, -(edge or 0.0), -run.created_at.timestamp(), str(run.id))


def ranking(runs: list[SavedRun]) -> list[SavedRun]:
    """The ranked runs, highest Sharpe edge first."""
    return sorted((r for r in runs if r.ranked), key=_by_edge)


def _best_edge(runs: list[SavedRun]) -> float | None:
    """The best edge scored by today's rules."""
    edges = [r.sharpe_edge for r in runs if r.sharpe_edge is not None and not r.old_scoring]
    return max(edges) if edges else None


def _old_scoring_count(runs: list[SavedRun]) -> int:
    return sum(1 for r in runs if r.old_scoring)


def strategy_figures(runs: list[SavedRun]) -> dict[str, dict[str, Any]]:
    """For each strategy the caller has run: how many runs, how many of them have old scoring, and
    over its ranked runs alone, the best Sharpe edge and how many beat the benchmark."""
    by_strategy: dict[str, list[SavedRun]] = {}
    for run in runs:
        by_strategy.setdefault(run.strategy, []).append(run)
    figures = {}
    for key, of_strategy in by_strategy.items():
        ranked = [r for r in of_strategy if r.ranked]
        figures[key] = {
            "runs": len(of_strategy),
            "ranked": len(ranked),
            "old_scoring": _old_scoring_count(of_strategy),
            "beat_benchmark": sum(1 for r in ranked if r.sharpe_edge > 0),
            "best_sharpe_edge": _best_edge(ranked),
        }
    return figures


def grid(runs: list[SavedRun]) -> list[dict[str, Any]]:
    """A cell for each strategy and universe the caller has tried, custom lists sharing one
    column: its runs, how many of them have old scoring, and the best Sharpe edge among the rest.
    A cell on a biased preset is flagged, and its edge is for showing beside the ranking only."""
    cells: dict[tuple[str, str], list[SavedRun]] = {}
    for run in runs:
        cells.setdefault((run.strategy, run.universe), []).append(run)
    return [
        {
            "strategy": strategy,
            "universe": universe,
            "biased": of_cell[0].biased,
            "runs": len(of_cell),
            "old_scoring": _old_scoring_count(of_cell),
            "best_sharpe_edge": _best_edge(of_cell),
        }
        for (strategy, universe), of_cell in sorted(cells.items())
    ]


TOP_RUNS = 2
"""How many of the highest-ranked runs Overview's Top runs puts against the benchmark."""


def top_runs(ranked: list[SavedRun]) -> list[dict[str, Any]]:
    """The highest-ranked runs' identities, from the ranking."""
    return [run.ref() for run in ranked[:TOP_RUNS]]


def road(ranked: list[SavedRun], holdout_verdict: dict[str, Any] | None) -> dict[str, Any] | None:
    """The road to paper trading for the top-ranked run, given its holdout verdict when it had a
    holdout: its Sharpe edge, and its holdout. None with no ranked run, so no step shows done."""
    if not ranked:
        return None
    top = ranked[0]
    return {
        "run": top.ref(),
        "sharpe_edge": top.sharpe_edge,
        "holdout_years": top.holdout_years,
        "holdout_verdict": holdout_verdict,
    }


FEED_LENGTH = 5
"""How many of the newest runs the recent-activity feed lists."""


def feed(runs: list[SavedRun]) -> list[SavedRun]:
    """The newest runs, newest first."""
    return sorted(runs, key=lambda r: (r.created_at, str(r.id)), reverse=True)[:FEED_LENGTH]


def feed_item(run: SavedRun, holdout_verdict: dict[str, Any] | None) -> dict[str, Any]:
    """A run as the feed shows it: as the ranking does, with its headline verdict, and its
    holdout's when it had one."""
    return {**run.entry(), "verdict": run.verdict, "holdout_verdict": holdout_verdict}


def biased(runs: list[SavedRun]) -> list[SavedRun]:
    """The runs on survivorship-biased presets, ordered as the ranking would order them, for
    showing beside it, never in it. One that also has old scoring is listed with those."""
    return sorted((r for r in runs if r.biased and not r.old_scoring), key=_by_edge)


def old_scoring(runs: list[SavedRun]) -> list[SavedRun]:
    """The runs with old scoring, biased ones included, ordered and shown the same way."""
    return sorted((r for r in runs if r.old_scoring), key=_by_edge)
