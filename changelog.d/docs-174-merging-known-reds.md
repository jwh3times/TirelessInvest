### Changed

- `/land` now recognises a Cloudflare Pages API outage in the release's web deploy as a known red.
  The outage shows as `no healthy upstream`, a `503` or a malformed API response after the build
  passed, with no `401` or `403`. `/land` re-runs the failed job once, about ten minutes later,
  instead of stopping.
- The merging guide no longer reads every automatic stamp-commit deploy on Railway as lost watch
  paths. One that succeeds with the watch paths intact, as on `v0.8.3` and `v0.8.4`, is harmless.
  The guide says how to check, and keeps the `v0.7.14` recovery for lost paths or a failed deploy.
  `docs/INFRASTRUCTURE.md` and ADR 0003 now say Railway normally skips the stamp commit, rather
  than always.
