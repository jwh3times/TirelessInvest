# TirelessInvest: Infrastructure

| | |
|---|---|
| **Status** | In production since 2026-11-11: web at https://tirelessinvest.com, API at https://api.tirelessinvest.com. Supabase on the Free plan, moving to Pro before the first invitation or paper portfolio (#207), Resend as the Auth SMTP provider, Alpaca Basic market data. |
| **Last updated** | 2026-12-26 |
| **Companion doc** | [PRD.md](PRD.md) |

This document covers how TirelessInvest is hosted: what runs where, why it was chosen, how to
set it up from scratch, how to operate it, and what's still missing.

---

## 1. Architecture at a glance

```
                        tirelessinvest.com (DNS on Cloudflare)
                 ┌───────────────────────┴────────────────────────┐
     tirelessinvest.com                                 api.tirelessinvest.com
     Cloudflare Pages (React, static)                   Railway service: api (FastAPI)
                 │                                                │
                 │  sign-in only                                  │  SQL (session pooler)
                 ▼                                                ▼
     ┌──────────────────── Supabase ─────────────────────────────────────┐
     │  Auth (issues JWTs)                    Postgres (all app data)    │
     └───────────────────────────────────────────────────────────────────┘
                 ▲                                                ▲
                 │ JWT in Authorization header                    │ SQL
     Browser ────┘──────────────────────────▶ api                 │
                                                                  │
                         Railway cron: price-sync ────────────────┘
                         (weekdays 22:30 UTC)  ───────▶ Alpaca market data API,
                                                        US Treasury yields

     GitHub (jwh3times/TirelessInvest) ──▶ GitHub Actions CI
                                       ──▶ Railway auto-deploy (api, price-sync), migrations first
                                       ──▶ GitHub Actions release: version tag, then the web app
                                           to Cloudflare Pages once the API runs the merge
```

Every merge to `main` is a release ([GLOSSARY.md](../GLOSSARY.md)): it mints the next version and
goes to production in a fixed order, migrations, then the API, then the web app (§8.2).

**Request flow:**

1. The browser signs in with Supabase Auth and receives a JWT (a signed login token).
2. Every API call sends that JWT. The API verifies it against Supabase's published signing keys,
   and checks that its user still exists (§7).
3. The API checks permissions and feature flags in Postgres, then reads or writes data.
4. The browser never queries the database directly.

## 2. Components

| Component | Platform | Repo path | What it does |
|---|---|---|---|
| Web app | Cloudflare Pages | `web/` | React 19 + Vite + TypeScript single-page app. Static files only. |
| API | Railway service `api` | `api/` | Python 3.15, FastAPI, pandas/numpy. Backtests, saved mixes, permissions, flags, admin. |
| Price sync | Railway cron service `price-sync` | `api/` (same image) | Downloads adjusted daily prices from Alpaca and T-bill yields from the US Treasury, then exits. |
| Database | Supabase Postgres | `supabase/migrations/` | All app data. Schema managed by migrations, applied by each release (§8.3). |
| Auth | Supabase Auth | `supabase/config.toml` | Email/password accounts; issues JWTs. |
| Market data | Alpaca Market Data API | `api/src/tirelessinvest/market/` | Daily bars, split/dividend-adjusted. |
| T-bill yields | `home.treasury.gov` daily par yield curve, one CSV per year | `api/src/tirelessinvest/market/treasury.py` | The 3-month yield since 1990: what uninvested cash earns, and what Sharpe, Sortino and alpha are measured against. Public, with no account or key. |
| Sync heartbeat | Healthchecks.io | `api/src/tirelessinvest/jobs/heartbeat.py` | Emails the owner when a price sync fails or doesn't report on time (§9). |
| DNS / TLS / CDN | Cloudflare | – | DNS for `tirelessinvest.com`; serves Pages; proxies the API. |
| Source + CI | GitHub + GitHub Actions | `.github/workflows/ci.yml` | Lint, API tests against a real Postgres, web tests, frontend build, changelog, agent-config and docs checks. |
| Releases | GitHub Actions | `.github/workflows/release.yml` | Stamps every merge to `main` into `CHANGELOG.md` and tags it with its version, then deploys the web app after the API (§8.2). |

## 3. Decision record

The main infrastructure choices, with the reasoning, so they can be revisited deliberately.

### 3.1 A container for the engine, not edge or serverless functions

Backtests are CPU-heavy Python (pandas/numpy) and can take 10+ seconds. Cloudflare Workers and
Supabase Edge Functions have tight CPU-time limits and limited Python package support. So the
engine runs as an ordinary long-lived container, and everything else uses managed services.

### 3.2 Railway for containers (over Fly.io and Azure Container Apps)

| | Railway | Azure Container Apps | Fly.io |
|---|---|---|---|
| Setup effort | Lowest: connect repo, builds Dockerfile | Highest: registry, environment, logs, identities | Medium |
| Scheduled jobs | Built-in cron (5-minute minimum, UTC) | Best (Container Apps Jobs with history and retries) | Weakest (hourly/daily/weekly/monthly only) |
| Burst workloads | Always-on worker | Event-driven jobs that scale to zero | Temporary machine per run |
| Idle cost | Low | Lowest compute, but registry and logs cost extra | Low |
| Secrets | Env vars in dashboard | Key Vault + managed identity (strongest) | `fly secrets` |

**Chosen: Railway.** The project's goal is exploring algorithms, not infrastructure, and Railway
has the least setup. The trade-offs accepted: weaker burst handling for big parameter sweeps,
and weaker secret management than Azure Key Vault (which matters in Phase 4).

**Exit path:** the API is a plain Dockerfile plus environment variables, and the only
Railway-specific features used are cron, the pre-deploy command and `RAILWAY_GIT_COMMIT_SHA`.
Moving to Azure Container Apps or Fly is roughly an afternoon's work.

