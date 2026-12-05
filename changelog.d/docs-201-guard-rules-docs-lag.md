### Changed

- The agent docs now match the tests for the guard's Supabase rules. The local fast checks run
  the script tests when `docs/agents/guard.md` changes, not only when `scripts/` does, since
  those tests check that file's rules. `docs/agents/guard.md` names every way of launching the
  Supabase CLI that its rules catch, `pnpm dlx` included. It no longer says the
  `npx -y pnpm@10 exec` form is only for when the bare `pnpm` isn't pnpm 10, since
  `docs/agents/local-runs.md` now always recommends it. When the guard refuses
  `supabase stop --no-backup`, it now suggests that form too.
