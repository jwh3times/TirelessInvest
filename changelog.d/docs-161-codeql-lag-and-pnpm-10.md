### Fixed

- The merging notes now cover a pull request that GitHub blocks with every check green and no new
  code-scanning alert: one CodeQL language's analysis is still running, and the merge waits for it.
  They give the command that lists each language's analysis, and say to wait rather than push.
- The local-run notes no longer assume a bare `pnpm` is CI's pnpm 10. A newer major reinstalls
  `node_modules` even for `pnpm exec`, and ignores the `pnpm` field of `package.json`, where the
  Supabase CLI's build permission lives. So the notes, the workspace settings and the README's
  prerequisites now say to run `npx -y pnpm@10`.
