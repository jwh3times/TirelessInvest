import math
from datetime import date

import numpy as np
import pandas as pd
import pytest

from tirelessinvest.engine.backtest import BacktestError, BacktestRequest, run_backtest
from tirelessinvest.engine.data import Bars, SyntheticPriceStore, synthetic_bars
from tirelessinvest.engine.metrics import performance, risk_adjusted_verdict
from tirelessinvest.engine.risk import (
    LEGACY_RISK_PRESETS,
    RISK_PRESETS,
    RiskSettings,
    apply_risk,
)
from tirelessinvest.engine.simulator import Costs, decision_days, simulate
from tirelessinvest.engine.strategies import STRATEGIES, Strategy, build_strategy
from tirelessinvest.engine.strategies.base import StrategyParams

NO_COSTS = Costs(fee_bps=0, slippage_bps=0)


def tbill_at(index: pd.DatetimeIndex, daily: float = 0.0) -> pd.Series:
    """T-bills returning the same amount every day; nothing, unless told otherwise."""
    return pd.Series(daily, index=index)


def linear_bars(symbol: str = "AAA", days: int = 30, start_price: float = 100.0) -> Bars:
    dates = pd.bdate_range("2024-01-01", periods=days)
    close = pd.DataFrame({symbol: start_price + np.arange(days, dtype=float)}, index=dates)
    open_ = close.shift(1).fillna(start_price)  # opens at previous close
    return Bars(open=open_, close=close)


def test_buy_and_hold_matches_price_return_without_costs():
    bars = linear_bars()
    result = simulate(
        bars,
        build_strategy("fixed_weights", {"weights": {"AAA": 1.0}}),
        start=date(2024, 1, 1),
        starting_cash=1000,
        rebalance="never",
        costs=NO_COSTS,
        tbill=tbill_at(bars.dates),
    )
    # Decides at day-0 close (100), buys at day-1 open (= day-0 close = 100).
    expected = 1000 * bars.close["AAA"].iloc[-1] / 100.0
    assert result.equity.iloc[-1] == pytest.approx(expected)
    assert result.equity.iloc[0] == 1000  # first day is all cash
    assert len(result.trades) == 1


def test_monthly_trend_mix_keeps_core_and_earns_interest_after_selling():
    dates = pd.bdate_range("2024-01-01", "2024-04-02")
    close = pd.DataFrame({"GLD": 150.0 - np.arange(len(dates)), "QQQ": 100.0}, index=dates)
    close.loc["2024-01-31":"2024-02-14", "QQQ"] = 110
    close.loc["2024-02-28":"2024-02-29", "QQQ"] = 90
    close.loc["2024-03-28":, "QQQ"] = 120
    strategy = build_strategy(
        "sma_trend", {"sma_days": 10, "core": ["GLD"]}, mix={"GLD": 0.4, "QQQ": 0.6}
    )
    assert strategy.target_weights(close.iloc[:5]).to_dict() == {"GLD": 0.4}
    assert strategy.target_weights(close.loc[:"2024-01-31"]).to_dict() == {"GLD": 0.4, "QQQ": 0.6}
    rates = tbill_at(dates)
    rates.loc["2024-03-04"] = 0.001
    result = simulate(
        Bars(open=close.shift().fillna(close), close=close),
        strategy,
        start=date(2024, 1, 1),
        starting_cash=10000,
        rebalance="monthly",
        tbill=rates,
        costs=NO_COSTS,
    )
    assert [(t.date, t.side) for t in result.trades if t.symbol == "QQQ"] == [
        (date(2024, 2, 1), "buy"),
        (date(2024, 3, 1), "sell"),
        (date(2024, 4, 1), "buy"),
    ]
    assert result.total_interest == pytest.approx(result.equity.loc["2024-02-29"] * 0.6 * 0.001)
    assert result.final_shares["GLD"] > 0