### 3.3 Supabase for Auth and Postgres

The owner already knows it. Auth and the database in one place means login tokens and data
share an identity (`auth.users`) with no glue code. The rejected alternative, Azure Entra
External ID, would have meant two systems.

### 3.4 Browser talks to Supabase for sign-in only

All data goes through the API, which enforces permissions and flags in one place. Every table
has row-level security (RLS) on with **no policies**, and grants are revoked from Supabase's
`anon` and `authenticated` roles. So even with a valid user token, Supabase's auto-generated
REST API returns nothing. A test checks this.

Trade-off: no Supabase Realtime or direct client queries. Adding any later means writing RLS
policies deliberately.

### 3.5 Cloudflare Pages for the frontend

It's free, served from a global CDN, and DNS is already on Cloudflare. No server-side rendering
is needed for a logged-in dashboard, so a static single-page app is enough.

### 3.6 Alpaca for market data

There's a free tier for daily data, and the same company offers paper and live trading APIs, so
Phase 4 needs no new vendor. Its limit is history: it only goes back to about 2016 (PRD Q6).

### 3.7 Things deliberately not used (yet)

| Not used | Why not | Revisit when |
|---|---|---|
| Kubernetes, microservices | One API and one cron job don't need them | Never, at this scale |
| Redis / message queue | Backtests run inside the request; a Postgres `jobs` table can queue work later | Backtests regularly exceed ~30s |
| Separate staging environment, pull request preview deploys | Cost and effort for a personal project; local Supabase + CI cover most risk | Before Phase 4 (real money) |
| Feature-flag SaaS (LaunchDarkly etc.) | A table plus overrides covers it | Percentage rollouts or experiments are needed |
| Next.js / server-side rendering | Logged-in dashboard; no SEO need | A public marketing site is wanted |

## 4. Domains and DNS

The domain `tirelessinvest.com` is registered, with its DNS on Cloudflare. The app's records, all
live:

| Host | Points to | Cloudflare proxy |
|---|---|---|
| `tirelessinvest.com` | Cloudflare Pages project (custom domain) | Proxied (automatic for Pages) |
| `www.tirelessinvest.com` | Redirect (301) to `tirelessinvest.com` | Proxied |
| `api.tirelessinvest.com` | CNAME to the target Railway gives you, plus Railway's TXT verification record | Proxied (orange cloud) |
| `resend._domainkey.tirelessinvest.com`, `send.tirelessinvest.com`, `rsend.tirelessinvest.com` | Resend's records, which verify the auth email sender (§10 step 2.3): the DKIM TXT record, and the `send` and `rsend` CNAMEs (to `send.forge.rmta.net` and `rsend.forge.rmta.net`) that Resend lists for SPF, under sending | DNS only |

**Cloudflare SSL/TLS mode must be "Full", not "Full (Strict)".** Railway's documentation says
Strict breaks with Railway behind Cloudflare's proxy (error 526 during certificate renewal).
The setting is zone-wide; Pages works with "Full".

`api.` is a first-level subdomain, so the proxy works on Cloudflare's free certificates. A
deeper name (e.g. `v1.api.tirelessinvest.com`) would need Cloudflare's paid Advanced
Certificate Manager, or the proxy turned off.

Linked settings that must match the domains:

- API `CORS_ORIGINS` = `https://tirelessinvest.com`
- Supabase **Authentication → URL Configuration**: Site URL `https://tirelessinvest.com`
- Web `VITE_API_URL` = `https://api.tirelessinvest.com`

## 5. Configuration reference

### 5.1 API service (`api`) and price sync (`price-sync`)

Read by `api/src/tirelessinvest/config.py`. Names are case-insensitive.

| Variable | Used by | Example / default | Notes |
|---|---|---|---|
| `DATABASE_URL` | both | Supabase **session pooler** URI | The direct connection is IPv6-only; the pooler works over IPv4. Prepared statements are disabled in code, so transaction-mode pooling also works. |
| `SUPABASE_URL` | api | `https://<ref>.supabase.co` | Used to fetch the published signing keys (JWKS) and to check the token issuer |
| `SUPABASE_JWT_SECRET` | api | empty | Only for projects still on the legacy shared JWT secret. Leave empty to use JWKS. |
| `CORS_ORIGINS` | api | `https://tirelessinvest.com` | Comma-separated |
| `PRICE_SOURCE` | api | `db` | `synthetic` gives random prices and a flat 3% T-bill yield for demos (results carry a warning) |
| `ALPACA_KEY_ID` | both | – | **Secret** |
| `ALPACA_SECRET_KEY` | both | – | **Secret** |
| `ALPACA_FEED` | both | `sip` | All exchanges. The client falls back to `iex` if the plan refuses `sip`. |
| `ALPACA_DATA_URL` | both | `https://data.alpaca.markets` | |
| `BACKFILL_ON_DEMAND` | api | `true` | Fetch unseen symbols, and T-bill yields for a period with none stored, when a backtest needs them |
| `BACKFILL_FLOOR` | both | `2016-01-01` | Earliest date to request history from |
| `SYNC_HEARTBEAT_URL` | price-sync | empty: no heartbeat | **Secret**, sealed. The heartbeat check's ping URL (§9); the value is in the 1Password vault `TirelessInvest`. |
| `PORT` | api | set by Railway | Read by the container command |
| `RAILWAY_GIT_COMMIT_SHA` | api | set by Railway | The commit the deploy was built from, reported by `/health` (`null` outside Railway) |
| `MIGRATIONS_DIR` | both | `/app/supabase/migrations`, set in the image | Where the pre-deploy migration step reads migrations from (§8.3) |

### 5.2 Web app (`web`, build variables)

