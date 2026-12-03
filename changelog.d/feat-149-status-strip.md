### Added

- Overview opens with a status strip showing how fresh and how long the stored prices are:
  "Nightly sync OK" with the time it ran, or that the sync is stale, with when it last ran, once a
  weekday's 22:30 UTC sync is more than an hour overdue (none runs at weekends); the data window
  from the earliest to the latest stored day, flagged "No long bear market in range" when it spans
  neither 2000–02 nor 2008–09; and how many universes and symbols the catalogue covers. On a phone
  the same shows as pills.
- `GET /status` returns when prices last completely synced and the stored data window with its
  bear-market notice, both null before any price is stored. It carries no prices, so any signed-in
  user may read it.
