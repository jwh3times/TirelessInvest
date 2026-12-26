### Added

- A backtest's metrics show the **interest on cash** it earned, below its fees and slippage.
- How it works explains the T-bill rate cash earns, what Sharpe is measured against, and what old
  scoring means.

### Changed

- **Every new backtest is scored by new rules, so its figures aren't comparable with older ones.**
  - Uninvested cash earns the US Treasury's 3-month yield, at the last one published by the
    trading day before, for the strategy and the benchmark alike.
  - Sharpe, Sortino and alpha measure the return above T-bills, in the verdict, the holdout and
    Compare. A portfolio that does exactly as T-bills do has no Sharpe ratio, so no comparison is
    possible.
- **Backtests saved before this version have old scoring.** They keep their figures and their own
  verdict, are labelled "Old scoring" wherever they are listed, and are never ranked or counted as
  better or worse. Overview's leaderboard, Research's records and History's Better and Worse filters
  therefore start empty until a backtest is run again. Duplicate & edit runs one again by the new
  rules, so its figures will differ, and says so.
- Compare scores every run by the new rules over the shared dates, lists runs with old scoring last,
  and takes the benchmark from a run with today's scoring when there is one.
- The nightly price sync also stores the Treasury's yields, back to 1990 the first time. If only that
  part fails, the prices are kept, backtests go on with the last yield known, and the run reports a
  failure. A backtest or comparison with no yield to be had is refused, never scored against 0%.
- On a phone, Compare's run names wrap, so long ones fit with their labels.

### Fixed

- A portfolio of T-bills no longer shows as better risk-adjusted than SPY. Sharpe was measured
  against a rate of zero, so anything that barely moved scored very high however little it earned.
- On a phone, History says when a run's risk level is on the old 1–5 scale.