The release workflow builds the web app; Cloudflare Pages runs no build. The first three are
variables of the GitHub `production` environment (§5.3); the release workflow sets the last two.

| Variable | Example | Notes |
|---|---|---|
| `VITE_SUPABASE_URL` | `https://<ref>.supabase.co` | Public |
| `VITE_SUPABASE_ANON_KEY` | Supabase publishable / anon key | **Public by design**: it ends up in the browser bundle. Safe because RLS blocks it from all app data (§3.4). |
| `VITE_API_URL` | `https://api.tirelessinvest.com` | |
| `VITE_APP_VERSION` | `0.1.0` | The version the release minted. The footer shows `v<version> · <short commit>`, or `dev build` when unset. |
| `VITE_APP_COMMIT` | the merge commit | |

**Never put** `service_role` keys, Alpaca keys or database URLs in `VITE_*` variables. Anything
with that prefix is shipped to every visitor's browser.

### 5.3 Release workflow (GitHub `production` environment)

The `tag` and `web` jobs of `.github/workflows/release.yml` run in the GitHub environment
`production`, whose deployment branches are limited to `main`, so pull request, Dependabot and
other branches' workflows can't read its secrets.

| Name | Kind | Notes |
|---|---|---|
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_API_URL` | Environment variables | The web build values (§5.2) |
| `OP_SERVICE_ACCOUNT_TOKEN` | Environment secret | The token of the 1Password service account `TirelessInvest`, which can only read the vault `TirelessInvest` |

The job loads the Cloudflare credentials from 1Password at run time, from the item
`Cloudflare Pages deploy` in that vault: `credential` becomes `CLOUDFLARE_API_TOKEN` (an API token
with Cloudflare Pages edit permission) and `account id` becomes `CLOUDFLARE_ACCOUNT_ID`. No
Cloudflare credential is stored in GitHub.

The `tag` job pushes the changelog stamp commit to `main` as the release GitHub App, which is
installed on the repository with Contents write and is the `main` ruleset's one bypass actor
([ADR 0003](adr/0003-stamp-changelog-on-tag.md)). Its key can mint a token that bypasses that
ruleset, so it is an environment secret, never a repository one:

| Name | Kind | Notes |
|---|---|---|
| `RELEASE_APP_CLIENT_ID` | Environment variable | The release App's client ID |
| `RELEASE_APP_PRIVATE_KEY` | Environment secret | The release App's private key |

## 6. Data model

The schema starts with `supabase/migrations/20261110000000_init.sql`. Later migrations in
the same directory add tables, including saved mixes.

| Table | Purpose | Key points |
|---|---|---|
| `auth.users` | Supabase-managed accounts | Admin = `raw_app_meta_data.role = 'admin'` |
| `permissions` | Catalog of permission keys | `granted_by_default` drives new users' grants |
| `user_permissions` | Who holds which permission | Filled by a trigger on new `auth.users` rows |
| `feature_flags` | Global flag values | Seeded: `strategy.mean_reversion`, `live_trading` |
| `feature_flag_overrides` | Per-user flag values | Override wins over the global value |
| `admin_audit_log` | Admin actions | Actor, action, target, details (JSON). Deleting an account replaces that user's id with `deleted user` |
| `symbols` | Tracked tickers | `history_from` prevents repeated backfills |
| `prices_daily` | Adjusted daily bars | Primary key (symbol, date); about 2,500 rows per symbol for 10 years |
| `tbill_yields` | The Treasury's 3-month yields | Primary key date; annual fractions, only for days one was published; added in `20261226000000_tbill_yields.sql` |
| `backtests` | Saved runs | Request, summary and full report as JSON. The summary's `scoring` is the version of the rules it was measured by; a row with another, or none, has [old scoring](../GLOSSARY.md). Reports of a few hundred KB are fine at this scale. |
| `mixes` | Private saved mixes | Each owner has unique names ignoring case. Holdings keep their order in a JSON array. The form uses `updated_at` to prevent stale edits. Backtests keep their own copies. Added in `20261227010000_saved_mixes.sql`. |

All tables have RLS on with no policies; grants for `anon` and `authenticated` are revoked.

**Migrations workflow:** add a new timestamped file under `supabase/migrations/`, test it
locally with `pnpm exec supabase db reset`, which wipes the local database (an agent runs it
only on the owner's word at the guard's prompt, `docs/agents/guard.md`), and merge it with the
code that needs it: the release applies the migration to production before that code takes
traffic (§8.3). Keep schema changes additive; a data migration that rewrites rows must leave them
readable by the previous release
([ADR 0002](adr/0002-data-migrations-keep-rows-readable-by-the-previous-release.md)).

## 7. Security model

| Concern | Control |
|---|---|
| Who is calling | Every API route except `/health` needs a valid Supabase JWT: signature, `exp`, `aud=authenticated`, and `iss` checked, and its user must still exist in `auth.users`, so a deleted user's unexpired token gets 401. |
| Getting an account | Invitation only: sign-up is off in Supabase (§10 step 2.5; `[auth] enable_signup = false` locally), and the owner invites each person. The app's set-password screen for invitees keys on `invited_at` and a `password_set` flag in `user_metadata`; it gates only that screen, never a permission. |
| Admin rights | `app_metadata.role` only, which needs the service role to change. A test proves `user_metadata` can't grant admin. |
| Becoming admin | No API or UI path. Run `python -m tirelessinvest.cli make-admin <email>` with production `DATABASE_URL`; it refuses if an admin exists. The user then signs out and back in to refresh their token. |
| Permissions and flags | Checked on the server for each request. UI hiding is cosmetic. |
| Direct database access from browsers | Blocked by RLS with no policies plus revoked grants (tested). |
| Other users' data | Other users' backtests return 404. |
| Saved mixes | Requests for another user's saved mix return 404, even for the admin. Creating or changing a mix requires the same permissions as running it. Owners can still list and delete their mixes if they lose those permissions. |
| Deleting an account | `DELETE /me` deletes only the caller, after the email they typed matches the one in `auth.users`. It refuses the admin, read from the database rather than the token. One transaction anonymises the user's admin audit entries and deletes the `auth.users` row, which cascades to their backtests, saved mixes, permissions, flag overrides and Supabase sessions. |
| Secrets | Railway variables (Alpaca keys, DB URL, the price sync's heartbeat URL). The owner keeps the production values in a password manager, never in `.env` files. Nothing secret in the repo or the web bundle. The database credential stays in Railway: migrations run there, not in CI ([ADR 0001](adr/0001-railway-applies-migrations-at-deploy.md)). The release workflow's Cloudflare token comes from 1Password, through a secret only the `main`-only `production` environment can read (§5.3). |
| Release tags | A tag ruleset on `v*` blocks updating or deleting a version tag once the release workflow has pushed it. |
| Pushes to `main` | The `main` ruleset requires a pull request and its checks. Its one bypass actor is the release GitHub App, whose token only the release workflow's `tag` job uses, to push the changelog stamp commit and tags. The App's key is a secret of the `main`-only `production` environment, so no other branch's workflow can mint that token (§5.3, [ADR 0003](adr/0003-stamp-changelog-on-tag.md)). |
| CORS | Only `CORS_ORIGINS` may call the API from a browser. |
| Container | Runs as a non-root user (uid 10001). |
| Code scanning | CodeQL (GitHub's default setup) scans pull requests and runs weekly; `main` accepts no merge with a CodeQL error or warning, or a medium-or-higher security alert (§8.1). |
| Dependencies | Dependabot alerts and security updates are on. `.github/dependabot.yml` opens version updates daily at 05:00 US Eastern for the API (uv), the web app (npm), the pinned Supabase CLI (npm, at the root), the API's Docker base image and GitHub Actions, with minor and patch updates grouped per package ecosystem (the Docker image and the Supabase CLI update one version at a time). |
| Token freshness | Role changes reach the API only after the user's token refreshes (up to about an hour) or they sign in again. Acceptable with a single admin. |

**Gaps:**

- no rate limiting;
- no web application firewall rules;
- no security headers (CSP) on the Pages site.

See §11.

## 8. Build, deploy and CI

### 8.1 Continuous integration (`.github/workflows/ci.yml`)

Runs on every push to `main` and on every pull request, except the release workflow's stamp
commit, whose `[skip ci]` skips it (§8.2):

- **api job:** `uv sync --frozen` → `ruff check` → `ruff format --check` → `pytest`, with a
  Postgres 17 service container, on the Python that `api/.python-version` pins. That runs every
  test in `api/tests/`; the API/database integration and migration-runner tests need the service.
- **web job:** `pnpm install --frozen-lockfile` → `pnpm test` (Vitest) → `pnpm build`, which
  type-checks and builds.
- **changelog job:** on pull requests, Dependabot's included, `node scripts/check-changelog.mjs`
  checks that the branch's `changelog.d/` fragment parses and that it leaves `CHANGELOG.md`'s
  sections and other merges' fragments alone (`docs/agents/releases.md`). It never requires a
  fragment. On a push to `main` it passes without checking.
- **agents job:** `sync-agents.mjs --check` → `check-skills.mjs` → `lint-agent-neutrality.mjs` →
  `check-docs.mjs` → `check-python-version.mjs` → the script tests, all on Node 22 with nothing
  installed. It fails when the agent config mirror is stale, an installed skill differs from
  `skills-lock.json`, a skill or agent source is not tool-neutral, a doc link or the `Doc map` in
  `docs/agents/docs.md` is out of date, `api/.python-version` and the `api/Dockerfile` base image
  name different Python minors, or a script test fails. Dependabot bumps only the base image, so
  its Python bump stays red here until the pin moves with it.

The `Main branch rules` ruleset makes all four jobs required checks on `main`, with the branch up
to date before merge. It also requires a pull request (merge commits only, review threads
resolved) and CodeQL code scanning (GitHub's default setup, weekly and on pull requests), and it
blocks force-pushes and deletion of `main`.

The ruleset's `copilot_code_review` rule asks Copilot to review each push to a pull request that
is not a draft (`review_on_push` on, `review_draft_pull_requests` off). No Copilot review has
appeared on this repository: none of the 79 pull requests merged between the ruleset's last change
(2026-11-20) and v0.9.0 had one, so in practice the rule neither delays nor blocks a merge. If
Copilot did review, every thread it opened would have to be resolved before the merge, as the
ruleset requires of any review thread; `docs/agents/merging.md` ("Before merging") says how to
find one.

The integration tests run against plain Postgres, using `api/tests/supabase_stub.sql` to stand
in for the parts of Supabase the migrations need (`auth.users`, the `anon` and `authenticated`
roles). They apply the migrations with the same runner production uses (§8.3). Their test client
is Starlette's, running on the `httpx2` dev dependency. The pytest config in `api/pyproject.toml`
makes any `StarletteDeprecationWarning` an error, so a fallback to `httpx`, or any other Starlette
deprecation the tests reach, fails the integration tests instead of warning.

### 8.2 Releases and deployments

Every merge to `main` is a release, and goes to production in this order
([ADR 0001](adr/0001-railway-applies-migrations-at-deploy.md)):

| Step | Trigger | How |
|---|---|---|
| Database schema | Every merge to `main` | The pre-deploy command of `api` and `price-sync` applies pending migrations before the new deploy takes over (§8.3) |
| `api` | Every merge to `main` | Railway builds `api/Dockerfile` from the repository root; health check `GET /health` must pass before traffic switches |
| `price-sync` | Same image, rebuilt on every merge | Runs only on its cron schedule |
| Version tag | Every merge to `main` | `release.yml` `tag` job: `scripts/stamp-changelog.mjs` stamps the merge's changelog section, tags the merge commit `v<major>.<minor>.<build>` (computed from `VERSION` and the existing tags), pushes a `chore(release): v<x.y.z> [skip ci]` stamp commit to `main`, and creates the GitHub Release ([ADR 0003](adr/0003-stamp-changelog-on-tag.md)) |
| `web` | After the tag, once the API runs the merge | `release.yml` `web` job, below |

The stamp commit changes only `CHANGELOG.md` and `changelog.d/`. `[skip ci]` keeps CI and the
release workflow off it, and both Railway services' watch paths exclude those files (§8.5), so
Railway's push-triggered deploy normally skips it too. Without them Railway deploys it seconds after
the merge and supersedes the merge's deploy, which stalled the `v0.7.14` release (ADR 0003). So
after a release `/health` normally reports the merge commit. A merge that changes only those files,
such as an edit to `changelog.d/README.md` alone, is skipped the same way, so its `web` job fails
(§11).

Railway can still deploy the stamp commit on a push with the watch paths intact, on one service or
both (`api` on `v0.8.4`, `price-sync` on `v0.8.3`, both on `v0.9.15`), for a reason not found:
#97 closed without one. Such a deploy supersedes the merge's. All of these succeeded, and one that
succeeds is harmless: it builds the merge's code, its pre-deploy step applies the same migrations,
and the `web` job accepts a commit that contains the merge. One that fails is the `v0.7.14` stall
again. `docs/agents/merging.md` ("After the merge") says how to tell it from lost watch paths.

Watch paths filter only push-triggered deploys. A deploy started by hand in Railway (**Deploy
Latest Commit**, or applying a service setting change) builds `main`'s tip whatever they say, and
right after a release that tip is the stamp commit. `/health` then reports the stamp commit, whose
release is the tag on its first parent (`git describe --tags <commit>`). That is harmless: it is the
merge's code, with no migration left to apply, and the `web` job accepts it. (A **Redeploy** of an
existing deployment rebuilds that deployment's own commit.)

The `web` job polls `https://api.tirelessinvest.com/health` for up to 15 minutes until it reports
the merge commit, or a later commit that contains it. It then builds
the web app with `VITE_APP_VERSION` and `VITE_APP_COMMIT` and deploys `web/dist` with `wrangler pages deploy` to the
Cloudflare Pages project `tirelessinvest`. If the API never reports the commit, the job fails and
the web app is not deployed, so it never ships ahead of the API it calls. Web deploys run one at a
time, in merge order.

