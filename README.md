# TirelessInvest

An autonomous investing product in the making: you pick a risk level and the system does
the investing for you. It's built in phases, starting with the part that tells you whether
an automated strategy is worth trusting at all.

Today it is a sandbox for testing those strategies with simulated money. You choose a
strategy, a set of investments, a period, a simulated deposit and a risk level. The engine
replays history day by day, trading as the strategy would have, and compares the result
with simply buying and holding an index fund under the same costs.

**Status: Phase 1 (backtesting).** No real money, no live trading.

**Documentation:**
- [Product requirements (PRD)](docs/PRD.md): goals, users, requirements by phase, product
  decisions.
- [Infrastructure](docs/INFRASTRUCTURE.md): hosting, DNS, configuration, security, deployment
  runbook, operations.
- [AGENTS.md](AGENTS.md): guidance for coding agents: commands, the agent skills and the
  development flow.

## What's in the box

- **Backtest engine** (`api/src/tirelessinvest/engine`): pure Python, no I/O.
  - Decisions are made at the close and filled at the **next day's open**, so a strategy never
    trades at a price it has already seen. A test enforces this.
  - Fees, slippage, fractional shares, cash, and forced sale when a symbol's data ends
    (delisting).
  - Uninvested cash earns the **T-bill rate**, the US Treasury's 3-month yield, on every trading
    day after the first, at the last yield published by the trading day before. The benchmark's
    cash does too. The report states the interest earned beside the fees and slippage.
  - Metrics: CAGR, volatility, Sharpe, Sortino, max drawdown and its duration, Calmar, beta,
    alpha, correlation, turnover, costs, interest on cash, monthly returns. Sharpe, Sortino and
    alpha measure the return **above T-bills**, so holding cash earns no credit for being calm.
  - A **verdict** on every report: the strategy is better risk-adjusted when its Sharpe ratio
    beats the benchmark's over the same dates and costs, with the CAGR difference as context
    ([PRD §6.4](docs/PRD.md#64-running-a-backtest)). A portfolio that does exactly as T-bills
    do, such as one all in cash, has no Sharpe ratio, and the report says no comparison is
    possible.
  - Backtests saved before cash earned interest have [old scoring](GLOSSARY.md): they keep their
    figures and their own verdict, are labelled "Old scoring" wherever they appear, and are never
    ranked or counted as better or worse. Running one again, with **Duplicate & edit**, uses
    today's rules.
  - A **data window** on every report: the first and last dates the backtest had prices for,
    which can start later than the requested date. Beside the verdict, with the run's other
    warnings, the results page says "Tested only from … to …: this period has no long bear
    market." when the window spans neither the 2000–02 nor the 2008–09 bear market in full (peak
    to trough, by month), and otherwise states the dates tested. Backtests saved before the window
    existed get it from their stored dates.
  - An optional **holdout**: the last N whole years before the end date, reported beside the
    in-sample years before them. The simulation still runs once, straight through. Each part gets
    its own metrics and verdict against the benchmark over its own dates, and the holdout is
    measured from the portfolio's value at the last in-sample close, not from a fresh deposit. A
    holdout that leaves under a year in-sample, by the requested dates or by the first date with
    prices, is refused. There is no parameter optimiser, by design
    ([PRD non-goals](docs/PRD.md#non-goals)).
- **Strategies:**

  | Strategy | What it does |
  |---|---|
  | Buy and hold / fixed allocation | Hold a fixed mix, optionally rebalanced on a schedule |
  | Momentum rotation | Hold the strongest few symbols by trailing return |
  | Trend following | Hold the core and any other symbol above its own moving average |
  | Short-term mean reversion | Buy recent losers within an uptrend. Behind a feature flag |

- **Risk dial (1–10, default 5, Moderate)**, kept separate from strategy choice. Levels 1–8 cap
  any one symbol's share, levels 1–9 scale exposure down to a volatility target, levels 1–2 also
  keep a cash floor, and level 10 is unconstrained. It never adds leverage, and it is not a loss
  limit. Backtests saved on the earlier 1–5 dial keep that dial's settings, so re-running one
  takes the same risk, and show as "old 1–5 scale".
- **Universes** can be a preset, a custom symbol list or a mix. The presets cover the S&P 500
  ETF, large/mid/small-cap ETFs, multiple asset classes, sectors and a deliberately labelled
  *survivorship-biased* list of today's mega caps.
- **Mixes** let you choose how much to hold in each of 1 to 50 symbols. In New backtest,
  choose Fixed allocation or Trend following, then Mix. Give each symbol a positive percentage.
  For example, 60% QQQ and 30% GLD leave 10% in cash earning the T-bill rate. The total cannot
  exceed 100%. Mix starts at risk level 10 with a two-year holdout when the period allows it.
  Fixed allocation rebalances a mix quarterly by default. On a preset or custom list it gives
  each symbol an equal share. Templates and Duplicate & edit keep their own settings. An older
  run with specific percentages opens as an unsaved mix of its non-zero holdings. An all-cash
  run opens with a blank row because a mix needs at least one holding.
  Below level 10 the form previews each holding and the cash left after the per-symbol cap
  and cash floor. At level 5, 60% QQQ and 30% GLD become 40% QQQ, 30% GLD and 30% cash.
  The volatility target can reduce holdings further as market conditions change. Switching to a
  strategy that chooses its own weights brings back the previous preset or custom list and
  keeps the mix rows for later.
  Anyone who can run backtests can mix symbols from presets without survivorship bias.
  Other symbols, including stocks found only in the mega-cap preset, require
  `backtest:custom_universe`. Each run keeps an ordered copy of its holdings. The API accepts
  `universe.mix.holdings` as a list of objects such as `{"symbol":"QQQ","fraction":0.6}`.
  A mix can include an optional `universe.mix.name`.
  Filter History by Mixes to find these runs. The usual ranking rules apply.
- **Core plus trend** checks the mix monthly by default. Tick the symbols to hold at their
  percentages regardless of trend. The result shows the core and Duplicate & edit restores it.
  The core belongs to the run (`params.core`), so you can reuse the mix with a different core.
  Each remaining share earns the T-bill rate in cash unless that symbol closes above its own
  moving average with a full history. No share moves to another symbol. The API rejects
  `concentrate: true` with a mix and requires every core symbol to belong to the mix.
- **Leveraged** appears on a mix or backtest that includes a known fund targeting two or
  three times a daily move in either direction. Plain −1× inverse funds are excluded.
  The [fund list](api/src/tirelessinvest/engine/universes.py) is checked against issuer
  descriptions and may miss a fund. The mix editor and Saved mixes use the list from
  `GET /catalog` (`leveraged_funds`). The editor shows the label beside the total as soon
  as you enter a matching symbol. For backtests, the API derives `leveraged` from saved
  symbols on each read, so additions also label past runs. The label leaves rankings and
  verdicts unchanged.
- **Saved mixes** are private. In New backtest, choose Save mix and give it a name of 1 to
  60 characters. Leading and trailing spaces are trimmed and names ignore case for uniqueness
  within your account. Pick it from Saved mixes to reuse its rows. After editing a row, choose
  Save changes to update the mix or Save as new to keep both. A run shows the saved name while
  the rows match. Unsaved edits show the weights instead. Renaming or deleting a mix leaves
  earlier results and their copies in Duplicate & edit intact.
  Saving requires the same permissions as running. If you lose access, the mix stays listed
  with the reason and you can still delete it after confirming. The API lists and creates
  mixes at `GET /mixes` and `POST /mixes`. Use `GET`, `PUT` or `DELETE` on `/mixes/{id}`
  to read, replace or delete one. The form passes the mix's `updated_at` as a query parameter
  on replacement so a stale tab can't silently overwrite a newer edit.
- **New backtest:** at `/lab`, the Lab's first tab. Above the form, "Start from a template or a
  past run" opens either the templates or History. The three quarterly starter mixes are
  60% SPY and 40% TLT, 60% QQQ and 40% gold (GLD), and 80% SPY and 20% gold. Each description
  explains that we chose the mix with hindsight and our price history begins in a period that
  suited it. The monthly core plus trend starter always holds 40% GLD and checks QQQ against
  its 200-day average for the other 60%. We chose it with hindsight to limit drops. All four
  mixes run at risk level 10, so no per-symbol cap cuts them. These and the other templates
  (Trend 200d on multi-asset, Momentum top 3 on US sectors, Buy and hold SPY) come from
  `GET /catalog`. Each covers the stored data through today with the last two years held out.
  Choosing one opens
  `/lab?template=<key>` with the form filled in and a banner naming it. Beside the form, "You're
  about to test" lists a pre-run check: whether years are held out, whether costs are on, a window
  with no long bear market, a survivorship-biased universe, and symbols whose first stored trading
  day is more than a week after the start date, in the warning the run itself would give. On a
  phone only the warnings show. A preset universe's first trading days come with the catalogue;
  a custom list's from `GET /catalog/first-dates?symbols=…` (it needs
  `backtest:custom_universe`, and reads only stored prices, never fetching any). A symbol's
  first day is unknown, and the check says nothing about it, under synthetic prices, when nothing
  is stored for it yet, or when its history was fetched only from after the start of 2016 (the
  backfill floor).
- **Saved runs:** every finished backtest is saved to the user's History (`/lab/history`) and
  opens on its own result page (`/backtests/:id`). **Duplicate & edit**, on the result page or in
  History's ⋯ menu, opens New backtest at `/lab?from=<id>` with that run's settings, including
  the old 1–5 dial if used. It restores the run's own holdings. A repeat run uses the mix name
  only if a saved mix still matches that name and those holdings. History's Better
  and Worse filters leave out survivorship-biased runs and runs with old scoring. A link can also
  preselect a strategy and a universe (`/lab?strategy=<key>&universe=<preset key, custom or mix>`); a
  value the catalogue doesn't know, or the user can't use, falls back to the default with a note.
  History's ticks survive a filter change, and its Delete takes only the ticked runs on screen.
- **Compare:** two to four saved runs side by side at `/compare?ids=<id>,<id>`. The address is
  the whole comparison, so it survives a reload and can be bookmarked; nothing is saved. The API
  (`GET /backtests/compare`) cuts every run and the benchmark to the dates all the runs share,
  rescales them to $10,000 and measures them again, so a run's figures and
  [Sharpe edge](GLOSSARY.md) there can differ from its own result page's. Runs that share fewer
  than two dates are listed with their own windows and no figures. Ranked runs come first by
  Sharpe edge, then runs with none; survivorship-biased runs come after them, and runs with old
  scoring last, both labelled. Every run is scored by today's rules here, though an old one's cash
  still earned nothing; the benchmark comes from a run with today's scoring when there is one.
  Growth and drawdown are overlaid with the benchmark dashed (table view available), the metrics
  sit side by side, and settings that differ are marked. Runs on different benchmarks can't be
  compared. Runs arrive from History's ticks (or the command palette's compare action while
  History is open) or ⋯ menu, or a result page's **Add to compare**, which, like
  Compare's **+ Add from History**, opens History with those runs ticked.
- **Overview:** the landing page at `/`, and the first tab both in the desktop header (Overview,
  Research, Lab, Compare, Portfolios, and Admin for the admin) and in the phone's bottom bar
  (Overview, Research, Lab, Compare, More). It is drawn from `GET /backtests/summary` (see
  Research) and the catalogue. A status strip at the top comes from `GET /status`, which any
  signed-in user, an invited one included, can read: when the last complete price sync ran (the
  stalest tracked symbol's last sync) and the earliest and latest stored price dates, with no
  prices. It reads
  "Nightly sync OK · HH:MM UTC", or "Nightly sync stale · last ran <date> <time> UTC" once the
  weekday 22:30 UTC sync is more than an hour overdue (never at a weekend), "Prices not synced
  yet" before the first sync, or "Sync status unavailable" when the request fails. Beside it sit
  the stored data window, "No long bear market in range" when that window spans neither long
  bear market, and, on a wide screen, the catalogue's universe and symbol counts; a phone shows
  the sync, the window and the notice as pills. Top runs draws growth of $10,000 for the two
  top-ranked runs against their benchmark over the dates they share, from Compare's
  `GET /backtests/compare`, so it matches Compare's chart (table view available); **Open in
  Compare** opens Compare on exactly those runs. With one ranked run it draws that run against its
  benchmark from the run's own saved series; with none it is hidden. On a wide screen it sits
  beside the leaderboard, which lists the top five [ranked](GLOSSARY.md) runs by Sharpe edge.
  With at least one ranked run, the leaderboard shows how many runs the winner was picked from
  and warns that the more ideas you try, the more likely luck explains the top result.
  A strategy-by-universe research map shows each combination's best Sharpe edge and run count, with
  custom lists in one column and mixes in another. An untried combination the user can run
  offers **+ Run**, which opens New backtest with that strategy and universe selected.
  The Mixes column offers **+ Run** for Fixed allocation and Trend following. One switch,
  off on every visit,
  adds survivorship-biased runs after the leaderboard's, unnumbered and labelled "Biased · not
  ranked", then runs with old scoring, labelled "Old scoring", and shows the biased universes'
  edges on the map; none is ever coloured as a win or a loss. A map cell says how many of its runs
  have old scoring, and its edge is the best of the rest. Below them sit the risk dial's
  volatility target by level with the default level marked (table view available), the newest runs
  with their verdicts, and the road to paper trading for the top-ranked run: beat SPY
  risk-adjusted, a holdout that agrees, the 2000–02 and 2008–09 history gate, then Phase 2. A user
  with no runs sees a "Run your first backtest" panel beside the risk dial instead. On a phone it
  shows Top runs first, then the leaderboard, the map one universe at a time and a compact road.
- **Research:** at `/research`, the tab after Overview in the desktop header and the phone's
  bottom bar. Its Strategies, Universes and Risk dial tabs come from the live catalogue
  (`GET /catalog`), which gives the dial's default level and each strategy's `supports_mix` flag.
  The open tab is kept in the address (`?tab=universes`, `?tab=risk`). Each strategy card lists
  the defaults for its editable parameters and the user's record with it, including their runs,
  the best Sharpe edge, how many ranked runs beat SPY and how many runs have old scoring. If the strategy
  has a ranked mix, the card links to its highest-ranked one. A strategy the user
  can't run, because a flag keeps it from them or they lack `backtest:run`, says "Not enabled for
  you"; the others link to New backtest with that strategy selected. The record comes from
  `GET /backtests/summary`, which reads all of the caller's own runs and [ranks](GLOSSARY.md) them
  by each run's own whole-period Sharpe edge (a holdout run's included), not Compare's shared
  dates. It also returns the survivorship-biased runs and those with old scoring beside the
  ranking, Overview's strategy-by-universe grid, the five newest runs with
  their verdicts, the two top-ranked runs, and the top-ranked run's Sharpe edge and holdout. Each
  universe card lists its symbols and, under them, those that start trading late, with their first
  trading days from the catalogue ("Starts later: XLRE (…), XLC (…)"): a first day more than a week
  after the universe's earliest, by New backtest's pre-run check rule, so a run from that earliest
  day would warn about each. A symbol whose first day is unknown is left out, so under synthetic
  prices no card shows the line.
- **Paper portfolios:** a placeholder at `/portfolios`, since paper portfolios are Phase 2
  ([PRD §7](docs/PRD.md#7-phase-2-autonomous-paper-portfolios-draft)) and nothing about them is
  built. It is a greyed Portfolios tab with a "Phase 2" pill after Compare in the desktop header,
  and on a phone the Paper portfolios entry on the More page. The page explains what a paper
  portfolio is meant to be and shows the gate a strategy must pass, for the user's top-ranked run:
  the same road to paper trading as Overview's, from `GET /backtests/summary`. A disabled "Create
  portfolio · not yet available" button sits beside the introduction, a sketch of the portfolio
  card to come beside the gate, and below them the note that trading anyone else's real money is
  permanently out of scope.
- **How it works:** at `/how-it-works`, linked from the footer and, on a phone, from "How the
  simulation works" on the More page; it has no tab. A static page setting out the simulation's
  rules in plain words. It explains how to build and save a mix and what the
  [Leveraged](GLOSSARY.md) label means. It covers how the engine fills orders at the next
  day's open, costs and the smallest trade, the T-bill rate cash earns, the benchmark,
  the risk-adjusted verdict, old scoring, the data window and its warnings, the risk dial
  (linking to Research's Risk dial tab) and the holdout. It follows
  [PRD §6.4](docs/PRD.md#64-running-a-backtest) and [§6.7](docs/PRD.md#67-the-risk-dial-built),
  and being static it is kept in step with the engine by hand.
- **Accounts and roles:** Supabase Auth, invite-only. The owner invites people from Supabase,
  and each sets a password on first arrival. One admin, set from the command line. New users
  get the default permissions.
- **Account:** at `/account`, reached from the desktop account menu or, on a phone, the More
  page. Its Profile shows the user's email, when the account was created, their permissions, how
  many backtests they have saved, and how their password was set (on accepting the invitation, or
  when the account was created). `GET /me` returns the creation date and the saved-backtest count
  with the rest, and the page refetches it on every visit. Its Appearance panel picks the theme
  (below) from cards that preview each look.
- **Account deletion:** users delete their own account from the Account page by typing their
  email address. This immediately and permanently deletes their backtests, saved mixes,
  permissions and flag overrides. Admin audit entries about them stay with their identity
  replaced by "deleted user". The admin's own account can't be deleted this way.
- **Theme:** System (follows the device), Light or Dark, chosen from the header's theme button,
  Appearance in the account menu or, on a phone, the More page, the Account page's Appearance
  panel, or the sign-in and set-password pages, and remembered in that browser, so every one of
  them shows the same choice. The fonts ship with the app, so no page asks a third
  party for them.
- **Command palette:** opened from the desktop header's "Run, open or compare…" box (left of the
  theme button, with its ⌘K or Ctrl K hint), with ⌘K or Ctrl+K from anywhere, or, on a phone,
  from the search button in the top bar. It jumps to any page the user can see (Overview,
  Research, Lab, History, Compare, Portfolios, How it works, Account, and Admin for the admin),
  opens a saved run by name, starts a new backtest, and, while History is open with two to four
  runs ticked, compares them; it searches nothing else. An unnamed run goes by its strategy's
  label. For a mix, the details show its name or its weights, such as `QQQ 60 / GLD 40`.
  For an unnamed mix with more than three holdings, it shows the first three and a count of the rest.
  Before anything is typed it lists the newest six runs. Typing searches the newest 50
  runs that match (`GET /backtests?q=`) and lists at most eight. Exact matches come first, then
  those that start with the text, then those that contain it. The arrow keys, Enter and Escape
  work it from the keyboard.
- **Admin dashboard:** at `/admin`, labelled "Owner only", for the admin alone: the last tab in
  the desktop header, and on a phone an entry on the More page. Its tabs are Users & permissions,
  Feature flags and Audit log, and the open tab is kept in the address (`?tab=flags`,
  `?tab=audit`). Users & permissions opens on tiles counting users, those active this week
  (signed in within the last seven calendar days, today included), backtests saved and
  [suspended users](GLOSSARY.md), worked out in the browser from `GET /admin/users`. Below them, a
  table lists each user's join date, last sign-in ("today", "yesterday", "N days ago", then the
  date, or "never"), backtest count, an "admin" or "suspended" label, and a checkbox per
  permission (the admin's row reads "all"). Feature flags shows a card per flag with its global
  switch ("On for everyone" or "Off globally"), Delete, and its per-user overrides, each of which
  can be flipped or removed, with a picker to add one; a form below creates a flag. The audit log
  records every admin change, with its target and details as plain text and users named by email.

## Architecture

```
Cloudflare Pages (React)  ──JWT──▶  Railway: api (FastAPI)  ──▶  Supabase Postgres
        │                                   ▲                          ▲
        └──── Supabase Auth (sign-in) ──────┘                          │
                                     Railway: price-sync (cron) ──▶ Alpaca market data,
                                                                    US Treasury yields
```

- The browser uses Supabase **only to sign in**. All data goes through the API, which checks
  the token, permissions and flags on every request.
- Every table has row-level security on with **no policies**, and grants are revoked from
  Supabase's `anon`/`authenticated` roles. The auto-generated Supabase REST API therefore
  exposes nothing. A test checks this.
- Admin lives in `app_metadata.role`, which only the service role can write. It is never in
  `user_metadata`, which users can edit themselves. There is a test for this too.
- `price-sync` re-downloads each tracked symbol's **full** adjusted history every weekday.
  Adjusted prices change backwards after every dividend or split, so appending only new
  days would corrupt the series. It then updates the Treasury's daily 3-month yields. If only
  that part fails, the prices are kept, backtests go on with the last yield known, and the run
  counts as failed. Each run reports to a Healthchecks.io heartbeat check, which emails the owner
  when a run fails or doesn't report on time.
- The API also backfills unseen symbols, and yields for a period it has none for, on demand when a
  backtest or a comparison asks for them. With no yield to be had it refuses rather than assume
  cash earned 0%.
- Every merge to `main` is a release with its own `vX.Y.Z` version. Railway applies pending
  database migrations before the new API takes traffic, and the web app deploys only once the
  API reports the merge commit or a later one that contains it. The web app's footer shows the
  version and commit it runs.

## Local development

Prerequisites: [uv](https://docs.astral.sh/uv/), Node 22 + pnpm 10 (the major CI pins; see
[local-runs.md](docs/agents/local-runs.md#toolchain) when your `pnpm` is another), and Docker (for
the local Supabase stack). uv runs the API on the Python that `api/.python-version` pins, the one
the production image runs, and installs it if it is missing. The
[Supabase CLI](https://supabase.com/docs/guides/cli) is pinned in the root `package.json`, so
install it there and run it through pnpm rather than installing it yourself. A new CLI version
arrives as a Dependabot pull request.

```bash
pnpm install                    # at the repository root: the pinned Supabase CLI
pnpm exec supabase start        # local Postgres + Auth; applies supabase/migrations
```

API:

```bash
cd api
cp .env.example .env    # fill in Alpaca keys, or set PRICE_SOURCE=synthetic
uv sync
uv run uvicorn tirelessinvest.main:app --reload
```

If `pnpm exec supabase start` reports a legacy JWT secret, set `SUPABASE_JWT_SECRET` to it in
`api/.env`. Otherwise the API verifies tokens using the project's published signing keys. The
`JWT_SECRET` the pinned CLI prints is not that case: see
[docs/agents/local-runs.md](docs/agents/local-runs.md#running-against-the-local-stack).

Web:

```bash
cd web
cp .env.example .env    # VITE_SUPABASE_ANON_KEY from `pnpm exec supabase status`
pnpm install
pnpm dev                # http://localhost:5673
```

Sign-up is off locally, as in production. Create your account by inviting yourself: in Studio
(http://127.0.0.1:54343), **Authentication → Users → Add user → Send invitation**. The email
lands in the local inbox at http://127.0.0.1:54344; follow its link, and the app asks you to set
a password.

Every local port (the web app, the API, the Supabase stack, the test database) is listed in
[docs/agents/local-runs.md](docs/agents/local-runs.md#ports).

Make yourself admin (after accepting your invitation):

```bash
cd api && uv run python -m tirelessinvest.cli make-admin you@example.com
```

Then sign out and back in so your token carries the role. The command refuses if another
admin already exists.

### Tests

```bash
cd api
uv run pytest                                   # every test that needs no database
TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54342/postgres uv run pytest
```

The second form also runs the API/database integration and migration-runner tests. It creates
and drops a scratch database on whatever server you point it at. The web app's tests (its logic
modules, and a stylesheet check that every scroll container is positioned) run with
`cd web && pnpm test` (Vitest). CI runs both suites, the web tests, the frontend build, a
check of the pull request's `changelog.d/` fragment, and the agent-config, docs and API Python
checks listed in [AGENTS.md](AGENTS.md).

## Deploying

### 1. Supabase

1. Create a project.
2. Push the schema:

   ```bash
   pnpm exec supabase link --project-ref <ref>
   ```

   ```bash
   pnpm exec supabase db push --remote
   ```

   This first push is the only manual one: after it, each release applies new migrations.

3. Under **Authentication → URL Configuration**, set the Site URL to your frontend domain.
4. Under **Connect**, copy the **Session pooler** connection string. Railway reaches it over
   IPv4; the direct connection string is IPv6-only.
5. Free projects pause after about a week of inactivity, which stops the cron job. Use Pro
   once anything needs to run unattended.
6. Under **Authentication → Emails → SMTP Settings**, configure your own email provider.
   Supabase's built-in email only delivers to members of your Supabase organization, so without
   this invitations reach nobody else.
7. Under **Authentication → Sign In / Providers**, turn off **Allow new users to sign up**.
   Invite people from **Authentication → Users → Add user → Send invitation**. The invitation
   links to the Site URL, where the app asks them to set a password.

Full step-by-step setup, DNS and operations details are in
[docs/INFRASTRUCTURE.md](docs/INFRASTRUCTURE.md#10-setup-runbook-first-deployment).

### 2. Railway (two services from this repo)

Both services build `api/Dockerfile` from the repository root, and run
`python -m tirelessinvest.jobs.migrate` as their pre-deploy command. Their settings live in
Railway's dashboard, recorded in
[docs/INFRASTRUCTURE.md §8.5](docs/INFRASTRUCTURE.md#85-railway-service-settings).

| Service | Start command | Notes |
|---|---|---|
| `api` | the image's default | Generate a public domain, e.g. `api.yourdomain.com` |
| `price-sync` | `python -m tirelessinvest.jobs.sync_prices` | Cron, weekdays 22:30 UTC, exits when done |

Shared variables for both services: `DATABASE_URL` (session pooler), `SUPABASE_URL`,
`ALPACA_KEY_ID`, `ALPACA_SECRET_KEY`. Only the API needs `CORS_ORIGINS`, set to your
frontend origin. Only `price-sync` takes `SYNC_HEARTBEAT_URL`, the ping URL of a Healthchecks.io
check on the same schedule, as a sealed variable. Leave it unset for no heartbeat
([docs/INFRASTRUCTURE.md §9](docs/INFRASTRUCTURE.md#9-scheduled-jobs)).

### 3. Cloudflare Pages and the release workflow

The release workflow (`.github/workflows/release.yml`) stamps each merge to `main` into
`CHANGELOG.md` and tags it, waits for the API to run it, then builds the web app and uploads it to
Cloudflare Pages with Wrangler. The Pages project runs no builds of its own. The workflow reads
`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (the publishable key, which is safe in a browser),
`VITE_API_URL` and the release GitHub App's `RELEASE_APP_CLIENT_ID` and `RELEASE_APP_PRIVATE_KEY`
(which push the stamp commit past the `main` ruleset) from the GitHub `production` environment,
and its Cloudflare token from 1Password; see
[docs/INFRASTRUCTURE.md §5.3](docs/INFRASTRUCTURE.md#53-release-workflow-github-production-environment).

`public/_redirects` handles client-side routes.

## Known limitations (read these before believing a result)

- **Alpaca's free history starts around 2016.** No 2008, no dot-com crash. A strategy that
  looks great from 2016 onward has only been tested in one mostly-bullish decade. Every result
  states its data window and says when it has no long bear market.
- **Survivorship bias.** Any list of stocks picked today is biased toward winners. Prefer ETF
  universes.
- **Overfitting.** If you tune parameters until the past looks good, you are fitting noise, and
  nothing detects it. Pick parameters, then hold out the last years of the backtest: a strategy
  that only does well in-sample was probably fitted to that period.
- **Daily bars only.** Intraday and day trading need minute data. That's Phase 3.
- **Backtests run synchronously.** The worst case (50 symbols, 30 years, daily rebalancing)
  takes roughly 10–15 seconds. Monthly strategies take under a second. Move to a job queue
  if that becomes a problem.
- **Market-data licensing.** Alpaca's market data is licensed for personal, non-commercial
  use, and showing prices to other people can count as redistribution. The API returns only
  derived results, never raw prices. The terms that apply before anyone else gets access are
  in [PRD §10](docs/PRD.md#10-compliance-and-legal-constraints).

## Roadmap

1. ~~Backtesting, risk dial, auth, admin, flags~~ (this release)
2. Paper portfolios: deposit simulated cash and let a scheduled job trade it on each trading
   day's closing prices, using a market-calendar check rather than trusting cron.
3. Intraday data and strategies.
4. Real money for the owner's own Alpaca account only, behind the `live_trading` flag.
   Running other people's money is regulated (investment-adviser rules), so it is out of scope.
