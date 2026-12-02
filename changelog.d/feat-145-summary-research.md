### Added

- Research explains each strategy, universe and risk level, from the live catalogue. Its
  Strategies tab gives each strategy's default rebalance and parameters, and shows how your own
  runs with it have gone: how many runs, the best Sharpe edge, and how many ranked runs beat SPY.
  "Test this strategy →" opens New backtest with the strategy selected. A strategy you can't run
  says "Not enabled for you" and has no Test link.
- Research's Universes tab lists each universe's symbols, and marks and explains a
  survivorship-biased one. Its Risk dial tab tables every level's per-symbol cap, volatility
  target and cash floor, with the default highlighted.
- Research has its own tab in the header and in the phone's bottom bar.
- The API's `GET /backtests/summary` measures your research so far over all of your runs, not one
  page of them. It ranks runs by Sharpe edge, highest first. A run on a survivorship-biased
  universe is never ranked, though it is returned beside the ranking. A run on a custom symbol
  list is ranked and flagged, and a run with no Sharpe edge isn't ranked. A run with a holdout
  ranks on its whole period.
- The summary also gives each strategy's figures, a strategy × universe grid with one column for
  custom lists, the five newest runs with their verdicts and holdouts, the two highest-ranked
  runs, and the road to paper trading for the top-ranked run. Overview (#146) will show them.

### Changed

- The catalogue names the risk dial's default level (`default_risk_level`), and New backtest
  starts on it.