The tag is minted whether or not the deploy succeeds. A deploy that fails on its code is fixed
forward with the next release; one that Railway itself fails, with the code fine, is redeployed by
hand, because Railway does not retry a failed deploy (§11). A re-run of the workflow on a tagged
commit reuses its tag. When two merges land close together, one stamp can release both, and only
the later merge's run deploys the web app, which contains the earlier one. The versioning rules are
in `docs/agents/releases.md`.

The release workflow is the only path to production for the web app: Cloudflare Pages' automatic
production and preview builds are off, and there are no staging or pull request preview deploys
(§3.7).

**Railway's "Wait for CI" stays off on both services.** It would hold the API deploy until every
workflow run on the commit finished, while the release workflow waits for the API, and neither
would move. The `main` ruleset already requires CI to pass before a merge.

### 8.3 Migrations at deploy

Railway runs `python -m tirelessinvest.jobs.migrate` as the pre-deploy command of both services,
with their `DATABASE_URL`. The runner reads `supabase/migrations/` from the image
(`MIGRATIONS_DIR`) and:

- holds a Postgres advisory lock, so the two services' runs take turns;
- applies each migration not yet recorded, in filename order, each in its own transaction, and
  stops at the first failure, exiting non-zero so the deploy does not go ahead;
- records each one in `supabase_migrations.schema_migrations`, the Supabase CLI's own history
  table, so `pnpm exec supabase migration list --remote` agrees;
