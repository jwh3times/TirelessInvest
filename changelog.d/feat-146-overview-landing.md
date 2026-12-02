### Added

- Overview is the new landing page, with its own tab in the header and in the phone's bottom bar.
  Its leaderboard lists your five highest-ranked runs by Sharpe edge and says how many are ranked
  in all. A switch, off on every visit, shows the runs on survivorship-biased universes after
  them, labelled "Biased · not ranked", never numbered and never coloured as a win or a loss.
- Overview's research map puts each strategy against each universe, with a column for custom
  symbol lists. A combination you've tried shows its best Sharpe edge and how many runs, shaded
  by how far it beat or trailed SPY. One you haven't tried, and can run, offers "+ Run", which
  opens New backtest with that strategy and universe selected. The same switch shows biased
  combinations' edges, unshaded. A strategy you can't run appears only where you have runs.
- Overview also draws the risk dial's volatility target for each level, with the default marked
  and a table view; lists your five newest runs with their verdicts and holdouts; and follows
  your top-ranked run along the road to paper trading. With no runs yet, it offers one "Run your
  first backtest" panel beside the risk dial.
- On a phone, Overview shows the leaderboard, the research map one universe at a time, and the
  road to paper trading as a progress bar with its next step.

### Changed

- The app's home address now opens Overview instead of the Lab, and so does an address the app
  doesn't know, or `/admin` for someone who isn't an admin.
