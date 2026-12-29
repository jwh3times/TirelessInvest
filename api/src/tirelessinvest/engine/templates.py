"""New backtest's templates: well-known starting points, each a complete set of form values.

A template's `config` is a backtest request without its end date, which the form sets to today.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from .risk import DEFAULT_RISK_LEVEL
from .simulator import Costs
from .strategies import Rebalance

# The start of the stored price data, as the form's "All data" choice (web/src/lib/labPrefill.ts)
# uses it.
ALL_DATA_START = "2016-06-01"
# Level 10 caps nothing, so a fixed mix is held as written: at the default level the 40% cap per
# symbol would turn 60% SPY into 40% and leave the rest in cash.
UNCAPPED = 10
# Every template holds out its last two years, so its result is checked on years it wasn't
# chosen on, as the pre-run check asks.
HOLDOUT_YEARS = 2


@dataclass(frozen=True, kw_only=True)
class Template:
    key: str
    name: str
    description: str
    strategy: str
    universe: str | dict[str, float]
    rebalance: Rebalance
    params: dict[str, Any] = field(default_factory=dict)
    risk_level: int = DEFAULT_RISK_LEVEL

    def config(self) -> dict[str, Any]:
        return {
            "strategy": self.strategy,
            "params": self.params,
            "universe": {"preset": self.universe}
            if isinstance(self.universe, str)
            else {
                "mix": {
                    "holdings": [
                        {"symbol": symbol, "fraction": fraction}
                        for symbol, fraction in self.universe.items()
                    ]
                }
            },
            "start_date": ALL_DATA_START,
            "starting_cash": 10_000,
            "rebalance": self.rebalance,
            "risk_level": self.risk_level,
            "costs": Costs().model_dump(),
            "benchmark": "SPY",
            "holdout_years": HOLDOUT_YEARS,
        }


HINDSIGHT = " Chosen with hindsight. Our price history starts in a period that suited this mix."


TEMPLATES: tuple[Template, ...] = (
    Template(
        key="sixty_forty",
        name="60/40 SPY + TLT",
        description="60% US stocks and 40% long Treasuries, rebalanced quarterly." + HINDSIGHT,
        strategy="fixed_weights",
        universe={"SPY": 0.6, "TLT": 0.4},
        rebalance="quarterly",
        risk_level=UNCAPPED,
    ),
    Template(
        key="qqq_gold",
        name="60% QQQ / 40% gold",
        description="Rebalance QQQ and gold (GLD) quarterly." + HINDSIGHT,
        strategy="fixed_weights",
        universe={"QQQ": 0.6, "GLD": 0.4},
        rebalance="quarterly",
        risk_level=UNCAPPED,
    ),
    Template(
        key="spy_gold",
        name="80% SPY / 20% gold",
        description="Rebalance SPY and gold (GLD) quarterly." + HINDSIGHT,
        strategy="fixed_weights",
        universe={"SPY": 0.8, "GLD": 0.2},
        rebalance="quarterly",
        risk_level=UNCAPPED,
    ),
    Template(
        key="core_trend",
        name="40% gold always held, 60% QQQ on trend",
        description="Hold GLD and check QQQ against its 200-day average monthly. "
        "Chosen with hindsight to limit drops rather than beat SPY's return.",
        strategy="sma_trend",
        universe={"GLD": 0.4, "QQQ": 0.6},
        rebalance="monthly",
        params={"sma_days": 200, "core": ["GLD"]},
        risk_level=UNCAPPED,
    ),
    Template(
        key="trend_multi_asset",
        name="Trend 200d on multi-asset",
        description="Hold each asset only while it is above its 200-day average.",
        strategy="sma_trend",
        universe="multi_asset",
        rebalance="monthly",
        params={"sma_days": 200},
    ),
    Template(
        key="momentum_sectors",
        name="Momentum top 3 on US sectors",
        description="Each month, hold the three sectors with the best trailing year.",
        strategy="momentum",
        universe="us_sectors",
        rebalance="monthly",
        params={"top_n": 3},
    ),
    Template(
        key="buy_and_hold_spy",
        name="Buy and hold SPY",
        description="All in the S&P 500 and never trade: the baseline every strategy has to beat.",
        strategy="fixed_weights",
        universe="us_index",
        rebalance="never",
        risk_level=UNCAPPED,
    ),
)
