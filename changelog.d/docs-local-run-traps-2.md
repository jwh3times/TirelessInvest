### Changed

- `docs/agents/local-runs.md` records three more local-run traps: Docker Desktop may be stopped
  when a session starts (and how to start it), a stopped background `uvicorn` leaves `python.exe`
  holding port 8000 as Vite holds 5173, and `npx -y pnpm@10 test` and `build` reuse a pnpm 10
  `node_modules` without reinstalling.
- `docs/agents/test-proof.md` runs one web test with `node node_modules/vitest/vitest.mjs`: the
  `node_modules/.bin/vitest` shim fails with `MODULE_NOT_FOUND` in a `test-prover` worktree under
  Git Bash's `/tmp`, which read as a red.