def test_trend_slots_follow_individual_averages_and_preserve_plain_trend():
    prices = pd.DataFrame({"A": range(11), "B": range(11, 0, -1)})
    params = {"sma_days": 10}
    trend = build_strategy("sma_trend", params, mix={"A": 0.3, "B": 0.7})
    assert trend.target_weights(prices.iloc[:9]).empty
    assert trend.target_weights(prices.iloc[:10]).to_dict() == {"A": 0.3}
    assert trend.target_weights(prices.mask(prices == 3)).empty
    assert trend.target_weights(prices).to_dict() == {"A": 0.3}
    assert trend.target_weights(prices.iloc[::-1]).to_dict() == {"B": 0.7}
    assert build_strategy("sma_trend", params).target_weights(prices).to_dict() == {"A": 0.5}
    split = build_strategy("sma_trend", {**params, "concentrate": True})
    assert split.target_weights(prices).to_dict() == {"A": 1.0}

    # Without a mix the first open puts half into A at 20, or all with splitting.
    # A gains 10% and B stays below trend.
    dates = pd.bdate_range("2024-01-01", periods=12)
    close = pd.DataFrame({"A": [*range(10, 21), 22], "B": range(30, 18, -1)}, index=dates)
    bars = Bars(open=close.shift().fillna(close), close=close)
    for strategy, expected in [(build_strategy("sma_trend", params), 1050), (split, 1100)]:
        result = simulate(
            bars,
            strategy,
            start=dates[10].date(),
            starting_cash=1000,
            rebalance="monthly",
            tbill=tbill_at(dates),
            costs=NO_COSTS,
        )
        assert result.equity.iloc[-1] == pytest.approx(expected)


def test_costs_reduce_returns():
    bars = synthetic_bars(["A", "B", "C"], date(2020, 1, 1), date(2022, 12, 31))
    kwargs = dict(
        start=date(2020, 1, 1),
        starting_cash=10_000,
        rebalance="daily",
        tbill=tbill_at(bars.dates),
    )
    strat = build_strategy("fixed_weights", {})
    free = simulate(bars, strat, costs=NO_COSTS, **kwargs)
    costly = simulate(bars, strat, costs=Costs(fee_bps=10, slippage_bps=10), **kwargs)
    assert costly.equity.iloc[-1] < free.equity.iloc[-1]
    assert costly.total_fees > 0 and costly.total_slippage > 0


class PeekingCheck(Strategy):
    """Records the last date it was shown, to prove the simulator never leaks the future."""

    key = "peek"
    label = description = "test"
    params_model = StrategyParams

    def __init__(self):
        super().__init__(StrategyParams())
        self.seen: list[pd.Timestamp] = []

    def warmup_days(self) -> int:
        return 0

    def target_weights(self, close):
        self.seen.append(close.index[-1])
        return pd.Series({close.columns[0]: 1.0})


def test_no_lookahead_and_next_open_execution():
    bars = synthetic_bars(["A"], date(2021, 1, 1), date(2021, 3, 31))
    strat = PeekingCheck()
    result = simulate(
        bars,
        strat,
        start=date(2021, 1, 4),
        starting_cash=1000,
        rebalance="weekly",
        costs=NO_COSTS,
        tbill=tbill_at(bars.dates),
    )
    dates = list(bars.dates)
    for decision_date, trade in zip(strat.seen, result.trades, strict=False):
        # Trade happens strictly after the information it was based on.
        assert pd.Timestamp(trade.date) > decision_date
        next_day = dates[dates.index(decision_date) + 1]
        assert pd.Timestamp(trade.date) == next_day
        assert trade.price == pytest.approx(bars.open.loc[next_day, "A"])


def test_decision_days_monthly_uses_last_trading_day():
    dates = pd.bdate_range("2024-01-01", "2024-04-30")
    mask = decision_days(dates, 0, "monthly")
    decided = [d.date() for d in dates[mask]]
    assert decided == [date(2024, 1, 1), date(2024, 1, 31), date(2024, 2, 29), date(2024, 3, 29)]


def test_volatility_target_scales_exposure_down():
    bars = synthetic_bars(["A"], date(2020, 1, 1), date(2020, 12, 31), annual_vol=0.40)
    w = apply_risk(pd.Series({"A": 1.0}), bars.close, RiskSettings(target_volatility=0.10))
    assert 0 < w["A"] < 0.5


def test_position_cap_leaves_cash():
    w = apply_risk(
        pd.Series({"A": 0.8, "B": 0.2}), pd.DataFrame(), RiskSettings(max_position_weight=0.5)
    )
    assert w.to_dict() == {"A": 0.5, "B": 0.2}


def test_delisted_symbol_is_liquidated():
    bars = linear_bars("A", 20)
    close = bars.close.copy()
    close["B"] = 50.0
    close.loc[close.index[10] :, "B"] = np.nan  # B stops trading after day 9
    open_ = close.shift(1).fillna(close.iloc[0])
    bars = Bars(open=open_, close=close)
    result = simulate(
        bars,
        build_strategy("fixed_weights", {}),
        start=date(2024, 1, 1),
        starting_cash=1000,
        rebalance="never",
        costs=NO_COSTS,
        tbill=tbill_at(bars.dates),
    )
    assert any(t.reason == "delisted" and t.symbol == "B" for t in result.trades)
    assert "B" not in result.final_shares


