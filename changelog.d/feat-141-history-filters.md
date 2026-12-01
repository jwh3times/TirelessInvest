### Added

- History can be searched by name and filtered by strategy, universe (including custom symbol
  lists) and verdict (All, Better or Worse). The search and filters are kept in the page's address,
  so they survive a reload, and "Showing N of M" counts the runs that match. An unnamed run is found
  by the strategy name it is listed under.
- Tick runs in History and delete them together after one confirmation; any that couldn't be
  deleted are named and stay ticked.
- Each run in History has a ⋯ menu with Open and Delete, and a Load more button follows the first
  50 runs.
- The Lab's History tab shows how many runs you have saved.

### Changed

- History follows the Night Desk design: strategies and universes by name rather than their keys,
  each run's Sharpe and Sharpe edge, its risk level's name, and when it ran. On a phone, History is
  a list of cards with verdict filter chips.
- A run on a survivorship-biased universe is labelled "Biased · not ranked" in History instead of a
  verdict, and is never counted as Better or Worse by the filter. Its result page still shows its
  verdict beside the bias warning. A run on a custom symbol list is labelled "Custom universe".

### Removed

- History no longer has a Deposit column.
