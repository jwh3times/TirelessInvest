### Added

- Duplicate & edit, on a result page and in History's ⋯ menu, opens New backtest filled with
  that run's whole configuration. Run unchanged, it gives the same result: a run saved on the
  old 1–5 risk dial keeps its old settings, and a 4- or 5-year holdout stays selectable.
- A link to New backtest can choose its strategy and universe (`/lab?strategy=…&universe=…`).
  A strategy you can't run, or one that doesn't exist, falls back to the default, and the page
  says so.
- "Last time with this strategy" shows your newest run with the chosen strategy and its Sharpe
  edge.
- ⌘↵ (Ctrl ↵ off a Mac) runs the backtest.

### Changed

- New backtest follows the Night Desk design. Strategies and universes are cards, with a strategy
  that needs a flag shown as locked and a survivorship-biased universe marked as never ranked.
  Start chips include "All data", the holdout is None or one to three years, and the risk level
  shows its cap per symbol, volatility target and cash floor. Advanced shows a one-line summary
  while it is closed. A panel beside the form sums up the run you're about to test.
- On a phone, New backtest is one list of choices that opens a section at a time, with deposit
  presets, and a Run button stays at the bottom of the screen.
- A finished run opens its own result page. New backtest no longer shows the result below the
  form, or the introduction it showed before the first run.
