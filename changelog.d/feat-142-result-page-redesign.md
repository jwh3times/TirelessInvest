### Added

- A result page shows growth against SPY on a linear or log scale, with the holdout years shaded,
  and the drawdown and the share of money invested under it.
- A rolling 12-month return against SPY, saying in how many windows the strategy was ahead.
- Every chart on the result page has a table view, the phone's monthly heat map included.
- A full Strategy / SPY / Δ table: total return, CAGR, volatility, Sharpe, Sortino, max drawdown,
  drawdown duration, Calmar, beta, alpha, correlation, best and worst month, costs and turnover.
  Each difference is marked better or worse for the strategy.
- The in-sample and holdout Sharpe side by side, with one line on whether the two periods agree,
  and every figure for both periods one click away.
- Holdings at the end as weight bars, with their shares and value one tap away.
- Copy link copies the address of a saved result and says when it has.
- On a phone, the result page opens with headline tiles, shows one chart at a time under tabs, and
  folds the full metrics away under "All metrics"; tapping a month in the heat map reads its
  return.

### Changed

- The result page follows the Night Desk design. Its headline says what the starting money became
  against SPY, its verdict sits beside the data-window notice and every warning, and its trades
  are in a section that opens on request.
- A result's settings show as pills under its name: the strategy, its parameters, the universe by
  name and size (a custom list by its first five symbols), the rebalance, the risk level, the
  costs, the holdout and any benchmark other than SPY. The requested start and end dates are no
  longer repeated there; the dates actually tested show beside the verdict.
