### Changed

- Local development runs on this project's own ports, so it can run beside other local projects
  without a port clash: the web app's dev server and `pnpm preview` on 5673 (failing instead of
  moving when the port is taken), the local Supabase stack on 54340–54349 (API 54341, Postgres
  54342, Studio 54343, the Mailpit inbox 54344), and the throwaway test Postgres on 5933. The API's
  local defaults, the `.env.example` files, the `supabase-local` MCP server and the CI build
  placeholder follow, and `docs/agents/local-runs.md` lists every port. A running local Supabase
  stack picks up the new ports after `pnpm exec supabase stop` and `start`, and a `ti-test-pg`
  container made on the old port is recreated. Production is unchanged.
