### Changed

- `docs/agents/merging.md` now says that a `BLOCKED` merge state right after a branch update can
  be stale, with every check green, so `/land` reads the PR once more before treating it as
  blocked, as on #233 and #234.