- logs, and tolerates, migrations the database has recorded but the image lacks (an older image
  against a newer schema).

`python -m tirelessinvest.jobs.migrate --dry-run` lists the pending migrations without applying
them.

So a migration ships by merging it with the code that needs it. Nobody runs
`pnpm exec supabase db push --remote` against production after the first-time setup of a new
project (§10 step 2). Make schema changes additive (add columns or tables; drop them in a later
release), so the previous deploy keeps working while the new one starts, and so does an older
image after an emergency rollback. A data
migration, one that rewrites existing rows, must leave them readable by the previous release, and
its header says what a rollback would see
([ADR 0002](adr/0002-data-migrations-keep-rows-readable-by-the-previous-release.md)).

**Rollback** is a revert: revert the pull request and merge the revert, which is a new release
(fix forward). A revert does not undo a migration already applied; the schema keeps it, which is
safe because schema changes are additive and rewritten rows stay readable. Railway's and
Cloudflare Pages' own rollback buttons are an emergency stop only, followed by a revert.

### 8.4 Container image (`api/Dockerfile`)

- Built from the repository root, so the image can carry `supabase/migrations/`. The root
  `.dockerignore` admits only `api/pyproject.toml`, `api/uv.lock`, `api/src` and
  `supabase/migrations`.
- `python:3.15-slim` plus a pinned `uv` 0.11.32. `api/.python-version` pins the same minor for CI
  and local development, and CI's `agents` job fails when they differ (§8.1).