def test_only_uninvested_cash_earns_interest():
    dates = pd.bdate_range("2024-01-01", periods=11)
    flat = pd.DataFrame({"AAA": 100.0}, index=dates)
    result = simulate(
        Bars(open=flat, close=flat),
        build_strategy("fixed_weights", {"weights": {"AAA": 0.6}}),
        start=date(2024, 1, 1),
        starting_cash=10_000,
        rebalance="never",
        costs=NO_COSTS,
        tbill=tbill_at(dates, 0.001),
    )
    # All $10,000 is cash overnight before the first buy, so it earns $10; then 60% of $10,010
    # goes into shares that never move, and the $4,004 left compounds for nine more days.
    assert result.equity.iloc[1] == pytest.approx(10_010)
    assert result.equity.iloc[-1] == pytest.approx(6_006 + 4_004 * 1.001**9)
    assert result.total_interest == pytest.approx(result.equity.iloc[-1] - 10_000)


class YieldStore:
    """Synthetic prices with the T-bill yields a test gives, by the day they were published."""

    def __init__(self, yields: dict[str, float]) -> None:
        self.yields = pd.Series(yields, dtype=float)
        self.yields.index = pd.to_datetime(self.yields.index)

    def load(self, symbols, start, end):
        return synthetic_bars(symbols, start, end)

    def tbill_yields(self, start, end):
        return self.yields


def test_mix_holds_each_fraction_and_earns_interest_on_the_remainder_like_typed_weights():
    class MixPrices(YieldStore):
        def load(self, symbols, start, end):
            close = pd.DataFrame(
                {"AAA": [100.0, 110.0, 110.0], "SPY": [100.0, 95.0, 95.0]},
                index=pd.bdate_range(end=end, periods=3),
            )
            return Bars(open=close.shift(1).bfill(), close=close)

    store = MixPrices({"2023-12-29": 0.0, "2024-01-02": 0.0252})
    settings = dict(
        strategy="fixed_weights",
        start_date=date(2024, 1, 1),
        end_date=date(2024, 1, 3),
        risk_level=10,
        rebalance="never",
        costs=NO_COSTS,
    )
    holdings = [{"symbol": "AAA", "fraction": 0.6}, {"symbol": "SPY", "fraction": 0.2}]
    mix = BacktestRequest(**settings, universe={"mix": {"holdings": holdings}})
    legacy = BacktestRequest(
        **settings,
        universe={"symbols": ["AAA", "SPY"]},
        params={"weights": {"AAA": 0.6, "SPY": 0.2}},
    )
    report = run_backtest(mix, store)
    # $600 gained, $100 lost and then $0.20 on the remaining $2,000 cash.
    assert report["series"]["equity"] == pytest.approx([10_000, 10_500, 10_500.20], abs=0.01)
    assert report["summary"] == run_backtest(legacy, store)["summary"]


def buy_and_hold_request(weight: float, start: date, end: date, **kwargs) -> BacktestRequest:
    """SPY at `weight`, the rest in cash, with nothing capped by the risk dial."""
    return BacktestRequest(
        strategy="fixed_weights",
        params={"weights": {"SPY": weight}},
        universe={"symbols": ["SPY"]},
        start_date=start,
        end_date=end,
        rebalance="never",
        risk_level=10,
        **kwargs,
    )


def test_an_all_cash_portfolio_earns_each_day_what_t_bills_yielded_the_day_before():
    # 0.01% a day, then 0.02% from the yield published on Wednesday the 8th. Nothing is published
    # on the other days, so each uses the last known yield.
    store = YieldStore({"2019-12-31": 0.0252, "2020-01-08": 0.0504})
    report = run_backtest(buy_and_hold_request(0.0, date(2020, 1, 1), date(2020, 1, 10)), store)
    equity = dict(zip(report["series"]["dates"], report["series"]["equity"], strict=True))
    assert equity["2020-01-01"] == 10_000
    assert equity["2020-01-02"] == pytest.approx(10_001.00, abs=0.01)
    # The 8th still earns the old rate: its own yield isn't known until that evening.
    assert equity["2020-01-08"] == pytest.approx(10_000 * 1.0001**5, abs=0.01)
    assert equity["2020-01-09"] == pytest.approx(10_000 * 1.0001**5 * 1.0002, abs=0.01)
    assert report["summary"]["total_interest"] == pytest.approx(9.01, abs=0.01)

    # It did exactly as T-bills did, so there is no risk to judge and no comparison.
    assert report["summary"]["sharpe"] is None
    assert report["verdict"]["comparable"] is False
    assert report["verdict"]["better_risk_adjusted"] is None


