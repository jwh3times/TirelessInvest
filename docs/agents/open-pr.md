# Open PR

## Fast checks

- Repo root: `node scripts/sync-agents.mjs --check`, fixed by `node scripts/sync-agents.mjs`,
  committing both sides.
- Repo root: `node scripts/check-skills.mjs`, fixed by re-running the install commands in the
  `shared-skills` block of `AGENTS.md`.
- Repo root: `node scripts/lint-agent-neutrality.mjs`.
- Repo root: `node scripts/check-docs.mjs`.
- Repo root: `node scripts/check-python-version.mjs`, fixed by making `api/.python-version` name
  the Python of the `api/Dockerfile` base image.
- Repo root: `node --test "scripts/*.test.mjs"`, only when `scripts/` or
  `docs/agents/guard.md` changed (`scripts/guard-rules.test.mjs` tests its Supabase rules).
- `api/`: `uv run ruff check .`, only when `api/` changed.
- `api/`: `uv run ruff format --check .`, only when `api/` changed, fixed by `uv run ruff format .`.
- `api/`: `uv run pytest -q`, only when `api/` changed (the database tests skip without
  `TEST_DATABASE_URL`: [local-runs.md](local-runs.md#tests)).
- `web/`: `pnpm test`, only when `web/` changed (Vitest, the logic modules' tests).
- `web/`: `pnpm build`, only when `web/` changed (`tsc -b` and the Vite build).

CI runs every repo-root entry above in its `agents` job on every run, the script tests included,
and the `api` and `web` entries in their own jobs. The `api` job runs the whole pytest suite
against its Postgres service, so the database tests that skipped locally are proven there. The
`changelog` job runs the `Changelog check` on every pull request, Dependabot's included.

The `Main branch rules` ruleset on `main` requires a PR (merge commits only, review threads
resolved), the `api`, `web`, `changelog` and `agents` checks passing on a branch up to date with
`main`, and CodeQL code scanning (`gh api repos/jwh3times/TirelessInvest/rules/branches/main`). It
also asks Copilot to review each push to a non-draft PR, though no Copilot review has appeared on
this repository (`docs/INFRASTRUCTURE.md` §8.1).
