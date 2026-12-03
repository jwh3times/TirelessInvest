### Added

- New backtest can start from a template: 60/40 SPY + TLT, Trend 200d on multi-asset, Momentum top
  3 on US sectors, or Buy and hold SPY. Choosing one under "Start from a template or a past run"
  fills the whole form, named after the template, with the last 2 years held out; the fixed mixes
  run at risk level 10 so no per-symbol cap changes them. "A past run" opens History.
- The "You're about to test" panel lists what to know before running, each line fine (✓) or a
  warning (!): whether a holdout is set, whether costs are on, a period with no long bear market, a
  survivorship-biased universe, and symbols that start trading more than a week after the start
  date, named with the same words and dates the finished run's warning uses. On a phone the
  warnings show above the Run button.
- `GET /catalog` also returns the templates, the long bear markets, and each preset universe's
  first trading dates, taken from the stored prices runs read (null where not known yet, as under
  synthetic prices). `GET /catalog/first-dates?symbols=…` returns the same dates for a custom list,
  for users who may use custom symbols; it never fetches new prices.
