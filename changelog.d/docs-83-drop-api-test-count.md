### Changed

- The CI section of `docs/INFRASTRUCTURE.md` no longer gives a test count or a list of test
  areas for the `api` job, both of which had gone stale. It says the job runs every test in
  `api/tests/`, and that the API/database integration and migration-runner tests are the ones that
  need its Postgres service.
