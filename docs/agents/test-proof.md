# Test proof

How `test-prover` runs one test on its own here, and how it tells a run that tested nothing from a
pass. The suites and their CI jobs are in `docs/agents/open-pr.md`; the traps of running them on
a development machine are in `docs/agents/local-runs.md`.

## Test commands

- `api/`: `tests/test_*.py`, pytest. One file: `uv run --no-sync pytest <file>`; one test, by its
  node id: `uv run --no-sync pytest "<file>::<name>"` (a parametrized one as
  `"<file>::<name>[<id>]"`). Count: pytest's closing summary, which `mutate.mjs` reads already.
  Worktree: link `api/.venv`; `--no-sync` makes `uv` use it as it is instead of reinstalling the
  project into the checkout's environment. That environment's editable install points at the
  checkout's `api/src`, but pytest puts the worktree's own `src` ahead of it (`pythonpath` in
  `api/pyproject.toml`), so tests there run the worktree's code. Any other Python command there
  imports the checkout's code unless `PYTHONPATH=src` is set. Where `uv` is not on `PATH`, see
  `docs/agents/local-runs.md`.
  - `tests/test_engine.py`, `tests/test_alpaca.py`, `tests/test_treasury.py`,
    `tests/test_heartbeat.py` and `tests/test_sync_prices.py` need nothing more.
  - `tests/test_api.py` and `tests/test_migrate.py` are integration tests: without
    `TEST_DATABASE_URL` pointing at a Postgres server they skip, which reads as `zero-match`, so
    they are not proven on a machine without one. With the throwaway container from
    `docs/agents/local-runs.md` running:
    `TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5933/postgres uv run --no-sync pytest "<file>::<name>"`.
- repo root: `scripts/*.test.mjs`, node's runner. One file: `node --test <file>`; one test:
  `node --test --test-name-pattern="<name>" <file>`. Worktree: link `node_modules`.
- `web/`: `src/**/*.test.ts`, Vitest, for the pure logic modules (no React, no network), plus
  `src/styles.test.ts`, which reads the stylesheet's text (`./styles.css?raw`). Vitest blanks every
  CSS import unless `test.css.include` in `web/vite.config.ts` lets it through, so that test first
  asserts the text holds `.sr-only {`. Run Vitest's entry script with `node`, from `web/`:
  `pnpm exec` can try to install into a linked
  `node_modules` and fail before Vitest starts, and in a worktree under Git Bash's `/tmp` the
  `node_modules/.bin/vitest` shim hands Node a `C:\tmp\…` path and fails with
  `MODULE_NOT_FOUND`; either reads as a red. One file:
  `node node_modules/vitest/vitest.mjs run <file>`; one test:
  `node node_modules/vitest/vitest.mjs run <file> -t "<describe> > <it>"` (Vitest joins the
  titles with ` > `), or `-t "<it>"` alone, which matches as a substring. Count: the closing `Tests`
  line. A `-t` that matches nothing still exits 0, with every test `skipped` and no `passed`; read
  that as `zero-match`. Worktree: link `web/node_modules`. Pages and components have no tests,
  and the stylesheet only that one; their check is the `pnpm build` typecheck and bundle, and a
  manual run of the app at 390px and 1024px, in both themes (#205 kept that over a browser test
  runner).

## Guide

docs/agents/local-runs.md