- Dependencies install in their own layer from `uv.lock` (`--frozen --no-dev`).
- The migrations sit at `/app/supabase/migrations`, named by `MIGRATIONS_DIR`.
- Default command: `uvicorn tirelessinvest.main:app --host 0.0.0.0 --port ${PORT:-8000}`.
  It trusts proxy headers so client IPs are correct behind Railway and Cloudflare.
- The `price-sync` service overrides the start command:
  `python -m tirelessinvest.jobs.sync_prices`.

Railway builds the image on every deploy. To build it locally, from the repository root:
`docker build -f api/Dockerfile -t tirelessinvest-api .`.

### 8.5 Railway service settings

The services are configured in Railway's dashboard; the repository holds no Railway config file.
Both services deploy from `jwh3times/TirelessInvest`, with:

| Setting | `api` | `price-sync` |
|---|---|---|
| Builder | Dockerfile | Dockerfile |
| Root directory | `/` | `/` |
| Dockerfile path | `api/Dockerfile` | `api/Dockerfile` |
| Watch paths | `**`, `!/CHANGELOG.md`, `!/changelog.d/**`, one per line: every push to `main` rebuilds both unless it changes only those files, as a release's stamp commit normally does; for the exceptions, and a deploy started by hand, which ignores them, see §8.2 | the same |
| Auto-deploy | on, from `main` | on, from `main` |
| Wait for CI | **off** (§8.2) | **off** |
| Pre-deploy command | `python -m tirelessinvest.jobs.migrate` | `python -m tirelessinvest.jobs.migrate` |
| Start command | the image's default | `python -m tirelessinvest.jobs.sync_prices` |
| Cron schedule | – | `30 22 * * 1-5` (UTC, §9) |
| Health check | `/health`, 60 s timeout | – |
| Restart policy | on failure, 5 retries | never |

## 9. Scheduled jobs

| Job | Schedule | What it does | Idempotent | On failure |
|---|---|---|---|---|
| `price-sync` | `30 22 * * 1-5` (UTC) = 5:30 pm EST / 6:30 pm EDT, after the US close in both | 1. Makes sure every preset-universe symbol is tracked and backfilled. 2. Re-downloads the **full** adjusted history of every tracked symbol and upserts it. 3. Re-downloads the T-bill yields from the latest stored year on (every year since 1990 the first time) and upserts them. | Yes (upsert on symbol + date, and on date) | Exits non-zero; Railway shows the failed run; the next weekday retries. Overview's status strip shows the sync as stale an hour after a run fails or doesn't start. The heartbeat check emails the owner (below). |

**Why a full re-download:** with `adjustment=all`, every dividend or split rescales a symbol's
whole past. Appending only new days would mix two price bases and invent jumps on those dates.
Cost: about 30 symbols × 10 years ≈ 75k rows, a few Alpaca requests per night.

**When only the Treasury fails:** the prices are already saved, and backtests go on with the last
yield known. The run still exits non-zero, so the heartbeat check emails the owner, but the status
strip, which reads the prices' sync, stays OK. The logged error starts "T-bill yields not
refreshed". A year's file doesn't exist until its first yields are published, so a 404 for the new
year is not a failure in the first week of January.

**The schedule is in the web app too:** Overview's status strip (`GET /status`) counts the sync
as stale once the latest weekday 22:30 UTC run is more than an hour overdue, and
`web/src/lib/statusView.ts` hard-codes that schedule. Change it there when the cron schedule
changes.

**Railway cron rules:**

- schedules are in UTC;
- the minimum interval is 5 minutes;
- the job must exit when done;
- if the previous run is still going when the next one is due, the new run is skipped, not
  queued.