def test_holding_the_benchmark_itself_has_no_edge_over_it():
    store = YieldStore({"2017-12-29": 0.05})
    report = run_backtest(buy_and_hold_request(1.0, date(2018, 1, 1), date(2020, 12, 31)), store)
    assert report["verdict"]["sharpe"] == report["verdict"]["benchmark_sharpe"]
    assert report["verdict"]["better_risk_adjusted"] is False


@pytest.mark.parametrize("yields", [{}, {"2020-02-03": 0.02}], ids=["none", "too-late"])
def test_a_period_with_no_known_t_bill_rate_is_refused(yields):
    req = buy_and_hold_request(1.0, date(2020, 1, 1), date(2020, 12, 31))
    with pytest.raises(BacktestError, match="T-bill rate"):
        run_backtest(req, YieldStore(yields))


def test_metrics_on_known_curve():
    idx = pd.bdate_range("2020-01-01", periods=4)
    m = performance(pd.Series([100.0, 110.0, 99.0, 121.0], index=idx), tbill=tbill_at(idx))
    assert m["total_return"] == pytest.approx(0.21)
    assert m["max_drawdown"] == pytest.approx(-0.1)


def test_sharpe_sortino_and_alpha_measure_the_return_above_t_bills():
    idx = pd.bdate_range("2020-01-01", periods=5)
    # Daily returns of 2%, -1%, 3%, 0% against 1%, -1%, 2%, 0%, while T-bills pay 0.1% a day,
    # then 0.2%.
    equity = pd.Series(100 * np.cumprod([1, 1.02, 0.99, 1.03, 1.00]), index=idx)
    benchmark = pd.Series(100 * np.cumprod([1, 1.01, 0.99, 1.02, 1.00]), index=idx)
    tbill = pd.Series([np.nan, 0.001, 0.001, 0.002, 0.002], index=idx)
    m = performance(equity, tbill=tbill, benchmark=benchmark)

    # Above T-bills: 1.9%, -1.1%, 2.8%, -0.2%, a mean of 0.85%.
    year = math.sqrt(252)
    assert m["sharpe"] == pytest.approx(0.0085 / math.sqrt(0.000981 / 3) * year)
    assert m["sortino"] == pytest.approx(0.0085 / math.sqrt(0.000125 / 4) * year)
    # A beta of 1.4, on a benchmark that averaged 0.35% above T-bills.
    assert m["beta"] == pytest.approx(1.4)
    assert m["alpha"] == pytest.approx((0.0085 - 1.4 * 0.0035) * 252)
    # Volatility is the portfolio's own, not its distance from T-bills.
    assert m["volatility"] == pytest.approx(math.sqrt(0.001 / 3) * year)


def test_metrics_need_a_t_bill_return_for_every_day():
    idx = pd.bdate_range("2020-01-01", periods=5)
    equity = pd.Series([100.0, 101.0, 100.0, 102.0, 103.0], index=idx)
    with pytest.raises(ValueError, match="T-bill"):
        performance(equity, tbill=tbill_at(idx[2:], 0.001))


def alternating_curve(up: float, down: float, days: int = 253, start: str = "2020-01-01"):
    """An equity curve whose daily returns alternate between `up` and `down`."""
    returns = np.where(np.arange(days - 1) % 2 == 0, up, down)
    values = 100.0 * np.cumprod(np.concatenate([[1.0], 1.0 + returns]))
    return pd.Series(values, index=pd.bdate_range(start, periods=days))


def alternating_sharpe(up: float, down: float, n: int = 252) -> float:
    """Sharpe (risk-free 0, annualised over 252 days) of n alternating daily returns, by hand."""
    mean, std = (up + down) / 2, abs(up - down) / 2 * (n / (n - 1)) ** 0.5
    return mean / std * 252**0.5


CALM = (0.001, 0.0)  # earns little, barely moves
WILD = (0.02, -0.016)  # earns more, swings hard


def verdict_without_tbills(equity: pd.Series, benchmark: pd.Series) -> dict:
    return risk_adjusted_verdict(equity, benchmark, tbill=tbill_at(equity.index))


