### Changed

- `docs/agents/merging.md` records a release App private key that GitHub no longer accepts as a
  known red: the `Release` run's `tag` job fails at **Create release App token** with
  `A JSON web token could not be decoded`. The owner sets a new private key as the `production`
  environment secret `RELEASE_APP_PRIVATE_KEY`, then only the newest merge's `Release` run is
  re-run, and its stamp releases every untagged merge. `docs/INFRASTRUCTURE.md` §11 points to it.