**The heartbeat check (#208):** with `SYNC_HEARTBEAT_URL` set (§5.1), each run reports its
outcome to a Healthchecks.io check. A run that exits 0 pings the URL; a run that fails, by exiting
non-zero or with an error, pings the URL with `/fail` appended, and the check emails the owner at
once. The check follows the same schedule, `30 22 * * 1-5` in UTC, with one hour of grace, so a run
that never starts, hangs, or can't reach the database (a paused Supabase, §11) emails the owner by
about 23:30 UTC. Pings send no body and the job never logs the URL, so neither error text nor the
check's secret leaves the job. Pinging is best effort, with three tries and a 10-second timeout each:
a heartbeat problem is logged as a warning and never changes the run's outcome. Without the
variable the job sends nothing, as locally and in CI. The check and its email alert are set up by
hand in Healthchecks.io, outside the repository.

**On-demand backfill:** when a backtest needs a symbol the database doesn't have, or doesn't have
far enough back, the API fetches it from Alpaca during the request. Symbols Alpaca doesn't
recognize aren't registered, so a typo isn't synced forever. When a backtest or a comparison starts
before the stored T-bill yields do, the API fetches those from the Treasury in the same way.

## 10. Setup runbook (first deployment)

### Step 1: Accounts

- **Alpaca** (free): create a paper account, then generate API keys. These are for market data.
- **Supabase:** create a project. Choose Pro if the cron job must run unattended, because free
  projects pause after about a week without activity.
- **Railway:** connect your GitHub account.
- **Cloudflare:** add `tirelessinvest.com` as a site and switch nameservers at the registrar.

### Step 2: Supabase

1. Link the project and push the schema:

   ```bash
   pnpm exec supabase link --project-ref <ref>
   ```

   ```bash
   pnpm exec supabase db push --remote
   ```

   This first push is the only manual one: from then on each release applies new migrations
   (§8.3).

2. Under **Authentication → URL Configuration**, set the Site URL to
   `https://tirelessinvest.com`.
3. Under **Authentication → Emails → SMTP Settings**, turn on custom SMTP. **This is required
   before an invitation can reach anyone else.** Supabase's built-in email service only delivers
   to members of your Supabase organization, on every plan, and is heavily rate-limited.
   Production uses Resend: host, port, username and sender are the `SMTP_*` fields of the
   1Password item `TirelessInvest production`, and the password is its `RESEND_API_KEY`, a
   sending-only key. The sender's domain, `tirelessinvest.com`, is verified in Resend through its
   DKIM, `send` and `rsend` records in Cloudflare DNS (§4). Supabase then limits auth emails to
   30 an hour, adjustable under **Authentication → Rate Limits**.
4. Under **Connect**, copy the **Session pooler** connection string for `DATABASE_URL`.
5. Under **Authentication → Sign In / Providers**, turn off **Allow new users to sign up**.
   Accounts are invite-only ([PRD Q2](PRD.md#11-product-decisions)): invite people from
   **Authentication → Users → Add user → Send invitation**. The invitation links to the Site
   URL, where the app asks the invited person to set a password before continuing. Before the
   first invitation, give Alpaca the notice its terms require
   ([PRD §10](PRD.md#10-compliance-and-legal-constraints)).

### Step 3: Railway

1. Create a project from the GitHub repo `jwh3times/TirelessInvest`.
2. Create the `api` and `price-sync` services from the repo, and set each one's settings as in
   §8.5. Leave **Wait for CI** off, and set the watch paths on both, so the push of the release's
   stamp commit normally does not deploy it (§8.2).
3. Set shared variables on both services (§5.1). Mark the Alpaca keys and `DATABASE_URL` as
   sealed/secret. Set `SYNC_HEARTBEAT_URL` on `price-sync` only, sealed, once its Healthchecks.io
   check exists (§9).
4. On `api`, add the custom domain `api.tirelessinvest.com`. Copy the CNAME target and the TXT
   verification record Railway shows.

### Step 4: Cloudflare

1. DNS: add the Railway CNAME for `api` (proxied) and the TXT record.
2. SSL/TLS → Overview: set the mode to **Full**.
3. Pages: create the project `tirelessinvest` with production branch `main`. The release workflow
   builds the web app and uploads it (§8.2), so the project needs no build settings or variables.
   If it is connected to the GitHub repo, turn off its automatic production and preview builds.
4. Pages → Custom domains: add `tirelessinvest.com`.
5. Add a 301 redirect from `www.tirelessinvest.com` to `tirelessinvest.com`.
6. Create an API token with Cloudflare Pages edit permission for the release workflow.

### Step 5: GitHub and 1Password

1. In 1Password, store the token and the Cloudflare account ID in the vault `TirelessInvest`,
   item `Cloudflare Pages deploy`, fields `credential` and `account id` (§5.3). Create the service
   account `TirelessInvest`, which can only read that vault, and save its token in 1Password
   (item `Service Account Auth Token: TirelessInvest` in the owner's `dev` vault). That account
   is CI's alone. Agents on a development machine, whatever the harness, use the owner's shared
   read-only service account `ai_read` (its token is item `ai_read` in the `dev` vault), set as
   the Windows user-level `OP_SERVICE_ACCOUNT_TOKEN`; no repository file holds a token. A script
   that must write a secret runs `op` as the owner instead. 1Password can't change a service
   account's vaults after creation, so a change of vault means a new service account and a new
   token.
2. In the GitHub repo, create the environment `production` with deployment branches limited to
   `main`. Add the service account token as its secret `OP_SERVICE_ACCOUNT_TOKEN`, and the web
   build values (§5.2) as its variables.
3. Rulesets: the `Main branch rules` ruleset requires the `api`, `web`, `changelog` and `agents`
   checks and has the Copilot code review rule (§8.1), with the release GitHub App as its one
   bypass actor, set to **Always allow**; a tag ruleset on `v*` blocks updating and deleting
   version tags.
4. Install the release GitHub App on the repository, and set its `RELEASE_APP_CLIENT_ID` variable
   and `RELEASE_APP_PRIVATE_KEY` secret in the `production` environment, not the repository
   (§5.3).

### Step 6: First run

1. Trigger `price-sync` once by hand from Railway, so prices exist before the first backtest.
2. Create your account in the Supabase dashboard: **Authentication → Users → Add user**, with
   **Auto Confirm User** on. Sign-up is off (step 2.5), so the app can't create it.
3. Make yourself admin by running the CLI from the API image, from the repository root, with the
   production `DATABASE_URL` exported in your shell (never typed on the command line):

   ```bash
   docker build -f api/Dockerfile -t tirelessinvest-api .
   ```

   ```bash
   docker run --rm -e DATABASE_URL tirelessinvest-api python -m tirelessinvest.cli make-admin you@example.com
   ```

4. Sign out and back in. The Admin tab should appear.

### Step 7: Smoke test

- `GET https://api.tirelessinvest.com/health` returns `{"status":"ok","commit":"<the deployed commit>"}`.
- After a merge, the Release workflow run is green, the merge commit carries its `v*` tag and a
  GitHub Release, `main` has the `chore(release)` stamp commit with the merge's `CHANGELOG.md`
  section, and the web app's footer shows `v<version> · <short commit>` for it.
- A buy-and-hold SPY backtest from 2016 to today shows SPY results with no "synthetic data"
  warning.
- A second test account can't see the first account's backtests.
- Only the account that saved a mix can see it in Saved mixes.

## 11. Operations

| Area | Current state | Gap / next step |
|---|---|---|
| Logs | Railway service logs (API logs requests and rejected tokens); Supabase logs | Nothing aggregated or searchable long-term |
| Health | Railway health check on `/health`, which also reports the running commit | No uptime monitor. Add a free external check on `/health` and the Pages URL. |
| Releases | The Release workflow run for each merge; the `v*` tags; the footer's version and commit | No alerting on a failed run |
| Alerting | `price-sync`: a Healthchecks.io heartbeat check emails the owner when a run fails, or hasn't reported by about 23:30 UTC (§9) | Alert on repeated API 5xx errors |
| Backups | Free plan: no downloadable backups. Losing the data is accepted while the owner is the only user (#29). | Move to Pro (7 days of daily backups) before the first invitation or paper portfolio (#207), then test a restore once |
| Errors | Logged only | Consider Sentry (free tier) for API and web |
| Cost visibility | Each provider's dashboard | Set usage alerts on Railway and Supabase |

**Failure modes:**

| Failure | Effect | Mitigation |
|---|---|---|
| Alpaca down | Backtests needing a new symbol fail (502); stored symbols still work; nightly sync fails | The next nightly run recovers automatically |
| US Treasury site down | Backtests use the last yield stored; the nightly sync keeps its prices and reports a failure. Only with no yield stored for the period, as before the first sync, are backtests and comparisons refused (502) | The next nightly run recovers automatically. If the file's format changed, fix `market/treasury.py` |
| Supabase paused (free plan) | Everything fails | `price-sync`'s weekday writes keep the project active, so a pause takes about a week of failed syncs; restore it from the dashboard. Pro before the first invitation or paper portfolio (#207). The `price-sync` heartbeat emails on the first failed or missed sync (§9) |
| Supabase Auth email limits | Invitations don't reach other users | Custom SMTP (§10 step 2.3) |
| A migration fails at deploy | The new `api` and `price-sync` deploys stop and the previous ones keep running; the release's `web` job fails after 15 minutes, so the web app stays on the previous release | Fix forward: merge a fix for the migration (§8.3) |
| The API deploy fails on its code, or is slow | The previous `api` keeps serving, and the `web` job fails after 15 minutes without deploying | Check the `api` deploy in Railway. A build or health-check failure in the code: fix forward. Slow: once `/health` reports the merge or a later commit that contains it, re-run the failed `web` job |
| Railway fails the deploy itself, with the code fine | Railway does not retry a failed deploy, so the previous `api` and `price-sync` keep running and the `web` job fails after 15 minutes | Run **Deploy Latest Commit** on `api` and `price-sync` in Railway. Once `/health` reports `main`'s tip, re-run the failed `web` job (`gh run rerun <run id> --failed`), which accepts a later commit that contains the merge |
| A merge changes only `CHANGELOG.md` or `changelog.d/` | Railway's watch paths skip it (§8.5), so the API never reports it and the `web` job fails after 15 minutes; the tag, section and GitHub Release are still made | Run **Deploy Latest Commit** on `api` in Railway, then re-run the failed `web` job, which accepts a later commit that contains the merge |
| The release App's token or push fails | The `tag` job fails: the merge gets no tag, section or GitHub Release, and `web` doesn't run, though Railway still deploys the API | Check the App's installation, `RELEASE_APP_CLIENT_ID`, `RELEASE_APP_PRIVATE_KEY` and the ruleset's bypass (§5.3, §10 step 5); a key GitHub rejects (`A JSON web token could not be decoded` at **Create release App token**, `docs/agents/merging.md`) is replaced with a new private key in the `production` environment. Then re-run only the newest merge's `Release` run (`gh run rerun <run id> --failed`): its stamp releases every untagged merge |
| JWT signing key rotated | Tokens briefly rejected | The API caches published keys for 10 minutes; wait about 20 minutes after creating a standby key before rotating |
| Very long backtest | Request takes up to about 16s | Within limits today; move to a queued job if it grows (§3.7) |

## 12. Cost estimate

Prices change, so treat these as directional and check each provider's pricing page.

| Item | During development | Running for real |
|---|---|---|
| Cloudflare (DNS, Pages) | $0 | $0 |
| Supabase | $0 (free tier, pauses when idle) | ~$25/month (Pro) |
| Railway | ~$5/month (Hobby, includes some usage) | ~$5–20/month depending on usage |
| Alpaca market data | $0 (basic) | $0, intraday data for Phase 3 included |
| Longer price history (Sharadar) | $0 | About $299/year, only while a strategy is up for promotion (PRD P11); not in the total |
| SMTP provider | $0 | $0 on free tiers at low volume |
| Healthchecks.io (sync heartbeat) | $0 | $0 on the free plan |
| Domain | ~$10–15/year | same |
| **Total** | **~$5/month** | **~$30–50/month** |

## 13. How infrastructure grows with each phase

| Phase | Additions |
|---|---|
| 2: paper portfolios | Tables for portfolios, orders and positions. A daily `portfolio-runner` cron service (same image) that checks Alpaca's market calendar before acting. A `paper_portfolios` flag as kill switch. Alerting on runner failure. Possibly a Postgres `jobs` table plus a worker for long backtests. |
| 3: intraday | Alpaca's free minute bars and real-time IEX stream (PRD §8). Separate storage for minute bars: a partitioned table, or Parquet files in object storage. More CPU for simulations. Probably a background worker instead of synchronous requests. |
| 4: real money (owner only) | A staging environment. Broker keys in a dedicated secret store; consider moving the trading service to Azure with Key Vault (§3.2). Order idempotency keys, daily reconciliation against the broker, per-order and per-day limits, a kill switch, and alerting that pages the owner. A dry-run period before live orders. |

## 14. Local development

Covered step by step in the [README](../README.md#local-development). Summary:

```bash
pnpm install && pnpm exec supabase start   # at the repository root
```

```bash
cd api && cp .env.example .env && uv sync && uv run uvicorn tirelessinvest.main:app --reload
```

```bash
cd web && cp .env.example .env && pnpm install && pnpm dev
```

Integration tests need a Postgres server you can create databases on:

```bash
cd api && TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54342/postgres uv run pytest
```