def test_verdict_prefers_higher_sharpe_even_with_lower_cagr():
    v = verdict_without_tbills(alternating_curve(*CALM), alternating_curve(*WILD))
    assert v["comparable"] is True
    assert v["better_risk_adjusted"] is True
    assert v["sharpe"] == pytest.approx(alternating_sharpe(*CALM))
    assert v["benchmark_sharpe"] == pytest.approx(alternating_sharpe(*WILD))
    assert v["cagr_difference"] < 0  # the CAGR shortfall is still reported


def test_verdict_reports_worse_when_sharpe_is_lower_despite_higher_cagr():
    v = verdict_without_tbills(alternating_curve(*WILD), alternating_curve(*CALM))
    assert v["comparable"] is True
    assert v["better_risk_adjusted"] is False
    assert v["cagr_difference"] > 0


def test_verdict_is_not_comparable_when_a_sharpe_is_undefined():
    flat = pd.Series(100.0, index=pd.bdate_range("2020-01-01", periods=5))
    v = verdict_without_tbills(alternating_curve(*CALM, days=5), flat)
    assert v["comparable"] is False
    assert v["better_risk_adjusted"] is None
    assert v["benchmark_sharpe"] is None
    assert v["cagr_difference"] is not None


def test_verdict_measures_the_benchmark_over_the_strategys_dates_only():
    # The benchmark's series starts 100 days earlier, with a crash the strategy never faced.
    crash = alternating_curve(-0.03, -0.01, days=101, start="2019-08-14")
    later = alternating_curve(*WILD, start=crash.index[-1].strftime("%Y-%m-%d"))
    bench = pd.concat([crash, later.iloc[1:] / 100.0 * crash.iloc[-1]])
    strategy = alternating_curve(*CALM, start=crash.index[-1].strftime("%Y-%m-%d"))
    v = verdict_without_tbills(strategy, bench)
    assert v["benchmark_sharpe"] == pytest.approx(alternating_sharpe(*WILD))


def test_a_t_bill_like_portfolio_is_not_better_than_a_benchmark_that_beat_t_bills():
    # Barely moves (0.22% a year from T-bills, as the fund BIL does) and earns a little less than
    # they do, after its fee: the least volatile portfolio there is, against a benchmark earning
    # five times as much.
    fund, stocks = alternating_curve(0.00033, 0.00005), alternating_curve(0.011, -0.009)
    v = risk_adjusted_verdict(fund, stocks, tbill=tbill_at(fund.index, 0.0002))
    assert v["comparable"] is True
    assert v["better_risk_adjusted"] is False
    assert v["sharpe"] < 0 < v["benchmark_sharpe"]


def test_a_portfolio_that_only_earns_the_t_bill_rate_has_no_sharpe_to_compare():
    # Compounding leaves rounding dust between the two; dividing by it would give a huge Sharpe.
    stocks = alternating_curve(*WILD)
    tbill = pd.Series(0.0001 + 0.00005 * np.sin(np.arange(len(stocks))), index=stocks.index)
    cash = 100 * (1 + tbill).cumprod()  # the least a backtest starts with, so the coarsest cents
    for saved in (cash, cash.round(2)):  # as simulated, and as a report stores it, to the cent
        v = risk_adjusted_verdict(saved, stocks, tbill=tbill)
        assert v["comparable"] is False
        assert v["better_risk_adjusted"] is None
        assert performance(saved, tbill=tbill)["sortino"] is None


@pytest.mark.parametrize("key", sorted(STRATEGIES))
def test_every_strategy_runs_end_to_end(key):
    req = BacktestRequest(
        strategy=key,
        universe={"preset": "multi_asset"},
        start_date=date(2018, 1, 1),
        end_date=date(2023, 12, 31),
        risk_level=3,
    )
    report = run_backtest(req, SyntheticPriceStore())
    assert len(report["series"]["dates"]) == len(report["series"]["equity"])
    assert report["summary"]["end_value"] > 0
    assert report["benchmark"]["symbol"] == "SPY"


NO_BEAR_MARKET = "this period has no long bear market"


@pytest.mark.parametrize(
    ("start", "end", "has_notice"),
    [
        (date(2016, 1, 4), date(2023, 12, 29), True),  # today's price history: no bear market
        (date(2007, 10, 1), date(2009, 3, 31), False),  # spans 2007-10 to 2009-03 exactly
        (date(2005, 1, 3), date(2012, 12, 31), False),
        (date(1999, 6, 1), date(2003, 6, 30), False),  # spans 2000-03 to 2002-10
        (date(2008, 1, 2), date(2015, 12, 31), True),  # starts after that bear market began
        (date(2000, 3, 1), date(2009, 2, 27), False),  # one whole, the other cut short
        (date(2000, 6, 1), date(2009, 2, 27), True),  # neither whole
    ],
)
def test_report_states_its_data_window_and_flags_one_with_no_long_bear_market(
    start, end, has_notice
):
    req = BacktestRequest(
        strategy="fixed_weights",
        universe={"symbols": ["SPY"]},
        start_date=start,
        end_date=end,
    )
    window = run_backtest(req, SyntheticPriceStore())["data_window"]
    assert window["first_date"] == start.isoformat()
    assert window["last_date"] == end.isoformat()
    if has_notice:
        assert window["notice"] == (
            f"Tested only from {start.isoformat()} to {end.isoformat()}: {NO_BEAR_MARKET}."
        )
    else:
        assert window["notice"] is None


