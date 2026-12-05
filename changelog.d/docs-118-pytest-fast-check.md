### Changed

- Opening a pull request that changes `api/` now runs `uv run pytest -q` locally among the fast
  checks. Without `TEST_DATABASE_URL`, the API/database integration and migration-runner tests
  skip, and every other API test runs: the engine, Alpaca client, heartbeat and price-sync tests.
  CI's `api` job still runs the whole suite against its Postgres service. The README, `AGENTS.md`
  and the API test fixtures' docstring now describe that split the same way. Before, they said
  only the engine tests run without a database, or that pytest as a whole needs Postgres.
