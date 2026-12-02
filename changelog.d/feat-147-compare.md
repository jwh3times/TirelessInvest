### Added

- Compare puts two to four saved backtests side by side, measured again over only the dates they
  all share, so their figures can differ from each run's own result page. It overlays the growth
  of $10,000 and the drawdown, with SPY dashed and each run in its own colour and dash pattern,
  and both charts have a table view. The metrics sit side by side with SPY's, starting with the
  Sharpe edge, and a settings table marks where the runs differ.
- Ranked runs are numbered by Sharpe edge. A biased run is shown but never ranked and never comes
  first, and a run with no Sharpe edge isn't ranked either.
- Runs that share no dates say so, with each run's own period. A run that has been deleted shows
  as "Not found", and its × removes it.
- The comparison lives in the page's address (`/compare?ids=…`), so it survives a reload and can
  be bookmarked.
- Compare has its own tab in the header and in the phone's bottom bar. Runs reach it from
  History's selection bar, Compare in a run's ⋯ menu, Add to compare on a result page, and
  "+ Add from History", which goes back to History with the compared runs still ticked.
- The API's `GET /backtests/compare?ids=…` returns the comparison. It refuses fewer than two or
  more than four runs, the same run twice, and runs measured against different benchmarks, and
  answers "not found" for another user's run.

### Changed

- Ticked runs in History stay ticked when the search or filters change, so a run to compare can
  be searched for. Delete still takes only the ticked runs on screen, and says how many when some
  are hidden by the filters.
- Compare in a run's ⋯ menu in History compares it with the runs already ticked, or ticks it when
  none are, so on a phone runs can be picked for comparing, and deleted together, from the card
  list too. With four runs ticked it says there is no room rather than leave the run out.