def test_data_window_is_the_period_with_data_not_the_period_requested():
    class LateHistoryStore:
        """Prices that begin on 2016-01-04, like today's real history."""

        def load(self, symbols, start, end):
            return synthetic_bars(symbols, max(start, date(2016, 1, 4)), end)

        def tbill_yields(self, start, end):
            return tbill_at(pd.DatetimeIndex([start]))

    req = BacktestRequest(
        strategy="fixed_weights",
        universe={"symbols": ["SPY"]},
        start_date=date(2006, 1, 2),
        end_date=date(2020, 12, 31),
    )
    window = run_backtest(req, LateHistoryStore())["data_window"]
    assert window["first_date"] == "2016-01-04"
    assert window["notice"] is not None


HOLDOUT_TURN = pd.Timestamp("2021-12-29")  # 2023-12-29 less a two-year holdout


class TurningStore:
    """AAA climbs 20% a year until HOLDOUT_TURN, then falls 10% a year; SPY climbs 8% a year
    throughout. Both wiggle ±1% a day so their Sharpe ratios are defined, and each day opens at
    the previous close, so a buy-and-hold portfolio tracks the close exactly."""

    def __init__(self) -> None:
        dates = pd.bdate_range("2017-12-01", "2023-12-29")
        wiggle = 1 + 0.01 * np.where(np.arange(len(dates)) % 2 == 0, 1, -1)
        after = dates >= HOLDOUT_TURN
        aaa_growth = np.where(after, 0.90, 1.20) ** (1 / 252)
        close = pd.DataFrame(
            {
                "AAA": 100 * np.cumprod(aaa_growth) * wiggle,
                "SPY": 100 * np.cumprod(np.full(len(dates), 1.08 ** (1 / 252))) * wiggle,
            },
            index=dates,
        )
        self.bars = Bars(open=close.shift(1).bfill(), close=close)
        self.yields = pd.Series([0.0], index=[dates[0]])

    def load(self, symbols, start, end):
        return self.bars.select(symbols)

    def tbill_yields(self, start, end):
        return self.yields


def turning_request(**kwargs) -> BacktestRequest:
    return BacktestRequest(
        strategy="fixed_weights",
        universe={"symbols": ["AAA"]},
        start_date=date(2018, 1, 1),
        end_date=date(2023, 12, 29),
        rebalance="never",
        risk_level=10,
        costs=NO_COSTS,
        **kwargs,
    )


def test_holdout_splits_one_continuous_run_into_in_sample_and_held_out_sections():
    store = TurningStore()
    full = run_backtest(turning_request(), store)
    report = run_backtest(turning_request(holdout_years=2), store)

    # The full-period report is unchanged by the holdout.
    for key in ("summary", "benchmark", "verdict", "series", "data_window"):
        assert report[key] == full[key]
    assert full["in_sample"] is None and full["holdout"] is None

    in_sample, holdout = report["in_sample"], report["holdout"]
    assert (in_sample["first_date"], in_sample["last_date"]) == ("2018-01-01", "2021-12-28")
    assert (holdout["first_date"], holdout["last_date"]) == ("2021-12-29", "2023-12-29")

    # Each section measures its own stretch of the price path: the holdout from the portfolio's
    # value at the last in-sample close, which is where the one continuous run had got to.
    aaa, spy = store.bars.close["AAA"], store.bars.close["SPY"]
    first, last_in, last = "2018-01-01", "2021-12-28", "2023-12-29"
    assert in_sample["summary"]["total_return"] == pytest.approx(aaa[last_in] / aaa[first] - 1)
    assert holdout["summary"]["total_return"] == pytest.approx(aaa[last] / aaa[last_in] - 1)
    assert holdout["summary"]["start_value"] == pytest.approx(in_sample["summary"]["end_value"])
    assert holdout["summary"]["start_value"] == pytest.approx(10_000 * aaa[last_in] / aaa[first])
    assert in_sample["benchmark"]["summary"]["total_return"] == pytest.approx(
        spy[last_in] / spy[first] - 1
    )
    assert holdout["benchmark"]["summary"]["total_return"] == pytest.approx(
        spy[last] / spy[last_in] - 1
    )

    # A strategy that only shines in-sample: ahead of SPY there, behind it in the holdout.
    assert in_sample["verdict"]["better_risk_adjusted"] is True
    assert holdout["verdict"]["better_risk_adjusted"] is False
    assert holdout["verdict"]["sharpe"] == holdout["summary"]["sharpe"]
    assert holdout["verdict"]["benchmark_sharpe"] == holdout["benchmark"]["summary"]["sharpe"]


