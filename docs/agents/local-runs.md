# Local runs

Traps when running the API, the web build and the tests on a development machine, most of them seen
on the maintainer's Windows machine. The commands are in `AGENTS.md` and the README.

## Ports

This repository owns slot 5, Supabase block 54340–54349 and the private block 41500–41599, so it
can run beside the maintainer's other projects; any new port takes the lowest unused number in the
private block and goes in this table. On the maintainer's Windows machine the machine-wide map is
`C:\dev\PORTS.md`. Every port fails loudly when taken (Vite `strictPort`) instead of drifting.

| Port | Service | Set in |
| ---- | ------- | ------ |
| 5673 | Vite dev server **and** `pnpm preview` (one port, the API's only CORS origin) | `web/vite.config.ts` · `CORS_ORIGINS` in `api/.env.example` and `config.py` · `site_url`, `additional_redirect_urls` in `supabase/config.toml` |
| 8000 | FastAPI (uvicorn's default port) | `web/.env.example` `VITE_API_URL` · `web/src/lib/api.ts` fallback · `api/Dockerfile` |
| 5933 | Throwaway test Postgres `ti-test-pg` ([Tests](#tests)) | the `docker run -p` below |
| 54340 | Supabase shadow database (`db diff`) | `supabase/config.toml` |
| 54341 | Supabase API (REST, Auth, Storage) and the `supabase-local` MCP at `/mcp` | `supabase/config.toml` · `SUPABASE_URL`, `VITE_SUPABASE_URL` · `.mcp.json`, `.codex/config.toml` · `ci.yml` placeholder |
| 54342 | Supabase Postgres | `supabase/config.toml` · `DATABASE_URL` |
| 54343 | Supabase Studio | `supabase/config.toml` |
| 54344 / 54345 / 54346 | Mailpit web UI / SMTP / POP3 | `supabase/config.toml` |
| 54347 | Supabase analytics | `supabase/config.toml` |
| 54348 | Edge-runtime inspector | `supabase/config.toml` |
| 54349 | Supabase pooler (disabled) | `supabase/config.toml` |

Reserved for this repository and unused: preview 4673, Postgres 5932 and 5934, pgAdmin 5550, app 8085.

## Toolchain

- **`uv` installed with winget isn't on Git Bash's `PATH`.** Prepend its folder under
  `%LOCALAPPDATA%\Microsoft\WinGet\Packages\astral-sh.uv_*`.
- **A bare `pnpm` may be missing, or a newer major than CI's pnpm 10, and Node 26 has no
  Corepack.** A global pnpm from another Node (pnpm 12.7.0, under nvm's Node 26.4) reinstalls
  `node_modules` under its own major even for `pnpm exec` (`node_modules/.modules.yaml` then
  names it), and ignores the `pnpm` field of `package.json`, which pnpm 11 stopped reading: the
  root `package.json` lists the Supabase CLI there in `onlyBuiltDependencies`. Always
  run `npx -y pnpm@10 <command>`, the same major CI pins: `npx -y pnpm@10 test` and
  `npx -y pnpm@10 build` in `web/` run without reinstalling. The Supabase CLI isn't on `PATH`
  either: after `npx -y pnpm@10 install` at the repository root, run it as
  `npx -y pnpm@10 exec supabase <command>`.
- **`pnpm install` can stop with `ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY`**, in `web/` or at the
  root, when the existing `node_modules` came from another pnpm major or store: with no terminal,
  pnpm can't ask before purging it. `npx -y pnpm@10 install --frozen-lockfile
  --config.confirm-modules-purge=false` reinstalls. `node_modules` is regenerable; the never-remove
  list in `docs/agents/workspace.md` holds it only because it is slow to rebuild.
- **Docker Desktop may not be running, or not answering, when a session starts.** Probe it from Git
  Bash with `timeout 12 docker info` before any other `docker` command. If it isn't running, that
  fails with `failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine`:
  start `C:\Program Files\Docker\Docker\Docker Desktop.exe` and repeat the probe until it succeeds
  (about 30 seconds). Exit code 124 means Docker Desktop is unresponsive, and any `docker` command
  without a timeout hangs instead of failing. The throwaway test Postgres below and the local
  Supabase stack both need it.

## Tests

- **Without `TEST_DATABASE_URL` the integration tests skip silently.** The README's form points it
  at the local Supabase stack. With no stack, a throwaway Postgres container works:

  ```bash
  docker run -d --name ti-test-pg -e POSTGRES_PASSWORD=postgres -p 5933:5432 postgres:17
  TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5933/postgres uv run pytest -q
  ```

  A container made with the old `-p 55432:5432` keeps that port, which a Windows-reserved range
  covered: recreate it (`docker rm ti-test-pg`, then the `docker run` above). Keep the container
  between runs (`docker start ti-test-pg`, `docker stop ti-test-pg`), and check `docker start`
  succeeded before running pytest: with the variable set and nothing listening, pytest hangs
  connecting instead of failing.

## The web build

- **Set `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and `VITE_API_URL` before a build check**, to
  CI's placeholders if nothing else. Without them `web/src/lib/supabase.ts` throws at module load
  and the bundler drops the whole app as unreachable, yet the build still "succeeds": a grep of the
  bundle finds nothing.
- **A theme check on the dev server doesn't cover the built CSS.** `pnpm dev` serves
  `web/src/styles.css` as written, with native `light-dark()`; the build's Lightning CSS rewrites
  each `light-dark()` into `--lightningcss-light`/`--lightningcss-dark` variables. Check a colour or
  theme change on the build (`pnpm preview`) too.

## Running against the local stack

- **Leave `SUPABASE_JWT_SECRET` unset** for a stack started by the pinned CLI (first seen with
  3.1.0). `supabase start` prints a `JWT_SECRET`, but the CLI signs user tokens with ES256, so
  setting it makes the API reject every token with "The specified alg value is not allowed" (401).
  The README's legacy-secret case is a project still on a shared HS256 secret.
- **Environment variables can be passed inline** to `uvicorn` and `pnpm dev` instead of writing env
  files.
- **Invitation emails land in Mailpit** at <http://127.0.0.1:54344>; its
  `/api/v1/search?query=to:<email>` and `/api/v1/message/<id>` endpoints return the link.
- `supabase stop` without `--no-backup` keeps the local data.
- **The local API takes browser calls from `http://localhost:5673` only** (`CORS_ORIGINS` in
  `api/.env.example`). `web/vite.config.ts` puts `pnpm preview` on that port too, so to run the
  production build against the API, stop the dev server and run `pnpm preview`; on any other port
  every API call fails CORS.
- **Stopping a background shell that ran a server can leave the server running and holding its
  port.** After `pnpm dev` or `pnpm preview`, its `node` (Vite) child keeps 5673, so the next run
  there fails (`strictPort`); after `uv run uvicorn …`, its `python.exe` keeps 8000. Find the
  holder with `netstat -ano | grep :5673` (or `:8000`) and stop that process.
- **A stack started before the move to 54340–54349 still holds the old ports.** Run
  `npx -y pnpm@10 exec supabase stop` and `npx -y pnpm@10 exec supabase start` to pick up
  `supabase/config.toml`.

## Scripts that read values

In Git Bash on Windows, `jq -r` and `python -c 'print(...)'` end lines with `\r\n`, and `read` keeps
the `\r`. A deploy wizard that reloaded its values that way saved a `\r` into a database password,
which reached `DATABASE_URL` as `%0D` and tripped the pooler's lockout. Strip it (`"${v//$'\r'/}"`)
from every value read from `jq`, `python` or `op` output before using or saving it.
