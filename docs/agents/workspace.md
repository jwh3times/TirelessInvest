# Workspace

## Private companion

none

## Safe-to-remove paths

- `.pytest_cache/`, `.ruff_cache/` and `__pycache__/` (test and lint caches)
- `web/dist/` (the web build output)

## Never-remove paths

- `.env` and `.env.*` files: local configuration, not regenerable from the repository.
- `api/.venv/`, `node_modules/` (the pinned Supabase CLI) and `web/node_modules/`: regenerable,
  but slow to rebuild.
- `supabase/.temp/`: the Supabase CLI's link to the production project, made during deployment.

## Dev stack

Run the Supabase CLI pinned in the root `package.json` as `npx -y pnpm@10 exec supabase …`: a
bare `pnpm` may be another major, which reinstalls `node_modules`
([local-runs.md](local-runs.md#toolchain)). Show the local stack with
`npx -y pnpm@10 exec supabase status`, and stop it with `npx -y pnpm@10 exec supabase stop`.

**Never run:**

- `npx -y pnpm@10 exec supabase db reset` on an agent's own initiative: it wipes the local
  database. The guard asks first, and the user may approve it at that prompt, for example to test
  a new migration ([the migrations workflow](../INFRASTRUCTURE.md#6-data-model)).
- `npx -y pnpm@10 exec supabase stop --no-backup` (discards local data)