def test_each_holdout_section_is_measured_against_its_own_t_bill_rates():
    # T-bills yield nothing until the last in-sample close, then 0.02% a day through the holdout.
    store = TurningStore()
    store.yields = pd.Series([0.0, 0.0504], index=pd.to_datetime(["2017-12-01", "2021-12-28"]))
    report = run_backtest(turning_request(holdout_years=2), store)
    aaa, spy = store.bars.close["AAA"], store.bars.close["SPY"]

    def sharpe(prices: pd.Series, daily: float) -> float:
        excess = prices.pct_change().dropna() - daily
        return excess.mean() / excess.std() * 252**0.5

    in_sample, holdout = report["in_sample"], report["holdout"]
    before, after = slice("2018-01-01", "2021-12-28"), slice("2021-12-28", "2023-12-29")
    assert in_sample["verdict"]["sharpe"] == pytest.approx(sharpe(aaa[before], 0.0))
    assert in_sample["verdict"]["benchmark_sharpe"] == pytest.approx(sharpe(spy[before], 0.0))
    assert holdout["verdict"]["sharpe"] == pytest.approx(sharpe(aaa[after], 0.0002))
    assert holdout["verdict"]["benchmark_sharpe"] == pytest.approx(sharpe(spy[after], 0.0002))


def test_holdout_needs_a_year_in_sample_in_the_request():
    def request(start, end, holdout_years):
        return BacktestRequest(
            strategy="momentum",
            universe={"preset": "multi_asset"},
            start_date=start,
            end_date=end,
            holdout_years=holdout_years,
        )

    with pytest.raises(ValueError, match="at least one year in-sample"):
        request(date(2020, 1, 1), date(2022, 6, 30), 2)
    with pytest.raises(ValueError):
        request(date(2020, 1, 1), date(2023, 1, 1), 0)
    # Exactly one year in-sample is enough.
    assert request(date(2020, 6, 30), date(2023, 6, 30), 2).holdout_years == 2


def test_holdout_needs_a_year_in_sample_in_the_data_too():
    class LateHistoryStore:
        """Prices that begin on 2021-06-01, so a 2018 start has little real in-sample history."""

        def load(self, symbols, start, end):
            return synthetic_bars(symbols, max(start, date(2021, 6, 1)), end)

        def tbill_yields(self, start, end):
            return tbill_at(pd.DatetimeIndex([start]))

    req = BacktestRequest(
        strategy="fixed_weights",
        universe={"symbols": ["SPY"]},
        start_date=date(2018, 1, 1),
        end_date=date(2023, 12, 29),
        holdout_years=2,
    )
    with pytest.raises(BacktestError, match="at least one year in-sample"):
        run_backtest(req, LateHistoryStore())


def test_missing_data_is_a_clear_error():
    class EmptyStore:
        def load(self, symbols, start, end):
            return synthetic_bars(["SPY"], start, end)

    req = BacktestRequest(
        strategy="fixed_weights",
        universe={"symbols": ["ZZZZ"]},
        start_date=date(2020, 1, 1),
        end_date=date(2021, 1, 1),
    )
    with pytest.raises(BacktestError, match="ZZZZ"):
        run_backtest(req, EmptyStore())


def test_request_validation():
    with pytest.raises(ValueError):
        BacktestRequest(
            strategy="momentum",
            universe={"symbols": ["bad symbol!"]},
            start_date=date(2020, 1, 1),
            end_date=date(2021, 1, 1),
        )
    with pytest.raises(ValueError):
        BacktestRequest(
            strategy="momentum",
            universe={"preset": "us_size"},
            start_date=date(2021, 1, 1),
            end_date=date(2020, 1, 1),
        )


