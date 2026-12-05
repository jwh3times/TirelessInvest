### Added

- The nightly price sync can now report each run to a heartbeat check, which emails the owner when
  a run fails or hasn't reported by about an hour after its 22:30 UTC start. That covers a run
  that never starts, and a database that has paused. It's on once the new `SYNC_HEARTBEAT_URL`
  setting holds the check's ping URL. Pinging never changes a run's outcome, and the job never
  logs the URL, which is a secret.
