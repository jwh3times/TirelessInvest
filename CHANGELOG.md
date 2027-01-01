# Changelog

All notable changes to TirelessInvest are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). The product has
one version, the `vX.Y.Z` tag the release workflow puts on every merge to `main`; `VERSION` holds
the current release line as `X.Y.0`. Each section below names the version its merge minted.
A major version means a breaking change for users (see `GLOSSARY.md`); until `1.0.0`, breaking
changes raise the minor version.

Branches never edit this file. Each writes its entries to `changelog.d/`, and after the merge the
release workflow stamps them into the section for the version that merge mints; a merge with
none, Dependabot's included, gets a section from its PR title
([ADR 0003](docs/adr/0003-stamp-changelog-on-tag.md)). Up to 0.7.13, a Dependabot merge minted a
version with no section of its own (0.7.4, 0.7.5 and 0.7.10): its changes are in the next section.

## [Unreleased]

No unreleased changes.

## [0.16.7] - 2027-01-01

### Changed

- build(deps): Bump the `python-minor-and-patch` group across 1 directory with 3 updates (#319)

## [0.16.6] - 2027-01-01

### Changed

- build(deps): Bump the `npm-minor-and-patch` group in `/web` with 3 updates (#317)

## [0.16.5] - 2026-12-29

### Changed

- build(deps): Bump `@fontsource/jetbrains-mono` from `5.3.1` to `6.0.0` in `/web` (#307)

## [0.16.4] - 2026-12-29

### Changed

- build(deps): Bump `fastapi` from `0.168.4` to `0.168.5` in `/api` in the python-minor-and-patch group (#306)

## [0.16.3] - 2026-12-29

### Changed

- build(deps): Bump `@fontsource/ibm-plex-sans` from `5.3.1` to `6.0.0` in `/web` (#305)

## [0.16.2] - 2026-12-29

### Changed

- build(deps): Bump `@tanstack/react-query` from `5.108.9` to `5.108.10` in `/web` in the npm-minor-and-patch group (#304)

## [0.16.1] - 2026-12-29

### Changed

- The product requirements now explain how Trend following uses a mix, which symbols
  stay invested and when the rest of the mix earns the T-bill rate in cash.

## [0.16.0] - 2026-12-29

### Added

- Trend following now accepts a mix. Choose a core to hold through market swings. Each
  other symbol keeps its share only when it closes above its own moving average. Otherwise
  that share earns the T-bill rate in cash.
- Results show the core for each backtest. Duplicate & edit restores it so you can test
  a different core with the same saved mix.
- A new template holds 40% in gold (GLD) and checks QQQ against its 200-day moving
  average each month for the other 60%.

## [0.15.0] - 2026-12-29

### Added

- New backtest offers two quarterly starter mixes with gold (GLD), one with 60% QQQ and
  one with 80% SPY. The descriptions explain how hindsight influenced the choices.
- Overview shows how many ranked runs the top pick came from and explains why trying
  more ideas makes a lucky winner more likely.

### Changed

- The 60% SPY and 40% TLT template now opens as an editable mix with the same settings
  and backtest results.

## [0.14.2] - 2026-12-29

### Changed

- Take the latest shared skills and scripts from `jwh3times/skills` (#301)

## [0.14.1] - 2026-12-29

### Changed

- The product requirements now explain when mixes and backtests show **Leveraged**, why
  earlier runs can gain the label, and how the fund list can miss a leveraged fund.

## [0.14.0] - 2026-12-29

### Added

- **Leveraged** appears as you build a mix and in Saved mixes when a symbol matches the
  app's list of leveraged funds. History, Overview, Research, Compare and results show the
  same warning for backtests, including those on custom symbol lists. Earlier runs pick up
  the label as the list grows. Rankings and verdicts stay the same.

## [0.13.0] - 2026-12-29

### Added

- New backtest previews how the risk dial changes each holding in a mix and how much stays
  in cash. The preview applies the per-symbol cap and cash floor. Market conditions can
  reduce holdings further when the dial targets volatility.

### Changed

- Choose Mix to set percentages in Fixed allocation. Presets and custom lists give each
  symbol an equal share. Weighted templates and older runs opened with Duplicate & edit
  become unsaved mixes with their original settings. If a run held only cash, the form
  asks you to choose a holding before running again.

## [0.12.7] - 2026-12-29

### Changed

- Take the latest shared skills and scripts from `jwh3times/skills` (#300)

## [0.12.6] - 2026-12-28

### Changed

- Take the latest shared skills and scripts from `jwh3times/skills` (#299)

## [0.12.5] - 2026-12-28

### Changed

- build(deps): Bump `supabase` from `3.7.0` to `3.8.0` (#298)

## [0.12.4] - 2026-12-28

### Changed

- build(deps): Bump `httpx2` from `2.18.1` to `2.18.2` in `/api` in the python-minor-and-patch group (#296)

## [0.12.3] - 2026-12-28

### Changed

- build(deps): Bump the `npm-minor-and-patch` group in `/web` with 2 updates (#297)

## [0.12.2] - 2026-12-27

### Changed

- Take the latest shared skills and scripts from `jwh3times/skills` (#290)

## [0.12.1] - 2026-12-27

### Changed

- The product requirements now explain who can use and delete saved mixes, when a backtest
  shows the mix name, and why editing or deleting a mix leaves past results unchanged.

## [0.12.0] - 2026-12-27

### Added

- Save a private mix in New backtest and pick it again on desktop or phone. Update it,
  save a copy, rename it or confirm deletion. If your permissions change, you can still
  see why a mix is unavailable and delete it.
- Runs on a saved mix show its name. Unsaved edits show the weights instead. Past results
  keep the original name and holdings even if you change or delete the mix. Duplicate & edit
  starts from the holdings the backtest used.

## [0.11.1] - 2026-12-27

### Changed

- The product requirements now explain which symbols a mix can include, how Fixed allocation
  uses the percentages and why choosing past winners can make a holdout less informative.

## [0.11.0] - 2026-12-27

### Added

- In New backtest, choose **Mix** with Fixed allocation to set percentages for up to 50 symbols.
  The form shows the total and how much stays in cash earning the T-bill rate. A mix starts at
  risk level 10 with quarterly rebalancing and a two-year holdout when the period allows it.
- Anyone who can run backtests can mix symbols from presets without survivorship bias. Other
  symbols need custom symbol permission. The form flags them before the run.
- Each backtest keeps a copy of its mix. Filter History by Mixes, find them in one column on
  Overview, or open a strategy's best ranked mix from Research. Compare marks different holdings
  even when two mixes have the same short label.

## [0.10.1] - 2026-12-27

### Changed

- Take the latest shared skills and scripts from `jwh3times/skills` (#276)

## [0.10.0] - 2026-12-26

### Added

- A backtest's metrics show the **interest on cash** it earned, below its fees and slippage.
- How it works explains the T-bill rate cash earns, what Sharpe is measured against, and what old
  scoring means.

### Changed

- **Every new backtest is scored by new rules, so its figures aren't comparable with older ones.**
  - Uninvested cash earns the US Treasury's 3-month yield, at the last one published by the
    trading day before, for the strategy and the benchmark alike.
  - Sharpe, Sortino and alpha measure the return above T-bills, in the verdict, the holdout and
    Compare. A portfolio that does exactly as T-bills do has no Sharpe ratio, so no comparison is
    possible.
- **Backtests saved before this version have old scoring.** They keep their figures and their own
  verdict, are labelled "Old scoring" wherever they are listed, and are never ranked or counted as
  better or worse. Overview's leaderboard, Research's records and History's Better and Worse filters
  therefore start empty until a backtest is run again. Duplicate & edit runs one again by the new
  rules, so its figures will differ, and says so.
- Compare scores every run by the new rules over the shared dates, lists runs with old scoring last,
  and takes the benchmark from a run with today's scoring when there is one.
- The nightly price sync also stores the Treasury's yields, back to 1990 the first time. If only that
  part fails, the prices are kept, backtests go on with the last yield known, and the run reports a
  failure. A backtest or comparison with no yield to be had is refused, never scored against 0%.
- On a phone, Compare's run names wrap, so long ones fit with their labels.

### Fixed

- A portfolio of T-bills no longer shows as better risk-adjusted than SPY. Sharpe was measured
  against a rate of zero, so anything that barely moved scored very high however little it earned.
- On a phone, History says when a run's risk level is on the old 1–5 scale.

## [0.9.45] - 2026-12-25

### Changed

- build(deps): Bump `fastapi` from `0.168.3` to `0.168.4` in `/api` in the python-minor-and-patch group (#273)

## [0.9.44] - 2026-12-25

### Changed

- build(deps): Bump the `npm-minor-and-patch` group across 1 directory with 2 updates (#272)

## [0.9.43] - 2026-12-23

### Changed

- Take the latest shared skills and scripts from `jwh3times/skills` (#270)

## [0.9.42] - 2026-12-23

### Changed

- Take the latest shared skills and scripts from `jwh3times/skills` (#269)

## [0.9.41] - 2026-12-22

### Changed

- build(deps): Bump `@tanstack/react-query` from `5.108.8` to `5.108.9` in `/web` in the npm-minor-and-patch group (#268)

## [0.9.40] - 2026-12-21

### Changed

- Take the latest shared skills and scripts from `jwh3times/skills` (#266)

## [0.9.39] - 2026-12-21

### Changed

- `docs/agents/merging.md` records a release App private key that GitHub no longer accepts as a
  known red: the `Release` run's `tag` job fails at **Create release App token** with
  `A JSON web token could not be decoded`. The owner sets a new private key as the `production`
  environment secret `RELEASE_APP_PRIVATE_KEY`, then only the newest merge's `Release` run is
  re-run, and its stamp releases every untagged merge. `docs/INFRASTRUCTURE.md` §11 points to it.

## [0.9.38] - 2026-12-21

### Changed

- build(deps): Bump `supabase` from `3.6.0` to `3.7.0` (#265)

## [0.9.37] - 2026-12-21

### Changed

- build(deps): Bump the `python-minor-and-patch` group in `/api` with 2 updates (#264)

## [0.9.36] - 2026-12-21

### Changed

- build(deps): Bump the `npm-minor-and-patch` group in `/web` with 5 updates (#263)

## [0.9.35] - 2026-12-21

### Changed

- Take the latest shared skills and scripts from `jwh3times/skills` (#262)

## [0.9.34] - 2026-12-20

### Changed

- build(deps): Bump `@types/react` from `19.3.3` to `19.3.4` in `/web` in the npm-minor-and-patch group (#261)

## [0.9.33] - 2026-12-18

### Changed

- build(deps): Bump `fastapi` from `0.168.0` to `0.168.1` in `/api` in the python-minor-and-patch group (#260)

## [0.9.32] - 2026-12-18

### Changed

- build(deps): Bump `vite` from `8.4.2` to `8.4.3` in `/web` in the npm-minor-and-patch group (#259)

## [0.9.31] - 2026-12-15

### Changed

- Take the latest shared skills and scripts from `jwh3times/skills` (#258)

## [0.9.30] - 2026-12-15

### Changed

- build(deps): Bump `fastapi` from `0.167.0` to `0.168.0` in `/api` in the python-minor-and-patch group (#257)

## [0.9.29] - 2026-12-15

### Changed

- Take the latest shared skills and scripts from `jwh3times/skills` (#256)

## [0.9.28] - 2026-12-14

### Changed

- build(deps): Bump `supabase` from `3.5.0` to `3.6.0` (#255)

## [0.9.27] - 2026-12-14

### Changed

- build(deps): Bump the `python-minor-and-patch` group in `/api` with 2 updates (#254)

## [0.9.26] - 2026-12-13

### Changed

- Take the latest shared skills and scripts from `jwh3times/skills` (#253)

## [0.9.25] - 2026-12-13

### Changed

- Take the latest shared skills and scripts from `jwh3times/skills` (#252)

## [0.9.24] - 2026-12-11

### Changed

- Take the latest shared skills and scripts from `jwh3times/skills` (#251)

## [0.9.23] - 2026-12-11

### Changed

- build(deps): Bump the `npm-minor-and-patch` group in `/web` with 2 updates (#250)

## [0.9.22] - 2026-12-11

### Changed

- build(deps): Bump `httpx2` from `2.18.0` to `2.18.1` in `/api` in the python-minor-and-patch group (#249)

## [0.9.21] - 2026-12-11

### Changed

- Take the latest shared skills and scripts from `jwh3times/skills` (#245)

## [0.9.20] - 2026-12-10

### Changed

- build(deps): Bump the `npm-minor-and-patch` group across 1 directory with 3 updates (#248)

## [0.9.19] - 2026-12-10

### Changed

- build(deps): Bump `fastapi` from `0.165.1` to `0.165.2` in `/api` in the python-minor-and-patch group (#247)

## [0.9.18] - 2026-12-08

### Changed

- `docs/INFRASTRUCTURE.md` §10 step 5 now says the 1Password service account `TirelessInvest` is
  CI's alone: agents on a development machine, in any harness, use the owner's shared
  read-only `ai_read` account, set as the Windows user-level `OP_SERVICE_ACCOUNT_TOKEN`, so
  no repository file holds a token, and a script that must write a secret runs `op` as the owner.

## [0.9.17] - 2026-12-08

### Changed

- `docs/INFRASTRUCTURE.md` §8.2 and `docs/agents/merging.md` now say Railway can deploy the release
  stamp commit on one service or both, as it did on both on v0.9.15, for a cause #97 closed without
  finding; `merging.md` points to §8.2 for the cases rather than repeating them.
- `docs/agents/test-proof.md` names the manual run at 390px and 1024px in both themes, kept by
  #205, beside the build as the check for pages and components.

## [0.9.16] - 2026-12-08

### Changed

- Take the latest shared skills and scripts from `jwh3times/skills` (#240)

## [0.9.15] - 2026-12-08

### Fixed

- No page can be widened by a hidden screen-reader label inside a box that scrolls sideways, the
  bug that made History scroll sideways on desktop in 0.8.25. That fix covered History's table
  only; every scrolling box in the web app's stylesheet now keeps such labels inside it: tables,
  chip and pill rows, the phone status strip, the command palette's results and the admin tables.
  No page overflowed before this change, in a check of every page at 390px and 1024px in both
  themes; it stops the next one. A test now fails when a scrolling box is added without it.

## [0.9.14] - 2026-12-08

### Changed

- The release workflow reads the Cloudflare Pages deploy token from the `TirelessInvest` 1Password
  vault, where the other production values are, instead of a separate `TirelessInvest CI` vault.
  Its `OP_SERVICE_ACCOUNT_TOKEN` now belongs to the repository's own read-only service account,
  `TirelessInvest`, so a leaked CI token now exposes every production value, not only the
  Cloudflare token.
  `docs/INFRASTRUCTURE.md` §5.3 and step 5 say the same.

## [0.9.13] - 2026-12-08

### Changed

- `docs/agents/merging.md` now says that a `BLOCKED` merge state right after a branch update can
  be stale, with every check green, so `/land` reads the PR once more before treating it as
  blocked, as on #233 and #234.

## [0.9.12] - 2026-12-08

### Changed

- build(deps): Bump `httpx2` from `2.17.2` to `2.18.0` in `/api` in the python-minor-and-patch group (#234)

## [0.9.11] - 2026-12-08

### Changed

- Take the latest shared skills and scripts from `jwh3times/skills` (#233)

## [0.9.10] - 2026-12-08

### Changed

- The DNS table in `docs/INFRASTRUCTURE.md` §4 now describes the live zone rather than a proposed
  layout, and lists Resend's `rsend` CNAME beside its `send` CNAME and DKIM record (#231).

## [0.9.9] - 2026-12-07

### Changed

- ADR 0001's consequences now point to ADR 0002, so someone reading ADR 0001 alone sees that a
  data migration may rewrite rows when the previous release can still read them (#56).

## [0.9.8] - 2026-12-07

### Changed

- Take the latest shared skills and scripts from `jwh3times/skills` (#226)

## [0.9.7] - 2026-12-07

### Changed

- build(deps): Bump the `python-minor-and-patch` group in `/api` with 3 updates (#229)

## [0.9.6] - 2026-12-07

### Changed

- build(deps): Bump `supabase` from `3.4.0` to `3.5.0` (#228)

## [0.9.5] - 2026-12-07

### Changed

- build(deps): Bump the `npm-minor-and-patch` group in `/web` with 2 updates (#227)

## [0.9.4] - 2026-12-07

### Changed

- The custom SMTP step in the deployment runbook and the README's deploy steps gives the
  Supabase dashboard's current path, **Authentication → Emails → SMTP Settings**. The runbook
  now records how production sends auth email: through Resend, from a sending domain verified in
  Cloudflare DNS (its records join the DNS table), with the settings and the sending-only key in
  1Password, and Supabase's 30-an-hour limit once custom SMTP is on (#57).

## [0.9.3] - 2026-12-06

### Added

- `.out-of-scope/` records feature requests the owner rejected, with the reasons, so `/triage`
  surfaces a past decision before recommending. Its first record keeps phone History as the app
  has it where it differs from its design board (#165): the full-width search box, the Universe
  filter, the catalogue's full labels on cards, and Delete in each card's ⋯ menu, since the result
  page has no Delete.

## [0.9.2] - 2026-12-06

### Changed

- A local web build or typecheck no longer leaves the working tree dirty. The repository stops
  tracking `web/tsconfig.tsbuildinfo`, the incremental state `tsc -b` writes on every run, and
  ignores `*.tsbuildinfo`. The local-runs guide drops its tip to restore the file before staging.

## [0.9.1] - 2026-12-06

### Changed

- The docs now describe the `main` ruleset's Copilot code review rule. It asks Copilot to review
  each push to a pull request that is not a draft, but no Copilot review has appeared on this
  repository, so in practice it neither delays nor blocks a merge.
- `/land` now recognises an unresolved review thread as a cause of a merge `BLOCKED` with every
  check green. A CodeQL alert's comment on a line opens one, as on #109, and so would a Copilot
  review. `/land` stops and reports each thread, and resolves none.

## [0.9.0] - 2026-12-06

### Added

- Research's universe cards now name the symbols that start trading late, with their first trading
  days ("Starts later: XLRE (…), XLC (…)"). A symbol is late when its first day is more than a week
  after the universe's earliest, the same rule as the run's late-start warning, so a run from that
  day would warn about each. Symbols whose first day is unknown, as under synthetic prices, are
  left out.

### Changed

- The US sectors universe's description no longer says by hand which funds start later; its card
  shows that from the data.

## [0.8.38] - 2026-12-05

### Changed

- `/land` now recognises a Cloudflare Pages API outage in the release's web deploy as a known red.
  The outage shows as `no healthy upstream`, a `503` or a malformed API response after the build
  passed, with no `401` or `403`. `/land` re-runs the failed job once, about ten minutes later,
  instead of stopping.
- The merging guide no longer reads every automatic stamp-commit deploy on Railway as lost watch
  paths. One that succeeds with the watch paths intact, as on `v0.8.3` and `v0.8.4`, is harmless.
  The guide says how to check, and keeps the `v0.7.14` recovery for lost paths or a failed deploy.
  `docs/INFRASTRUCTURE.md` and ADR 0003 now say Railway normally skips the stamp commit, rather
  than always.

## [0.8.37] - 2026-12-05

### Changed

- The agent notes no longer name the pinned Supabase CLI version, which had fallen out of date. The
  root `package.json` records it, and Dependabot moves it on each CLI release. The local-stack
  advice to leave `SUPABASE_JWT_SECRET` unset now says it was first seen with CLI 3.1.0, rather
  than calling 3.1.0 the pinned version.

## [0.8.36] - 2026-12-05

### Changed

- The comment on the API's `running_commit()` now covers deploys started by hand. That function
  returns the commit `/health` reports. A push-triggered deploy builds the merge before its tag
  exists. A deploy started by hand can build a release's stamp commit, which carries no tag; its
  version is the tag on its first parent. The API's behavior is unchanged.

## [0.8.35] - 2026-12-05

### Changed

- Opening a pull request that changes `api/` now runs `uv run pytest -q` locally among the fast
  checks. Without `TEST_DATABASE_URL`, the API/database integration and migration-runner tests
  skip, and every other API test runs: the engine, Alpaca client, heartbeat and price-sync tests.
  CI's `api` job still runs the whole suite against its Postgres service. The README, `AGENTS.md`
  and the API test fixtures' docstring now describe that split the same way. Before, they said
  only the engine tests run without a database, or that pytest as a whole needs Postgres.

## [0.8.34] - 2026-12-05

### Changed

- The CI section of `docs/INFRASTRUCTURE.md` no longer gives a test count or a list of test
  areas for the `api` job, both of which had gone stale. It says the job runs every test in
  `api/tests/`, and that the API/database integration and migration-runner tests are the ones that
  need its Postgres service.

## [0.8.33] - 2026-12-05

### Changed

- The workspace settings and the migrations workflow in `docs/INFRASTRUCTURE.md` now agree with
  the guard on `supabase db reset`. The command wipes the local database, so the guard asks before
  it runs. Its one use is testing a new migration locally, on the owner's word. It stays on the
  list of commands an agent never runs on its own, such as during end-of-session cleanup.

## [0.8.32] - 2026-12-05

### Changed

- The agent docs now match the tests for the guard's Supabase rules. The local fast checks run
  the script tests when `docs/agents/guard.md` changes, not only when `scripts/` does, since
  those tests check that file's rules. `docs/agents/guard.md` names every way of launching the
  Supabase CLI that its rules catch, `pnpm dlx` included. It no longer says the
  `npx -y pnpm@10 exec` form is only for when the bare `pnpm` isn't pnpm 10, since
  `docs/agents/local-runs.md` now always recommends it. When the guard refuses
  `supabase stop --no-backup`, it now suggests that form too.

## [0.8.31] - 2026-12-04

### Changed

- The agent settings now record that human follow-ups keep their steps in the issue itself, not
  in a wiki page. The repository's wiki has no pages, and every follow-up already works this way.

## [0.8.30] - 2026-12-04

### Added

- The nightly price sync can now report each run to a heartbeat check, which emails the owner when
  a run fails or hasn't reported by about an hour after its 22:30 UTC start. That covers a run
  that never starts, and a database that has paused. It's on once the new `SYNC_HEARTBEAT_URL`
  setting holds the check's ping URL. Pinging never changes a run's outcome, and the job never
  logs the URL, which is a secret.

## [0.8.29] - 2026-12-04

### Changed

- The infrastructure guide records the decision to keep production Supabase on the Free plan
  while the owner is the only user, and to move to Pro before the first invitation or the first
  paper portfolio, whichever comes first. Its operations table no longer claims daily backups the
  Free plan doesn't provide, and its pause row says what keeps the project active and what
  happens if it pauses.

## [0.8.28] - 2026-12-04

### Fixed

- The README's list of reported metrics now names correlation with the benchmark, beside beta and
  alpha. The engine computes it whenever a backtest has a benchmark, and the result page shows
  it; only the README left it out.

## [0.8.27] - 2026-12-04

### Fixed

- The changelog now has sections for v0.7.4, v0.7.5 and v0.7.10, three dependency updates from
  before the changelog was stamped on each merge. Every release tag now has a section, and every
  section a tag. The merging notes say how to backfill a tagged version that has no section.

## [0.8.26] - 2026-12-04

### Fixed

- The merging notes now cover a pull request that GitHub blocks with every check green and no new
  code-scanning alert: one CodeQL language's analysis is still running, and the merge waits for it.
  They give the command that lists each language's analysis, and say to wait rather than push.
- The local-run notes no longer assume a bare `pnpm` is CI's pnpm 10. A newer major reinstalls
  `node_modules` even for `pnpm exec`, and ignores the `pnpm` field of `package.json`, where the
  Supabase CLI's build permission lives. So the notes, the workspace settings and the README's
  prerequisites now say to run `npx -y pnpm@10`.

## [0.8.25] - 2026-12-04

### Fixed

- History no longer scrolls sideways on desktop when its table is wider than the window allows.
  The table's hidden "Actions" column label, there for screen readers, sat past the right edge of
  the page and widened it: by a few pixels at 1280px, and by about 250px at 1024px. The table
  still scrolls sideways inside its card, and screen readers still announce the column.

## [0.8.24] - 2026-12-04

### Fixed

- The agent guard now stops the Supabase CLI commands it guards when they're run as
  `npx -y pnpm@10 exec supabase …`, the form the local-run notes recommend on a machine without
  pnpm 10. It also stops them run as `npx -y supabase …` or `pnpm dlx supabase …`. Before, those
  forms got past it: `supabase stop --no-backup` wasn't refused, and `supabase db reset` and
  `supabase db push --linked` ran without asking.

## [0.8.23] - 2026-12-04

### Fixed

- Opening `/admin` directly, by typing the address, reloading the page or following a link, now
  shows the Admin dashboard to the admin. It used to send them to Overview. The page waits for
  the account check to finish before deciding, and anyone else is still sent to Overview.

## [0.8.22] - 2026-12-04

### Changed

- build(deps): Bump the `python-minor-and-patch` group in `/api` with 2 updates (#198)

## [0.8.21] - 2026-12-04

### Changed

- build(deps): Bump `@supabase/supabase-js` from `2.119.2` to `2.120.0` in `/web` in the npm-minor-and-patch group (#197)

## [0.8.20] - 2026-12-04

### Fixed

- Compare no longer crashes when the runs share fewer than two dates. It lists each run with its
  own period and no figures, as it was meant to. That covers comparisons opened from History, from
  Overview's **Open in Compare** and from the command palette.

## [0.8.19] - 2026-12-04

### Changed

- The product requirements (`docs/PRD.md`) record the Night Desk redesign as built:
  - **§6.1, the Account page (A9):** your email, when the account was created, your permissions,
    how many backtests you've saved and how your password was set, with the theme choice and
    account deletion.
  - **§6.4, the result page:** the warnings sit beside the verdict, the metrics give the best and
    worst month, and the charts add invested exposure and the rolling 12-month return, each with a
    table view. Copy link, Duplicate & edit, links that preselect a strategy and universe, and the
    form's 1–3 year holdout choices are described too.
  - **§6.4, Compare:** runs measured again over only the dates they all share.
  - **§6.5, Research:** the Research page and how runs are ranked by Sharpe edge.
  - **§6.8, the Admin dashboard:** the summary tiles, the suspended mark, the "Owner only" label
    and audit entries in plain text.
  - **§6.9, a new Appearance row:** System, Light and Dark themes, and fonts that ship with the
    app.

## [0.8.18] - 2026-12-04

### Added

- A command palette for getting around without the mouse. The header's "Run, open or compare…" box
  opens it, as do ⌘K on a Mac and Ctrl+K elsewhere, from any page; on a phone, the top bar's search
  button opens it. Type to jump to any page you can see, open one of your saved runs by name (an
  unnamed run by its strategy), or start a new backtest; on History, with two to four runs ticked,
  it offers to compare them. Exact matches come first, then names that start with what you typed,
  then names that contain it. Before you type, it lists every page and your six newest runs. It is
  driven entirely from the keyboard (the arrow keys, Enter and Escape), keeps focus inside until it
  closes and then returns it, and tells a screen reader how many results it found.

## [0.8.17] - 2026-12-03

### Changed

- Local development runs on this project's own ports, so it can run beside other local projects
  without a port clash: the web app's dev server and `pnpm preview` on 5673 (failing instead of
  moving when the port is taken), the local Supabase stack on 54340–54349 (API 54341, Postgres
  54342, Studio 54343, the Mailpit inbox 54344), and the throwaway test Postgres on 5933. The API's
  local defaults, the `.env.example` files, the `supabase-local` MCP server and the CI build
  placeholder follow, and `docs/agents/local-runs.md` lists every port. A running local Supabase
  stack picks up the new ports after `pnpm exec supabase stop` and `start`, and a `ti-test-pg`
  container made on the old port is recreated. Production is unchanged.

## [0.8.16] - 2026-12-03

### Added

- A Portfolios page holds the place of Phase 2's paper portfolios, reached from a greyed
  Portfolios tab marked "Phase 2" in the header and from More on a phone. It explains what a
  paper portfolio will be and shows the gate a strategy must pass, with the same progress for your
  top-ranked run as Overview's road to paper trading. Create portfolio is disabled and says it is
  not yet available, and the page notes that trading anyone else's real money is permanently out
  of scope.
- A How it works page sets out the rules behind every number a backtest shows: decisions on
  closing prices filled at the next day's open, costs, the benchmark, the data window, the risk
  dial and the holdout. The footer links to it, and so does More on a phone.

## [0.8.15] - 2026-12-03

### Changed

- The Doc map in `docs/agents/docs.md` now sends a change to what a page shows (`web/src/pages/`)
  to the README, which describes each page panel by panel. It also sends a change to the
  price-sync schedule, which `web/src/lib/statusView.ts` hard-codes, to
  `docs/INFRASTRUCTURE.md` §9.

## [0.8.14] - 2026-12-03

### Added

- Overview opens with a status strip showing how fresh and how long the stored prices are:
  "Nightly sync OK" with the time it ran, or that the sync is stale, with when it last ran, once a
  weekday's 22:30 UTC sync is more than an hour overdue (none runs at weekends); the data window
  from the earliest to the latest stored day, flagged "No long bear market in range" when it spans
  neither 2000–02 nor 2008–09; and how many universes and symbols the catalogue covers. On a phone
  the same shows as pills.
- `GET /status` returns when prices last completely synced and the stored data window with its
  bear-market notice, both null before any price is stored. It carries no prices, so any signed-in
  user may read it.

## [0.8.13] - 2026-12-03

### Changed

- build(deps): Bump `recharts` from `3.11.2` to `3.11.3` in `/web` in the npm-minor-and-patch group (#186)

## [0.8.12] - 2026-12-03

### Added

- Overview has a Top runs panel: the growth of $10,000 in your two highest-ranked runs against SPY,
  over the dates both runs share, drawn as Compare draws them, so each run keeps its colour and
  dash pattern. "Open in Compare" opens exactly those two runs, and a Chart / Table switch shows
  each line's value at every year end. With one ranked run the panel shows that run against SPY;
  with none it stays hidden. On desktop it sits beside the leaderboard; on a phone it comes first.

## [0.8.11] - 2026-12-03

### Added

- New backtest can start from a template: 60/40 SPY + TLT, Trend 200d on multi-asset, Momentum top
  3 on US sectors, or Buy and hold SPY. Choosing one under "Start from a template or a past run"
  fills the whole form, named after the template, with the last 2 years held out; the fixed mixes
  run at risk level 10 so no per-symbol cap changes them. "A past run" opens History.
- The "You're about to test" panel lists what to know before running, each line fine (✓) or a
  warning (!): whether a holdout is set, whether costs are on, a period with no long bear market, a
  survivorship-biased universe, and symbols that start trading more than a week after the start
  date, named with the same words and dates the finished run's warning uses. On a phone the
  warnings show above the Run button.
- `GET /catalog` also returns the templates, the long bear markets, and each preset universe's
  first trading dates, taken from the stored prices runs read (null where not known yet, as under
  synthetic prices). `GET /catalog/first-dates?symbols=…` returns the same dates for a custom list,
  for users who may use custom symbols; it never fetches new prices.

## [0.8.10] - 2026-12-02

### Changed

- Admin has the Night Desk look, labelled "Owner only", with Users & permissions, Feature flags and
  Audit log as tabs. The open tab is kept in the address, so a reload stays on it.
- Users & permissions opens with four tiles: users, users active this week (signed in within the
  last 7 days), backtests saved, and suspended users, meaning invited users with no permissions
  left. The users table marks the admin and each suspended user, and gives each last sign-in as
  "today", "yesterday" or "N days ago", then as a date. Restoring any permission removes the
  suspended mark. The table scrolls inside its panel on a phone.
- Each feature flag is a card with an on/off switch ("On for everyone" or "Off globally") and
  Delete. Each per-user override is a pill that keeps its own Flip and remove buttons, and adding
  an override works as before.
- The audit log reads as plain text instead of raw JSON: who changed what, with users named by
  email, for every kind of admin change it records.

## [0.8.9] - 2026-12-02

### Changed

- Account has the Night Desk look. Its Profile lists your email, the date you joined, what you can
  do (your permissions, as pills), how many backtests you've saved, and how your password was set.
  Below 760px a value too wide for its row, such as the permissions, drops under its label, with
  no sideways scrolling on a phone.
- Account's Appearance picker offers System, Light and Dark as cards, each with a preview of that
  look and a tick on your choice. It sets the same saved choice as the header's theme button, so
  changing either changes both. Deleting your account still asks you to type your email, and works
  as before.
- `GET /me` also returns the account's creation time (`created_at`) and how many backtests the
  caller has saved (`backtest_count`).

## [0.8.8] - 2026-12-02

### Changed

- `docs/agents/merging.md` records how to recognise a pull request whose CI never started because
  GitHub dropped its event during an Actions outage: no runs at all on the head, and the required
  checks missing, which waiting for the recovery doesn't fix. The remedy is an empty commit pushed
  to the branch, with the user's OK, since it moves the pull request's head.

## [0.8.7] - 2026-12-02

### Changed

- Sign in and set password have the Night Desk look. Beside the form, a panel asks "Can a strategy
  beat just holding the index?" and says how TirelessInvest answers it: decisions use closing
  prices and fill at the next day's open, every result is measured against SPY under the same
  costs, and the money is simulated. Below 960px the panel sits above the form, with no sideways
  scrolling on a phone.
- Sign in says there is no sign-up, since the owner sends invitations by email. Its errors, the
  expired or used invitation link among them, now show in a box above the fields.
- Set password names the email the password is for, says it needs at least 8 characters, and
  keeps "Not you? Sign out". Signing in, setting a password and signing out work as before.

## [0.8.6] - 2026-12-02

### Added

- Overview is the new landing page, with its own tab in the header and in the phone's bottom bar.
  Its leaderboard lists your five highest-ranked runs by Sharpe edge and says how many are ranked
  in all. A switch, off on every visit, shows the runs on survivorship-biased universes after
  them, labelled "Biased · not ranked", never numbered and never coloured as a win or a loss.
- Overview's research map puts each strategy against each universe, with a column for custom
  symbol lists. A combination you've tried shows its best Sharpe edge and how many runs, shaded
  by how far it beat or trailed SPY. One you haven't tried, and can run, offers "+ Run", which
  opens New backtest with that strategy and universe selected. The same switch shows biased
  combinations' edges, unshaded. A strategy you can't run appears only where you have runs.
- Overview also draws the risk dial's volatility target for each level, with the default marked
  and a table view; lists your five newest runs with their verdicts and holdouts; and follows
  your top-ranked run along the road to paper trading. With no runs yet, it offers one "Run your
  first backtest" panel beside the risk dial.
- On a phone, Overview shows the leaderboard, the research map one universe at a time, and the
  road to paper trading as a progress bar with its next step.

### Changed

- The app's home address now opens Overview instead of the Lab, and so does an address the app
  doesn't know, or `/admin` for someone who isn't an admin.

## [0.8.5] - 2026-12-01

### Added

- Research explains each strategy, universe and risk level, from the live catalogue. Its
  Strategies tab gives each strategy's default rebalance and parameters, and shows how your own
  runs with it have gone: how many runs, the best Sharpe edge, and how many ranked runs beat SPY.
  "Test this strategy →" opens New backtest with the strategy selected. A strategy you can't run
  says "Not enabled for you" and has no Test link.
- Research's Universes tab lists each universe's symbols, and marks and explains a
  survivorship-biased one. Its Risk dial tab tables every level's per-symbol cap, volatility
  target and cash floor, with the default highlighted.
- Research has its own tab in the header and in the phone's bottom bar.
- The API's `GET /backtests/summary` measures your research so far over all of your runs, not one
  page of them. It ranks runs by Sharpe edge, highest first. A run on a survivorship-biased
  universe is never ranked, though it is returned beside the ranking. A run on a custom symbol
  list is ranked and flagged, and a run with no Sharpe edge isn't ranked. A run with a holdout
  ranks on its whole period.
- The summary also gives each strategy's figures, a strategy × universe grid with one column for
  custom lists, the five newest runs with their verdicts and holdouts, the two highest-ranked
  runs, and the road to paper trading for the top-ranked run. Overview (#146) will show them.

### Changed

- The catalogue names the risk dial's default level (`default_risk_level`), and New backtest
  starts on it.

## [0.8.4] - 2026-12-01

### Added

- Compare puts two to four saved backtests side by side, measured again over only the dates they
  all share, so their figures can differ from each run's own result page. It overlays the growth
  of $10,000 and the drawdown, with SPY dashed and each run in its own colour and dash pattern,
  and both charts have a table view. The metrics sit side by side with SPY's, starting with the
  Sharpe edge, and a settings table marks where the runs differ.
- Ranked runs are numbered by Sharpe edge. A biased run is shown but never ranked and never comes
  first, and a run with no Sharpe edge isn't ranked either.
- Runs that share no dates say so, with each run's own period. A run that has been deleted shows
  as "Not found", and its × removes it.
- The comparison lives in the page's address (`/compare?ids=…`), so it survives a reload and can
  be bookmarked.
- Compare has its own tab in the header and in the phone's bottom bar. Runs reach it from
  History's selection bar, Compare in a run's ⋯ menu, Add to compare on a result page, and
  "+ Add from History", which goes back to History with the compared runs still ticked.
- The API's `GET /backtests/compare?ids=…` returns the comparison. It refuses fewer than two or
  more than four runs, the same run twice, and runs measured against different benchmarks, and
  answers "not found" for another user's run.

### Changed

- Ticked runs in History stay ticked when the search or filters change, so a run to compare can
  be searched for. Delete still takes only the ticked runs on screen, and says how many when some
  are hidden by the filters.
- Compare in a run's ⋯ menu in History compares it with the runs already ticked, or ticks it when
  none are, so on a phone runs can be picked for comparing, and deleted together, from the card
  list too. With four runs ticked it says there is no room rather than leave the run out.

## [0.8.3] - 2026-12-01

### Changed

- `docs/agents/local-runs.md` records three more local-run traps: Docker Desktop may be stopped
  when a session starts (and how to start it), a stopped background `uvicorn` leaves `python.exe`
  holding port 8000 as Vite holds 5173, and `npx -y pnpm@10 test` and `build` reuse a pnpm 10
  `node_modules` without reinstalling.
- `docs/agents/test-proof.md` runs one web test with `node node_modules/vitest/vitest.mjs`: the
  `node_modules/.bin/vitest` shim fails with `MODULE_NOT_FOUND` in a `test-prover` worktree under
  Git Bash's `/tmp`, which read as a red.

## [0.8.2] - 2026-12-01

### Added

- Duplicate & edit, on a result page and in History's ⋯ menu, opens New backtest filled with
  that run's whole configuration. Run unchanged, it gives the same result: a run saved on the
  old 1–5 risk dial keeps its old settings, and a 4- or 5-year holdout stays selectable.
- A link to New backtest can choose its strategy and universe (`/lab?strategy=…&universe=…`).
  A strategy you can't run, or one that doesn't exist, falls back to the default, and the page
  says so.
- "Last time with this strategy" shows your newest run with the chosen strategy and its Sharpe
  edge.
- ⌘↵ (Ctrl ↵ off a Mac) runs the backtest.

### Changed

- New backtest follows the Night Desk design. Strategies and universes are cards, with a strategy
  that needs a flag shown as locked and a survivorship-biased universe marked as never ranked.
  Start chips include "All data", the holdout is None or one to three years, and the risk level
  shows its cap per symbol, volatility target and cash floor. Advanced shows a one-line summary
  while it is closed. A panel beside the form sums up the run you're about to test.
- On a phone, New backtest is one list of choices that opens a section at a time, with deposit
  presets, and a Run button stays at the bottom of the screen.
- A finished run opens its own result page. New backtest no longer shows the result below the
  form, or the introduction it showed before the first run.

## [0.8.1] - 2026-12-01

### Added

- A result page shows growth against SPY on a linear or log scale, with the holdout years shaded,
  and the drawdown and the share of money invested under it.
- A rolling 12-month return against SPY, saying in how many windows the strategy was ahead.
- Every chart on the result page has a table view, the phone's monthly heat map included.
- A full Strategy / SPY / Δ table: total return, CAGR, volatility, Sharpe, Sortino, max drawdown,
  drawdown duration, Calmar, beta, alpha, correlation, best and worst month, costs and turnover.
  Each difference is marked better or worse for the strategy.
- The in-sample and holdout Sharpe side by side, with one line on whether the two periods agree,
  and every figure for both periods one click away.
- Holdings at the end as weight bars, with their shares and value one tap away.
- Copy link copies the address of a saved result and says when it has.
- On a phone, the result page opens with headline tiles, shows one chart at a time under tabs, and
  folds the full metrics away under "All metrics"; tapping a month in the heat map reads its
  return.

### Changed

- The result page follows the Night Desk design. Its headline says what the starting money became
  against SPY, its verdict sits beside the data-window notice and every warning, and its trades
  are in a section that opens on request.
- A result's settings show as pills under its name: the strategy, its parameters, the universe by
  name and size (a custom list by its first five symbols), the rebalance, the risk level, the
  costs, the holdout and any benchmark other than SPY. The requested start and end dates are no
  longer repeated there; the dates actually tested show beside the verdict.

## [0.8.0] - 2026-11-30

### Added

- History can be searched by name and filtered by strategy, universe (including custom symbol
  lists) and verdict (All, Better or Worse). The search and filters are kept in the page's address,
  so they survive a reload, and "Showing N of M" counts the runs that match. An unnamed run is found
  by the strategy name it is listed under.
- Tick runs in History and delete them together after one confirmation; any that couldn't be
  deleted are named and stay ticked.
- Each run in History has a ⋯ menu with Open and Delete, and a Load more button follows the first
  50 runs.
- The Lab's History tab shows how many runs you have saved.

### Changed

- History follows the Night Desk design: strategies and universes by name rather than their keys,
  each run's Sharpe and Sharpe edge, its risk level's name, and when it ran. On a phone, History is
  a list of cards with verdict filter chips.
- A run on a survivorship-biased universe is labelled "Biased · not ranked" in History instead of a
  verdict, and is never counted as Better or Worse by the filter. Its result page still shows its
  verdict beside the bias warning. A run on a custom symbol list is labelled "Custom universe".

### Removed

- History no longer has a Deposit column.

## [0.7.52] - 2026-11-30

### Changed

- build(deps): Bump the `npm-minor-and-patch` group across 1 directory with 4 updates (#157)

## [0.7.51] - 2026-11-30

### Changed

- build(deps): Bump `httpx` from `0.28.1` to `0.29.0` in `/api` in the python-minor-and-patch group across 1 directory (#153)

## [0.7.50] - 2026-11-30

### Changed

- build(deps): Bump `supabase` from `3.3.0` to `3.4.0` (#152)

## [0.7.49] - 2026-11-30

### Added

- An account menu behind the avatar in the header holds your email, Account, Appearance (System,
  Light or Dark) and Sign out.
- On a phone, a bottom tab bar holds Lab and More, and the More page holds Account, Admin for the
  admin, Appearance, Sign out and the release label.

### Changed

- The app has the Night Desk header: the TirelessInvest mark, a Lab tab (and Admin for the admin),
  the theme button and a New backtest button. Below 760px wide, a top bar with the page's title and
  the bottom tab bar replace it.
- The Lab has two tabs, New backtest at `/lab` and History at `/lab/history`. Old links still work:
  `/` opens the Lab, `/backtests` opens History, and a saved result's link is unchanged.

## [0.7.48] - 2026-11-30

### Changed

- Record local-run traps from the Night Desk checks (#159)

## [0.7.47] - 2026-11-30

### Added

- A theme button, in the header and on the sign-in and set-password pages, cycles System, Light
  and Dark. System follows the device's light or dark setting as it changes, and the choice is
  remembered in this browser.

### Changed

- The whole app takes on the Night Desk look: new dark and light colours, IBM Plex Sans for text
  and JetBrains Mono for numbers. The fonts ship with the app, so a page asks no third party for
  anything.
- Charts draw the strategy in the accent blue and the benchmark in amber, dashed, so the two are
  told apart without colour. The monthly-returns heat map keeps every cell's number readable in
  both themes.
- The web app's logic modules have tests, run with `pnpm test` in `web/` and in CI.

## [0.7.46] - 2026-11-30

### Changed

- Take the latest shared skills and scripts from `jwh3times/skills` (#133)

## [0.7.45] - 2026-11-28

### Added

- The site has a favicon, a white rising trend line on the accent blue, and a matching icon for
  iOS home screens.

## [0.7.44] - 2026-11-28

### Changed

- Take the latest shared skills and scripts from `jwh3times/skills` (#129)

## [0.7.43] - 2026-11-27

### Changed

- build(deps): Bump the `npm-minor-and-patch` group across 1 directory with 2 updates (#130)

## [0.7.42] - 2026-11-27

### Changed

- build(deps): Bump `supabase` from `3.2.0` to `3.3.0` (#127)

## [0.7.41] - 2026-11-25

### Changed

- Take the latest shared skills and scripts from `jwh3times/skills` (#126)

## [0.7.40] - 2026-11-25

### Fixed

- The deployment runbook now covers a deploy Railway itself fails while the code is fine.
  Railway does not retry it, so the API stays on the previous release and the release's `web` job
  fails its 15-minute wait. `docs/INFRASTRUCTURE.md` §11 gives the recovery: **Deploy Latest
  Commit** on `api` and `price-sync`, then re-run the failed `web` job. "Fix forward" now applies
  only to a deploy that fails on its code, in §8.2, `docs/agents/releases.md`,
  `docs/agents/merging.md` and the release workflow's comments.
- The docs no longer say the release's stamp commit never deploys. Railway's watch paths skip
  only push-triggered deploys: a deploy started by hand (**Deploy Latest Commit**, or applying a
  service setting change) builds `main`'s tip, often the stamp commit, and `/health` then reports
  it, harmlessly. `docs/INFRASTRUCTURE.md` §8.2 explains how to read its release, and
  `docs/agents/merging.md` now treats only a stamp-commit deploy not started by hand as lost
  watch paths. ADR 0003 carries a dated amendment, and the README says the web app deploys once the API
  reports the merge commit or a later one that contains it.

## [0.7.39] - 2026-11-25

### Changed

- Take the latest shared skills and scripts from `jwh3times/skills` (#123)

## [0.7.38] - 2026-11-24

### Changed

- Take the latest shared skills and scripts from `jwh3times/skills` (#122)

## [0.7.37] - 2026-11-24

### Changed

- build(deps): Bump the `npm-minor-and-patch` group across 1 directory with 4 updates (#108)

## [0.7.36] - 2026-11-24

### Changed

- build(deps): Bump the `python-minor-and-patch` group across 1 directory with 3 updates (#107)

## [0.7.35] - 2026-11-24

### Changed

- `docs/agents/merging.md` names `release.yml` as the `land` skill's `Release workflow`, so `land`
  watches this repository's release run instead of looking for a `version.yml` it doesn't have.

## [0.7.34] - 2026-11-24

### Changed

- Take the latest shared skills and scripts from `jwh3times/skills` (#120)

## [0.7.33] - 2026-11-23

### Changed

- Take the latest shared skills and scripts from `jwh3times/skills` (#119)

## [0.7.32] - 2026-11-23

### Changed

- `docs/agents/test-proof.md` records how the shared `test-prover` skill runs one test on its own
  here: the pytest and node commands, what a scratch worktree links, and that the API's
  integration tests are proven only with a Postgres server behind `TEST_DATABASE_URL`. The
  board's new `Due` date field is described in `docs/agents/issue-tracker.md`, and the Doc map
  names the new settings file.

## [0.7.31] - 2026-11-23

### Changed

- Take the latest shared skills and scripts from `jwh3times/skills` (#116)

## [0.7.30] - 2026-11-23

### Changed

- Take the latest shared skills and scripts from `jwh3times/skills` (#115)

## [0.7.29] - 2026-11-23

### Changed

- Take the latest shared skills and scripts from `jwh3times/skills` (#114)

## [0.7.28] - 2026-11-23

### Changed

- The shared PreToolUse guard (`scripts/guard.mjs`) now reads this repository's own rules from
  `docs/agents/guard.md`, on top of the ones it applies everywhere: it denies
  `supabase stop --no-backup` and `npx skills update`, asks before `supabase db reset` and a
  `supabase db push` to the hosted project, and protects the local `.env` files, `api/.venv/`,
  `node_modules/` and the Supabase CLI's link in `supabase/.temp/`.

## [0.7.27] - 2026-11-23

### Changed

- Take the latest shared skills and scripts from `jwh3times/skills` (#110)

## [0.7.26] - 2026-11-23

### Changed

- Take the latest shared skills and scripts from `jwh3times/skills` (#109)

## [0.7.25] - 2026-11-22

### Changed

- Take the latest shared skills and scripts from `jwh3times/skills` (#106)

## [0.7.24] - 2026-11-22

### Changed

- The `dependabot` skill now reads this repository's own review settings from
  `docs/agents/dependabot.md`: the bumps that need a full review, how to reproduce CI's installs,
  the stack facts a verdict must not get wrong, and the known fix for a Python base-image bump.

## [0.7.23] - 2026-11-22

### Changed

- Take the latest shared skills and scripts from jwh3times/skills (#104)

## [0.7.22] - 2026-11-21

### Changed

- Take the latest shared skills and scripts from jwh3times/skills (#103)

## [0.7.21] - 2026-11-21

### Changed

- Take the latest shared skills and scripts from jwh3times/skills (#102)

## [0.7.20] - 2026-11-21

### Changed

- Take the latest shared skills and scripts from jwh3times/skills (#101)

## [0.7.19] - 2026-11-21

### Changed

- Take the latest shared skills and scripts from jwh3times/skills (#100)

## [0.7.18] - 2026-11-21

### Changed

- Take the latest shared skills and scripts from jwh3times/skills (#99)

## [0.7.17] - 2026-11-21

### Changed

- build(deps): Bump supabase from 3.1.0 to 3.2.0 (#90)

## [0.7.16] - 2026-11-21

### Changed

- build(deps): Bump the python-minor-and-patch group across 1 directory with 2 updates (#88)

## [0.7.15] - 2026-11-20

### Fixed

- **A release no longer stalls on Railway's deploy of its changelog stamp commit.** Railway ignores
  `[skip ci]`, so on `v0.7.14` it deployed the stamp commit 13 seconds after the merge: the merge's
  deploy was superseded, the stamp commit's failed, the API stayed on the previous release for over
  30 minutes, and the web deploy timed out until a redeploy and a re-run. Both Railway services now
  set watch paths (`**`, `!/CHANGELOG.md`, `!/changelog.d/**`): a stamp commit no longer deploys,
  and every push that changes anything else still does. ADR 0003 carries a dated correction, and
  `docs/INFRASTRUCTURE.md`, `docs/agents/merging.md` and the release workflow's comments describe
  the watch paths.
- **The runbook covers a merge that changes only the changelog files.** The watch paths skip it too,
  so the API never reports it and the release's `web` job fails. `docs/INFRASTRUCTURE.md` §11 gives
  the recovery: redeploy `api` in Railway, then re-run the failed `web` job.

## [0.7.14] - 2026-11-20

### Changed

- **Each merge's changelog section is now stamped after it lands** (#89). A branch writes its
  entries to its own `changelog.d/<branch-slug>.md` fragment and never edits `CHANGELOG.md`; after
  the merge, the release workflow turns the fragment, or the PR title when there is none, into the
  dated section, tags the merge commit, and creates a GitHub Release from the section. Pull
  requests no longer renumber their sections after each other's merges, and a Dependabot merge
  gets a section of its own instead of rolling up into the next one. The stamp commit is pushed by
  the release GitHub App, the `main` ruleset's one bypass actor, from a `tag` job that runs in the
  `main`-only `production` environment, so no other branch's workflow can use the App's key.
  ADR 0003 records the move, and `docs/agents/releases.md`, `merging.md`, `ship.md`, the docs map,
  the README and `docs/INFRASTRUCTURE.md` describe it.

## [0.7.13] - 2026-11-18

### Changed

- Claude Code no longer asks permission for the read-only commands agents run most in this
  repository: the check scripts and their tests, the API's lint and format checks, the full API
  test run, GitHub board, label and CI-run reads, the local Supabase status, the `context7` docs
  tools, and the Railway reads that return no secrets (service config, service and project lists,
  logs, docs). The allow list in `.claude/settings.json` was built from how often these were called
  in recent sessions. Every Railway tool that changes production or returns a secret still prompts,
  and `AGENTS.md` now says which of the two lists a new Railway tool belongs on.

## [0.7.12] - 2026-11-18

### Fixed

- `CHANGELOG.md` is valid UTF-8. Since 0.1.0 its footer example had held a Latin-1 middle dot,
  which showed as a replacement character and made UTF-8 editors and tools refuse the file; it is
  now the `·` the footer actually prints. `docs/agents/merging.md` no longer tells agents to keep
  that byte.

## [0.7.11] - 2026-11-18

### Changed

- Dependency updates rolled up from v0.7.10: FastAPI 0.162.7 and pydantic-settings 2.16.3 in the
  API.
- What coding agents have learned about merging pull requests and running the stack on a
  development machine now lives in the repository, in `docs/agents/merging.md` and
  `docs/agents/local-runs.md`, linked from `AGENTS.md`. It used to sit in one machine's private
  agent memory, where other agents and machines could not read it.

## [0.7.10] - 2026-11-17

### Changed

- build(deps): Bump the `python-minor-and-patch` group across 1 directory with 2 updates (#81)

## [0.7.9] - 2026-11-17

### Changed

- The API's tests run Starlette's test client on `httpx2`, a new development-only dependency, so
  they no longer print Starlette's warning to install it. The pytest config makes any
  `StarletteDeprecationWarning` an error: if `httpx2` is ever dropped, or Starlette deprecates
  something else the tests use, the integration tests fail instead of warning. The production
  image is unchanged, and the Alpaca client still uses `httpx`.

## [0.7.8] - 2026-11-16

### Changed

- The API's Python version is pinned once, in `api/.python-version`, which CI and local `uv` both
  read. CI fails when the pin and the `api/Dockerfile` base image production runs name different
  Python versions, so a Dependabot bump of the base image stays red until the pin moves with it,
  instead of CI passing on a Python production no longer runs. Locally, `uv sync` in `api/` now
  builds the environment on Python 3.15, and installs it if it is missing.

## [0.7.7] - 2026-11-15

### Fixed

- A backtest whose strategy parameters fail their checks now gets one readable message per
  parameter, such as "params.top_n: Input should be greater than or equal to 1". It used to get
  Pydantic's whole multi-line error, with its type tags, the input and a docs link. The API's 422
  for these has the same shape as every other request error.

## [0.7.6] - 2026-11-15

### Changed

- Dependency updates rolled up from v0.7.4 and v0.7.5: Vite 8.3.8 in the web app, and FastAPI
  0.162.5 and Ruff 0.17.5 in the API.

### Fixed

- The Lab's backtest errors no longer start with "Value error, ". The checks that look at several
  fields together (a holdout that leaves less than a year in-sample, an end date before the start,
  a range over 30 years, a custom universe outside 1 to 50 symbols) now read as written, and so do
  the API's 422 responses for every request body.

## [0.7.5] - 2026-11-15

### Changed

- build(deps): Bump the `python-minor-and-patch` group in `/api` with 2 updates (#75)

## [0.7.4] - 2026-11-15

### Changed

- build(deps): Bump `vite` from `8.3.7` to `8.3.8` in `/web` in the npm-minor-and-patch group (#74)

## [0.7.3] - 2026-11-15

### Changed

- Local development pins the Supabase CLI at 3.1.0 in a root `package.json`: run `pnpm install`
  at the repository root, then `pnpm exec supabase start`, instead of installing the CLI yourself.
  Dependabot proposes each new CLI version as its own pull request, so moving to CLI v4 is a
  deliberate merge.
- The local Supabase config uses the `enabled` spelling for the email and phone providers, which
  CLI v4 requires, so `supabase start` and `stop` no longer print deprecation warnings. Sign-up
  stays closed and password sign-in still works.

### Fixed

- The first-time production setup's `db push`, and the `migration list` check, now pass `--remote`:
  the Supabase CLI 3.x runs both against the local database unless told otherwise.

## [0.7.2] - 2026-11-15

### Changed

- The product requirements record invite-only sign-in (A1, A5, A8, G5, Q2), self-serve account
  deletion (A7) and the data-window notice (§6.4) as built, and §6.10 no longer lists public
  sign-up or missing account deletion as limitations.
- The PRD glossary defines the data window, and its Verdict row uses the app's "better
  risk-adjusted" wording instead of "ahead of SPY".

## [0.7.1] - 2026-11-14

### Changed

- The product requirements (PRD §6.4 and §6.10) record the holdout period as built: the last N
  whole years reported beside the in-sample period, each with its own verdict, and refused when
  under a year would remain in-sample.

## [0.7.0] - 2026-11-14

### Added

- A backtest can hold out its last years: the form's "Hold out the last … years" field reports
  those years separately from the rest, to check a strategy on a period it wasn't tuned on. The
  simulation still runs once, straight through, so the holdout starts from where the portfolio
  stood, not from a fresh deposit.
- With a holdout, the results page shows the in-sample and held-out periods side by side, each
  with its own risk-adjusted verdict against SPY over its own dates, its annual return, Sharpe
  ratio, worst drawdown and volatility. The full-period results stay as they were.
- A holdout that would leave less than a year in-sample is refused with a message saying how to
  fix it, whether the requested dates or the available price history fall short.
- Backtest requests to the API take an optional `holdout_years`, and reports carry `in_sample` and
  `holdout` sections, each with its dates, summary metrics, the benchmark's summary and a verdict.
  Both are null without a holdout.

## [0.6.0] - 2026-11-14

### Added

- Every backtest result states its data window, right under the verdict: the first and last
  dates it had prices for. The first can be later than the requested start, since price history
  currently begins around 2016.
- When that period spans neither the 2000–02 nor the 2008–09 bear market, the result says so:
  "Tested only from <first> to <last>: this period has no long bear market." The notice depends
  only on the dates, so it goes away by itself once longer price history lets a backtest reach
  back through one of them.
- Backtests saved earlier show their data window too, worked out from the dates they stored.
- Backtest reports from the API carry `data_window`, with `first_date`, `last_date` and `notice`.

## [0.5.0] - 2026-11-14

### Added

- Users can delete their own account from the new Account page, reached by clicking their email
  address in the top bar. They confirm by typing that address. Deletion is immediate and
  permanent: their backtests, permissions and flag overrides are removed, and they are signed
  out. The admin's own account can't be deleted this way.
- `DELETE /me` deletes the caller's account when the request carries their email address as
  `confirm_email`. A missing or wrong confirmation is a 422, and the admin account is a 403.
- The "Could not reach the API" screen has a Sign out button.

### Changed

- The API refuses a token whose user no longer exists with a 401, on every route, even before the
  token expires.
- Admin audit-log entries about a deleted user stay, with the user's id replaced by
  "deleted user".
- Admin changes to a user who no longer exists, removing a flag override included, return 404
  instead of writing an audit entry.

## [0.4.0] - 2026-11-14

### Added

- An invited person who follows Supabase's invitation email arrives signed in and is asked to
  choose a password before using the app. From then on they sign in with it like anyone else, and
  get the same default permissions as before.
- An expired or already-used invitation link says so on the sign-in page, instead of showing a
  bare form.

### Changed

- Local development matches production: sign-up is off in the local Supabase configuration.
  Create your local account by inviting yourself from Supabase Studio; the README walks through
  it, and the email lands in the local inbox.

### Removed

- The sign-in page no longer offers to create an account. TirelessInvest is invite-only: accounts
  come from the owner's Supabase invitations.

## [0.3.1] - 2026-11-14

### Changed

- The product requirements (PRD §6.4, §6.7 and Q4) record the ten-level risk dial as built,
  default 5 (Moderate), and keep the original 1–5 dial only as the settings backtests saved on it
  still use.
- Data migrations have a rule of their own (ADR 0002, `docs/INFRASTRUCTURE.md` §6 and §8.3).
  Schema changes stay additive. A migration that rewrites existing rows must leave them readable
  by the previous release, and its header says what a rollback would see.

## [0.3.0] - 2026-11-13

### Added

- Backtests saved on the earlier five-level dial say so: history and the results page show their
  risk level as "old 1–5 scale". The history list has a Risk column, and each item in
  `GET /backtests` carries `risk_level` and `legacy_risk_level`.

### Changed

- The risk dial has ten levels instead of five, with the same mechanics in finer steps: a cap on
  any one symbol from 20% to 100%, a volatility target from 4% to 28% a year (none at level 10),
  and a cash floor of 10% at level 1 and 5% at level 2. The default is level 5, Moderate (40% per
  symbol, a 12% volatility target), where it was level 5, Unconstrained. A request's `risk_level`
  now names a level on the new dial, so an API caller sending 1–5 gets a different preset than
  before, and one sending no level runs Moderate. Explicit `risk` settings still override the
  level.
- The backtest form's dial shows each level's label and mechanics, and says plainly that a risk
  level is not a loss limit.
- Backtests saved before this release keep their results. A one-time database migration rewrites
  each saved request that relied on its 1–5 level to that old preset's explicit settings plus a
  `legacy_risk_level` marker, so re-running it reproduces the original result; requests that
  already had explicit settings are untouched. The API accepts the marker only with the exact
  old-preset settings it stands for.

## [0.2.1] - 2026-11-13

### Changed

- The product requirements (PRD §6.4) record the risk-adjusted verdict as built: the API decides
  it by Sharpe ratio against SPY's over the same dates and costs, and the headline sentence's
  example matches what the app now shows.

## [0.2.0] - 2026-11-13

### Added

- Every backtest report from the API carries a `verdict`: the strategy's and the benchmark's
  Sharpe ratios over the same dates and costs, whether the strategy is better risk-adjusted,
  the difference in annual return (CAGR), and whether a comparison was possible. Each item in
  `GET /backtests` carries it too, and backtests saved before this release show one derived from
  their stored results.
- The history list has a Verdict column beside the CAGR difference against the benchmark.

### Changed

- The results headline judges a strategy risk-adjusted: it is better than SPY when its Sharpe
  ratio beats SPY's, so a strategy that earned more only by taking more risk is no longer shown as
  ahead. The sentence still states how much more or less per year it earned, next to both
  volatilities and Sharpe ratios. When a Sharpe ratio is undefined, for example with no volatility
  over a very short period, it says no risk-adjusted comparison is possible.


## [0.1.1] - 2026-11-12

### Changed

- `/what-next` puts an active handoff first: when `handoff_map.json` names one for this
  repository, the report leads with it and recommends `/lets-go`, and one whose document has not
  reached this machine is shown as pending. It still changes nothing, and a machine without the
  handoffs config skips the check.

## [0.1.0] - 2026-11-12

The first versioned release. Everything below it existed before versioning began: the backtesting
engine and API, the web app, sign-in with an admin and default permissions, the admin dashboard with
feature flags and an audit log, and the nightly price sync.

### Added

- Every merge to `main` is a release. It is tagged `v<major>.<minor>.<build>` and reaches production
  without a manual step: Railway applies pending database migrations before the new API takes
  traffic, and the web app is deployed only once the API reports the new release.
- The web app's footer shows the release it belongs to, as `v0.1.0 · <short commit>`.
- `GET /health` reports the commit the API is running, as `commit`.
- This changelog, with one section per release, checked on every pull request.

### Changed

- Production schema migrations are applied by the release itself. Running `supabase db push`
  against production is no longer part of a release; merge the migration with the code that needs
  it, and keep it additive.
- The web app is built and deployed by the release workflow instead of by Cloudflare Pages on each
  push, so it never goes live ahead of the API it calls. Pull requests no longer get preview
  deployments.
- Railway service settings live in the Railway dashboard, recorded in `docs/INFRASTRUCTURE.md`,
  instead of the config files Railway stops reading on 2026-12-01.