# The ten-level dial (#22): label, max per symbol, volatility target, cash floor.
TEN_LEVELS = {
    1: ("Preservation", 0.20, 0.04, 0.10),
    2: ("Preservation", 0.25, 0.06, 0.05),
    3: ("Conservative", 0.30, 0.08, 0.0),
    4: ("Conservative", 0.35, 0.10, 0.0),
    5: ("Moderate", 0.40, 0.12, 0.0),
    6: ("Moderate", 0.50, 0.15, 0.0),
    7: ("Growth", 0.65, 0.18, 0.0),
    8: ("Growth", 0.80, 0.22, 0.0),
    9: ("Aggressive", 1.0, 0.28, 0.0),
    10: ("Unconstrained", 1.0, None, 0.0),
}


def realized_vol(close: pd.Series, lookback: int = 63) -> float:
    return float(close.pct_change().iloc[-lookback:].dropna().std(ddof=1)) * math.sqrt(252)


def test_the_dial_has_ten_levels():
    assert sorted(RISK_PRESETS) == list(range(1, 11))


@pytest.mark.parametrize("level", sorted(TEN_LEVELS))
def test_each_risk_level_applies_its_cap_volatility_target_and_cash_floor(level):
    label, cap, target, cash = TEN_LEVELS[level]
    name, settings = RISK_PRESETS[level]
    assert name == label
    wanted = pd.Series({"A": 1.0})

    # A calm symbol never reaches the volatility target: only the cap and the cash floor bind.
    calm = synthetic_bars(["A"], date(2020, 1, 1), date(2020, 12, 31), annual_vol=0.01).close
    assert apply_risk(wanted, calm, settings)["A"] == pytest.approx(cap * (1 - cash))

    # A wild one breaches every level's target, so exposure scales down to it.
    wild = synthetic_bars(["A"], date(2020, 1, 1), date(2020, 12, 31), annual_vol=0.60).close
    vol = realized_vol(wild["A"]) * cap
    scale = 1.0 if target is None else min(1.0, target / vol)
    assert target is None or scale < 1.0
    assert apply_risk(wanted, wild, settings)["A"] == pytest.approx(cap * scale * (1 - cash))


def test_old_five_level_presets_are_kept_for_saved_backtests():
    old = {level: (label, s.model_dump()) for level, (label, s) in LEGACY_RISK_PRESETS.items()}
    base = {"vol_lookback_days": 63}
    assert old == {
        1: (
            "Preservation",
            {**base, "max_position_weight": 0.25, "target_volatility": 0.06, "cash_buffer": 0.05},
        ),
        2: (
            "Conservative",
            {**base, "max_position_weight": 0.35, "target_volatility": 0.10, "cash_buffer": 0.0},
        ),
        3: (
            "Moderate",
            {**base, "max_position_weight": 0.50, "target_volatility": 0.15, "cash_buffer": 0.0},
        ),
        4: (
            "Growth",
            {**base, "max_position_weight": 1.0, "target_volatility": 0.22, "cash_buffer": 0.0},
        ),
        5: (
            "Unconstrained",
            {**base, "max_position_weight": 1.0, "target_volatility": None, "cash_buffer": 0.0},
        ),
    }


def make_request(**kwargs) -> BacktestRequest:
    return BacktestRequest(
        strategy="momentum",
        universe={"preset": "multi_asset"},
        start_date=date(2020, 1, 1),
        end_date=date(2021, 1, 1),
        **kwargs,
    )


def test_risk_level_defaults_to_moderate_and_accepts_one_to_ten():
    assert make_request().risk_level == 5
    assert make_request().risk_settings() == RISK_PRESETS[5][1]
    assert make_request(risk_level=10).risk_settings() == RISK_PRESETS[10][1]
    for bad in (0, 11):
        with pytest.raises(ValueError):
            make_request(risk_level=bad)


def test_explicit_risk_settings_override_the_level():
    explicit = RiskSettings(max_position_weight=0.33)
    assert make_request(risk_level=2, risk=explicit).risk_settings() == explicit


def test_legacy_risk_level_needs_the_explicit_settings_it_stands_for():
    old = LEGACY_RISK_PRESETS[3][1]
    marked = make_request(risk_level=3, risk=old, legacy_risk_level=3)
    assert marked.risk_settings() == old
    with pytest.raises(ValueError, match="legacy_risk_level"):
        make_request(risk_level=3, legacy_risk_level=3)
    with pytest.raises(ValueError, match="legacy_risk_level"):
        make_request(risk_level=3, risk=LEGACY_RISK_PRESETS[2][1], legacy_risk_level=3)
    with pytest.raises(ValueError):
        make_request(risk=old, legacy_risk_level=6)
