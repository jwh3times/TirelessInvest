# TirelessInvest: Product Requirements Document

| | |
|---|---|
| **Status** | Phase 1 built and in the repo. Phases 2–4 are drafts. |
| **Owner** | Repository owner (sole admin) |
| **Last updated** | 2026-12-29 |
| **Companion doc** | [INFRASTRUCTURE.md](INFRASTRUCTURE.md) |

Every requirement below carries one of these labels, so it's clear what is settled:

- **Built**: implemented and tested in this repo.
- **Decided**: agreed, not yet built.
- **Proposed**: a recommendation awaiting the owner's sign-off.
- **Open**: an unresolved question (see [§11](#11-product-decisions)).

---

## 1. Summary

TirelessInvest is meant to become an **autonomous investing product**: a user deposits money,
picks how much risk they want, and the system does the investing without further effort from
them.

It starts as a personal learning project. Before anything trades on its own, the owner wants to
find out which automated strategies are actually worth trusting. So Phase 1 is a **backtesting
lab with simulated money**. It replays market history day by day, runs a strategy as if it had
been live, and reports the result next to the simplest alternative: buying and holding an
S&P 500 index fund.

## 2. Background and problem

- Most people who try to beat the market with active strategies do worse than an index fund
  once costs are included. Most tools that let you test strategies make this worse by producing
  flattering backtests: they ignore costs, let the strategy peek at prices it couldn't have
  known, or test only on stocks that went on to succeed.
- The owner wants to explore investing algorithms, gains and losses hands-on, with a clear path
  from simulated money to (eventually) real money.
- **The core question the product must answer honestly:** *"Would this automated strategy, at
  this risk level, have done better than just holding the index, after costs?"*

## 3. Goals and non-goals

### Goals

| # | Goal | Status |
|---|---|---|
| G1 | Let a user test an automated strategy on historical prices with a simulated deposit, and see gain/loss, risk and costs. | Built |
| G2 | Always compare against buying and holding an index fund under the same costs. | Built |
| G3 | Make risk a single, understandable control (the risk dial), separate from strategy choice. | Built |
| G4 | Produce results that are hard to fool: no look-ahead, realistic costs, warnings about known biases. | Built |
| G5 | Users have accounts; the owner is the sole admin and controls permissions and feature flags. Accounts are by invitation only (Q2). | Built |
| G6 | Run simulated ("paper") portfolios that trade by themselves on each trading day's end-of-day prices, with no user effort after setup. | Decided (Phase 2) |
| G7 | Eventually trade real money in the owner's own brokerage account. | Decided (Phase 4) |

### Non-goals

| Non-goal | Why |
|---|---|
| Managing other people's real money | Trading other people's money on their behalf is regulated investment-adviser activity (registration, custody, KYC, liability). Real money is owner-only. **Decided.** |
| Holding user funds or acting as a broker | Users never deposit real money with TirelessInvest. Simulated deposits only, except the owner's own broker account in Phase 4. **Decided.** |
| Guaranteeing or promising returns | Any such claim would be false. The product reports what happened in history and says plainly that history doesn't predict the future. **Decided.** |
| Claiming to be "AI" | The strategies are rule-based. The SEC has penalized firms for overstating AI use ("AI-washing"). **Decided.** |
| Parameter optimisation | No "find the best parameters" feature, ever: it manufactures overfitted results. A holdout period (§6.4) shows when a strategy only shines on the data it was tuned on. **Decided** (Q7). |
| Social features, copy trading, chat | Out of scope. |
| Native mobile apps | The web app must work on phones. Native apps are out of scope. |

## 4. Users

| User | Description | Access |
|---|---|---|
| **Owner / admin** | The project owner. The only admin, ever, unless they deliberately force another. | Every permission; admin dashboard. |
| **Invited user** | Someone the owner invites: friends and testers. Sees derived results only, never raw prices. | Default permissions (see §6.2), adjustable by the admin. |
| **Public visitor** | Can't create an account: sign-up is invite-only until Phase 2 is proven (Q2, **Decided**). | No access without an account. |

## 5. Product principles

1. **Honest numbers over impressive numbers.** Include costs by default. Warn about
   survivorship bias, synthetic data and data gaps. Prefer the index-fund default, because it
   usually wins. A strategy succeeds only if it beats buying and holding the index after costs
   on a **risk-adjusted** basis; a higher raw return bought with more risk is not success (Q1).
2. **Risk and strategy are different questions.** Strategy decides *what* to hold; the risk
   dial decides *how much* money is exposed. Turning risk up never adds leverage.
3. **Rules are enforced on the server.** Hiding a button in the UI is cosmetic. The API checks
   identity, permissions and feature flags on every request.
4. **Simulated before real.** No real-money feature ships until the simulated version has run
   unattended for a meaningful period (see [§9](#9-success-metrics)).
5. **Simple for the user, transparent on request.** One dial and one button by default; full
   trade lists, parameters and derived results for anyone who wants to look. No raw price view
   exists today; if one is added, it is for the admin only, because market-data licences are
   personal-use (§10).

---

## 6. Phase 1: Backtesting lab (Built)

### 6.1 Accounts and roles

| ID | Requirement | Status |
|---|---|---|
| A1 | Users sign in with email and password, through Supabase Auth. There is no sign-up: an invited user sets a password on first arrival (A8). | Built |
| A2 | The API verifies every request's access token: signature, expiry, audience and issuer. | Built |
| A3 | The admin role is stored only in Supabase `app_metadata`, which users cannot edit. It is never read from `user_metadata`, which users can edit. A test proves a user can't make themselves admin. | Built |
| A4 | There is no UI or API to grant admin. A command-line tool makes the first admin and refuses a second unless `--force` is passed. | Built |
| A5 | New users automatically receive the default permissions. | Built |
| A6 | Users can delete their own backtests. | Built |
| A7 | Users can delete their own account from the Account page by typing their email address to confirm. This immediately and permanently removes their backtests, private saved mixes, permissions and flag overrides. Admin audit-log entries about them are kept with their identity removed. The admin account can't be deleted through the app. | Built (#25, #283). Deletion will also remove paper portfolios in Phase 2. |
| A8 | Public sign-up is closed. The owner invites users through Supabase's built-in invitation, after reviewing the accounts that already exist. Before the first invitation, the owner gives Alpaca the 30 days' written notice its terms require (§10). | Built (#24); the Alpaca notice is still owed before the first invitation |
| A9 | An Account page shows the signed-in user's email, when the account was created, their permissions, how many backtests they have saved and how their password was set. It also holds the theme choice (§6.9) and self-serve deletion (A7). | Built (#139) |

### 6.2 Permissions

Admins hold every permission implicitly. Permissions are a catalog in the database, so adding
one needs no code change to the admin UI.

| Permission | Default for new users | Grants |
|---|---|---|
| `backtest:run` | Yes | Run backtests on any preset, or on a mix drawn entirely from presets without survivorship bias |
| `backtest:custom_universe` | No | In addition to `backtest:run`, use a custom symbol list or include other symbols in a mix |

Saving, updating or renaming a mix requires the same permissions as running it. The check
applies to each symbol (§6.6). For example, a user with the default permission can run the
**Today's mega caps** preset, but needs the extra permission to put a stock found only in
that preset into a mix. The form explains which symbol needs permission before saving or
running. The API enforces the same rule.

Removing all of a user's permissions suspends them. Users can still list and delete their
own saved mixes, even when suspended. If a user loses permission to run backtests or use
custom symbols, each affected mix stays listed with the reason. **Built (#283).**

### 6.3 Feature flags

| ID | Requirement | Status |
|---|---|---|
| F1 | Each flag has a global on/off value, plus optional per-user overrides that win over the global value. | Built |
| F2 | The admin can create, toggle, override per user and delete flags from the dashboard. | Built |
| F3 | Flags are checked on the server, e.g. a flag-gated strategy is rejected by the API (403), not only hidden in the UI. | Built |
| F4 | Every admin change to a flag or permission is written to an audit log. | Built |

Seeded flags:

| Flag | Default | Purpose |
|---|---|---|
| `strategy.mean_reversion` | Off | Gates the experimental mean-reversion strategy |
| `live_trading` | Off | Reserved for Phase 4. No live-trading code exists yet. |

### 6.4 Running a backtest

**Inputs:**

| Input | Rules / default |
|---|---|
| Strategy | One of the built-in strategies (§6.5); flag-gated ones need their flag on |
| Strategy parameters | Per strategy; the form is generated from each strategy's parameter schema |
| Universe | Exactly one of a preset, a custom list of 1–50 symbols or a mix (§6.6). Permissions depend on the choice (§6.2) |
| Start / end date | End after start; end not in the future; range at most 30 years. UI default start: 2016-06-01 |
| Simulated deposit | $100 – $100,000,000. Default $10,000 |
| Risk level | 1–10, default 5 (Moderate). Choosing Mix starts at 10 (§6.7). Explicit settings can override the preset |
| Holdout | Optional: hold out the last N whole years (1 or more) before the end date, reported separately from the in-sample period; at least a year must remain in-sample, or the request is refused; the form offers 1–3 years, and a duplicated run keeps its own length. **Decided** (Q7) and built (#26) |
| Rebalance schedule | never / daily / weekly / monthly / quarterly. Defaults to the strategy's schedule, except that Fixed allocation with a mix starts quarterly |
| Costs | Fee 0 bps and slippage 5 bps by default, adjustable |
| Rebalance threshold | Skip trades smaller than 0.5% of equity, to avoid pointless churn |
| Benchmark | Default `SPY` |
| Name | Optional label for the run, separate from the mix name |

**Choosing Mix** (#281, #286). Fixed allocation starts with quarterly rebalancing. Trend
following keeps its monthly checks. Both start at risk level 10 so the risk dial leaves the
target percentages intact. The form sets a two-year holdout if that leaves at least a year
in-sample. Otherwise it keeps the current holdout. Templates and Duplicate & edit keep their
own settings.

With Trend following, the user ticks the symbols to keep invested as the **core** (§6.5).
The boxes start unchecked. While the core is empty, the form says that keeping a core
tested better in our historical runs. Removing a symbol also removes it from the core.

Choosing a mix from **Saved mixes** fills in the symbols and percentages in their saved
order and clears the core selection. Saving or renaming the current mix keeps the selection.
The form uses the saved name only while the rows match. Editing a row makes the mix
unsaved again. Any backtest run with unsaved edits shows the weights instead of the
mix name (§6.6).

Leaving Mix restores the earlier settings except those the user changed while editing the mix.
Strategies that choose their own weights disable Mix and explain why. Switching to one brings
back the previous preset or custom list, tells the user and keeps the mix rows. If the previous
schedule was the strategy default and the user left it alone, the new strategy's default applies.

**Simulation rules** (the core of goal G4):

| ID | Rule | Status |
|---|---|---|
| S1 | Decisions use closing prices up to and including the decision day only. Orders fill at the **next day's open**. A test checks that no strategy ever sees the price it trades at. | Built |
| S2 | Every trade pays the fee and slippage. Buys are scaled down if cash runs short. | Built |
| S3 | Fractional shares are allowed (matching Alpaca). | Built |
| S4 | If a symbol's data ends (delisting, merger), the position is sold at the last close instead of being frozen. | Built |
| S5 | Prices are split- and dividend-adjusted, so buy-and-hold returns are total returns. | Built |
| S6 | Enough extra history is loaded before the start date to cover the strategy's lookback window, so it can act on day one. | Built |
| S7 | The benchmark runs as buy-and-hold with the same deposit, dates and costs. | Built |

**Outputs:**

- A plain-language verdict, e.g. "$10,000 became $17,885 (+78.9%). That is 2.1% per year less
  than simply holding SPY, with 9.0% volatility against 18.0%: better risk-adjusted (Sharpe 0.91
  against 0.65)." **Decided** (Q1) and built (#21): the API decides it by the strategy's Sharpe
  ratio against SPY's over the same dates, after costs, and the sentence still reports the CAGR
  difference and both volatilities as context. When a Sharpe ratio is undefined (no volatility),
  it says no risk-adjusted comparison is possible.
- **Decided** (Q6) and built (#23): every result states its data window, the first and last
  dates it had prices for. When that window spans neither the 2000–02 nor the 2008–09 bear
  market in full (peak to trough, by month), it says "Tested only from <first> to <last>: this
  period has no long bear market."
- **Decided** (Q7) and built (#26): with a holdout, the in-sample and held-out periods are
  reported side by side, each with its own metrics and risk-adjusted verdict against the
  benchmark. The run stays continuous, and the holdout is measured from the portfolio's value at
  the last in-sample close.
- Metrics: total return, CAGR, volatility, Sharpe, Sortino, max drawdown and its duration,
  Calmar, beta, alpha, correlation, best/worst month, total fees and slippage, trade count, annual
  turnover, average invested exposure. Each is shown next to the benchmark's value where that
  makes sense.
- Charts: portfolio value against the benchmark (log scale optional), drawdown against the
  benchmark, invested exposure, and the rolling 12-month return against the benchmark. Every
  chart has a table view.
- Monthly returns table: blue for gains, red for losses, neutral at zero.
- Final holdings and cash, plus the trade list (the last 1,000 trades are stored).
- **Warnings**, shown beside the verdict (above the charts on a narrow screen):
  - synthetic data in use;
  - survivorship-biased universe;
  - symbols that start trading after the start date;
  - data beginning later than requested;
  - not enough history for the lookback window.
- History, Overview, Compare and the result page show **Leveraged** (#284) alongside
  any verdict and other warnings when a run includes a fund on the list in §6.6. Research
  also shows it on the link to a strategy's highest-ranked mix (§6.5). Each time the API
  reads a run, it checks the original symbols saved for that preset, custom list or mix.
  Adding a fund to the list can label earlier runs. Changing a preset or editing a saved
  mix cannot. The label leaves rankings and verdicts unchanged.
- Every run is saved to the user's history and has a permalink, which Copy link copies. A
  finished run opens on that page. A link can also preselect a strategy and a universe.
- The result lists any core symbols alongside the run's other settings.
- **Duplicate & edit**, available from the result page or History, opens New backtest with
  the original settings, holdings and core selection. Changing, renaming or deleting a saved
  mix leaves the original result, mix name and ordered holdings intact. A repeat run uses the mix name
  only if a saved mix still matches both the original name and the holdings. If the user
  can still run backtests but can no longer use a symbol, the form explains why and starts
  on a preset.
- Compare puts two to four saved runs side by side, measured again over only the dates they all
  share. It overlays their growth and drawdown against their benchmark, and lists their metrics
  and settings in tables. Runs on different benchmarks can't be compared.

### 6.5 Strategies (Built)

Deliberately simple, well-known strategies, so results can be sanity-checked against published
research.

| Strategy | Behavior | Default rebalance | Key parameters |
|---|---|---|---|
| **Buy and hold / fixed allocation** | Use the mix's target percentages. On a preset or custom list, use the supplied weights or equal weights by default | never (quarterly when the user chooses Mix) | `weights` (e.g. SPY:0.6, TLT:0.4) for presets and custom lists only |
| **Momentum rotation** | Hold the top N symbols by trailing return; optionally go to cash if even the leaders are falling | monthly | lookback 252d, skip 21d, top N 3, absolute filter on |
| **Trend following** | Hold the optional core of a mix and any other symbol that closes above its own moving average | monthly | SMA 200d, concentrate off, empty core |
| **Short-term mean reversion** | Buy the worst recent decliners within a long-term uptrend. Flag-gated | weekly | lookback 5d, trend SMA 200d, hold 3 |

**Core plus trend** (#286). At each check, the strategy targets each core symbol's share
regardless of its price trend. Each other symbol gets its own share only if its closing
price is strictly above its simple moving average. If the close is at or below the average
or the full price history for that average is unavailable, that share stays in cash earning
the T-bill rate. No other symbol gets the unused share.

At each monthly check, the starter template targets 40% in gold (GLD) regardless of trend.
It checks QQQ against its 200-day average for the other 60%. It starts at risk level 10
and holds out the last two years. The description explains that we chose it with hindsight
to limit drops. It makes no claim that the mix will beat SPY's return.

**Research.** The Research page explains each strategy, universe and risk level from the live
catalogue. Beside each strategy it shows the user's own record: their runs, the best Sharpe edge,
and how many ranked runs beat SPY. Runs are ranked by Sharpe edge over each run's whole period.

- A run on a survivorship-biased universe is shown, but never ranked.
- A run with no Sharpe edge isn't ranked.
- Runs on custom symbol lists and mixes are eligible for ranking. Only custom lists get the
  custom label. Research links to the strategy's highest-ranked mix by its name or weights.

### 6.6 Universes (Built)

**Mixes** (#281). On desktop and phone, the user adds or removes rows to set a target percentage
for each of 1–50 distinct symbols. The form shows the running total and remaining cash. It flags
invalid or repeated symbols, percentages at or below zero and totals above 100% before the run.
For example, 60% QQQ and 30% GLD leave 10% in cash earning the T-bill rate.

Fixed allocation and Trend following accept mixes. The API rejects a request that supplies
both a mix and `weights`. For Trend following, the core (`params.core`) belongs to the
backtest, so the same saved mix can be tested with different cores. The API rejects a core
without a mix or with symbols outside the mix. With a mix, the form hides the option to
split all the money among rising symbols and the API rejects `concentrate: true`.

An unnamed mix appears by its weights, such as `QQQ 60 / GLD 30`. For more than
three holdings, the label shows the first three and a count of the rest. Compare checks all
holdings even when the labels match. History can filter to Mixes. Overview groups them in
one column and offers **+ Run** only for strategies that accept a mix.

**Saved mixes** (#283). In New backtest on desktop and phone, **Save mix** stores the rows
under a name. Names must be 1–60 characters after trimming leading and trailing whitespace.
Each name must be unique within the account, ignoring case. If a name is taken, the error
identifies it. Only the user who saved a mix can access it. Even the admin gets a 404 for
another user's mix.

After editing a saved mix, **Save changes** updates it and **Save as new** keeps both
versions under different names. If the mix has changed since the form last fetched it,
**Save changes** reports a conflict. Users can also rename a saved mix or choose
**Delete mix** and confirm deletion.

**Leveraged funds** (#284). The mix editor shows **Leveraged** beside the total as soon
as a row contains a listed symbol, regardless of case. **Saved mixes** shows the same
label beside the mix name.

Maintainers check each fund against its issuer's description before adding it to the list.
The list covers funds targeting 2×, 3×, −2× or −3× the daily move of an index, sector,
commodity, bond or single stock. It excludes plain −1× inverse funds and can miss a
leveraged fund. An unlisted fund runs normally without the label.

**Presets**

| Preset | Symbols | Note |
|---|---|---|
| S&P 500 index fund | SPY | The baseline |
| US large / mid / small cap | SPY, MDY, IWM | Covers the large/mid/small-cap range from the original brief |
| Multi-asset | SPY, QQQ, IWM, EFA, EEM, TLT, IEF, GLD, VNQ | |
| US sectors | 11 sector ETFs | XLRE and XLC start later than the others |
| Today's mega caps | 15 large US stocks | **Labelled survivorship-biased**; shows a warning |

### 6.7 The risk dial (Built)

The risk dial applies on top of the strategy. It caps exposure; it never redistributes freed-up
weight to other symbols, and it never borrows.

A 1–10 dial, default 5 (Q4):

| Level | Label | Max per symbol | Volatility target | Always in cash |
|---|---|---|---|---|
| 1 | Preservation | 20% | 4% / yr | 10% |
| 2 | Preservation | 25% | 6% / yr | 5% |
| 3 | Conservative | 30% | 8% / yr | – |
| 4 | Conservative | 35% | 10% / yr | – |
| **5 (default)** | Moderate | 40% | 12% / yr | – |
| 6 | Moderate | 50% | 15% / yr | – |
| 7 | Growth | 65% | 18% / yr | – |
| 8 | Growth | 80% | 22% / yr | – |
| 9 | Aggressive | 100% | 28% / yr | – |
| 10 | Unconstrained | 100% | none | – |

Volatility targeting estimates the proposed portfolio's volatility over the last 63 trading days.
If that exceeds the target, all positions are scaled down proportionally.

- The default sits at about three-quarters of SPY's long-run volatility (~16%), so holding the
  index at the default is scaled down a little in turbulent periods. Unconstrained is a deliberate
  choice, not the default.
- **A risk level promises only its mechanics.** The UI says plainly that it is not a loss limit.
  There is no "worst drawdown per level" figure, because drawdown depends on the strategy and
  universe as much as the level; each backtest shows its own worst drawdown next to SPY's.
- Backtests saved on the old 1–5 scale were migrated once to the explicit settings they ran with,
  plus a `legacy_risk_level` marker, so they re-run exactly as before and are labelled "old 1–5
  scale". The original dial is frozen in the code as `LEGACY_RISK_PRESETS`:

  | Level | Label | Max per symbol | Volatility target | Always in cash |
  |---|---|---|---|---|
  | 1 | Preservation | 25% | 6% / yr | 5% |
  | 2 | Conservative | 35% | 10% / yr | – |
  | 3 | Moderate | 50% | 15% / yr | – |
  | 4 | Growth | 100% | 22% / yr | – |
  | 5 | Unconstrained | 100% | none | – |

> **The original brief vs. what's built.** The original idea was a risk setting that runs from
> "all in an index fund" to "full day trading in large/mid/small caps." The built design
> separates those: the dial controls *exposure*, and strategy choice controls *style*. That
> change was made because day trading isn't the high-return end of a risk scale. For most
> retail traders it means more variance and lower returns after costs. **Decided** (Q5): the
> dial and the strategy stay independent. A level may *recommend* a strategy, but never chooses
> one.

### 6.8 Admin dashboard (Built)

- **Users & permissions:** summary tiles for users, users active this week (signed in within the
  last 7 days), backtests saved and suspended users (GLOSSARY.md); list users with join date, last
  sign-in and backtest count, marking the admin and each suspended user; toggle each permission
  per user. The admin row shows "all" and can't be edited.
- **Feature flags:** toggle globally; add, flip or remove per-user overrides; create and delete
  flags.
- **Audit log:** who did what to which target, when, and with what details, as plain text with
  users named by email.
- The page is labelled "Owner only". The Admin link appears only for the admin, and every
  `/admin` API call checks the admin role regardless.

### 6.9 Non-functional requirements

| Area | Requirement | Status |
|---|---|---|
| Performance | Typical backtests (monthly rebalance, ≤ 15 symbols, ~10 years) finish in under 1s. The worst case allowed (50 symbols, 30 years, daily rebalance) takes roughly 10–16s and runs inside the request. | Built (measured) |
| Data access | Supabase's auto-generated REST API exposes none of the app's tables: row-level security is on with no policies, and grants are revoked from the public roles. A test proves this. | Built |
| Data accuracy | The nightly price sync re-downloads each symbol's full adjusted history, because dividends and splits rewrite past adjusted prices. | Built |
| Accessibility | Chart colors validated for colorblind separation and contrast in light and dark mode; every chart has a table view or equivalent; identity never relies on color alone. | Built |
| Mobile | The layout works at phone width with no sideways scrolling. | Built (checked at 390px) |
| Appearance | System, Light and Dark themes; System follows the device's setting. The choice is kept in the browser, not the account. Fonts ship with the app, so no page requests anything from a third party. | Built (#135) |
| Privacy | Users see only their own backtests; another user's backtest returns 404, not 403, so IDs can't be probed. | Built |
| Disclaimers | Every page states simulated money only, and that past performance doesn't predict future results. | Built |

### 6.10 Known Phase 1 limitations

- **Price history starts around 2016** (Alpaca's free data). There's no 2008 crash or dot-com
  bust, so strategies are tested on one mostly-rising decade. Results say so (Q6), and the
  history gate (§7, P11) stops a strategy reaching paper trading until it has been tested
  through both.
- **Daily bars only.** No intraday data, so no day trading.
- **Overfitting isn't detected.** Tuning parameters or picking symbols and weights with hindsight
  can flatter a backtest. The mix editor warns about picking past winners. A holdout (§6.4) lets
  the user compare performance on later dates with the period used to choose the mix. If those
  later results also influenced the choice, the holdout is no longer an independent check.
- **No rate limiting** on the backtest endpoint.

---

## 7. Phase 2: Autonomous paper portfolios (Draft)

The first step that delivers the "works without your effort" promise, still with simulated
money. It runs on end-of-day data: each trading day's closing prices drive the decisions, and
orders fill at the next day's open, exactly as in a backtest. It needs no real-time data.

| ID | Requirement | Status |
|---|---|---|
| P1 | A user creates a portfolio: name, simulated deposit, strategy plus parameters, risk level. | Decided |
| P2 | A scheduled job runs every trading day. It checks the market calendar (holidays, early closes) and does nothing on non-trading days; it does not rely on cron alone. | Decided |
| P3 | The job uses exactly the same decision and fill logic as the backtester, so paper results and backtests are comparable. | Proposed |
| P4 | Every simulated order, fill and resulting position is recorded. Re-running the job for the same day must not create duplicate trades. | Proposed |
| P5 | The user sees current value, performance since creation against the benchmark, holdings and trade history. | Proposed |
| P6 | The user can pause, resume or close a portfolio, and cannot override individual trades. | Decided (Q3) |
| P7 | Simulated "deposits" and "withdrawals" after creation are allowed and handled so they don't distort performance figures. | Proposed |
| P8 | The admin can see every portfolio and disable the job globally with a feature flag (`paper_portfolios`), acting as a kill switch. | Proposed |
| P9 | Notifications (e.g. weekly summary email) | Open; depends on email setup |
| P10 | Data-gap handling: if prices didn't update, the job skips the day and records why. | Proposed |
| P11 | **History gate:** a strategy can't be used in a paper portfolio until it has been backtested over history that includes the 2000–02 and 2008–09 bear markets. Longer history (Sharadar Full History prices, about $299/yr, from late 1997) is bought only when a strategy is up for promotion; its data is deleted within 30 days of the subscription ending, and the backtest results are kept. | Decided (Q6) |

## 8. Phases 3 and 4 (Outline)

### Phase 3: Intraday data and strategies

- Comes after Phase 2 has run unattended (Q22). **Backtesting** intraday strategies may start
  earlier, because it needs no paid data.
- **Data, all free** (Q23):
  - Backtests use Alpaca Basic's consolidated historical minute bars (7+ years); the 15-minute
    delay on the latest consolidated data never matters for a backtest.
  - Intraday paper trading uses Alpaca Basic's free real-time IEX stream (one exchange, up to
    30 symbols).
  - Alpaca Algo Trader Plus (about $99/mo, real-time from all US exchanges) is reconsidered only
    if IEX-only data proves misleading for a strategy that has otherwise earned trust.
- A separate storage strategy for the much larger volume of minute data.
- A simulator with intraday fills and more realistic slippage for small caps.
- Intraday margin constraints, if margin accounts are ever simulated. FINRA replaced the
  pattern-day-trader rule ($25,000 minimum) with risk-based intraday margin on 2026-06-04, but
  brokers may phase the change in until 2027-10-20, so check what Alpaca applies.

### Phase 4: Real money, owner only

- Trades the owner's own Alpaca account through Alpaca's trading API. Paper and live share an
  API, so this is mostly configuration plus safety work.
- Gated by the `live_trading` flag, **and** restricted in code to the owner's account.
- Required safety features:
  - a kill switch;
  - per-order and per-day notional limits;
  - a dry-run mode that shows intended orders before enabling execution;
  - reconciliation of local positions against the broker every day;
  - alerts on any failure.
- Broker API keys stored as secrets, never in a database table.
- **Out of scope permanently:** trading anyone else's real money.

---

## 9. Success metrics

This is a personal project, so success is mostly "the tool is trustworthy and teaches the owner
something". All of these are **Proposed**.

| Phase | Metric | Target |
|---|---|---|
| 1 | Correctness checks pass in CI: no look-ahead, cost application, metric math | 100%, every push |
| 1 | The owner can answer "does strategy X beat SPY after costs, risk-adjusted, from 2016 to today?" in under a minute | Yes |
| 1 | Backtest of a monthly strategy on a preset universe | < 2s |
| 2 | Paper portfolios run unattended | 60 consecutive trading days with no manual fixes |
| 2 | Agreement between a paper portfolio and a backtest of the same period | Within 0.5% of ending value |
| 4 (gate) | Phase 2 metrics met **and** a written risk review before any real order is placed | Required |

## 10. Compliance and legal constraints

This isn't legal advice. These constraints come from the planning discussions and shape the
non-goals.

| Topic | Constraint |
|---|---|
| Investment advice | Automatically managing other people's money is investment-adviser activity. Real money stays owner-only (Phase 4). |
| Naming | Avoid "broker", "fund" and "savings" in branding. They imply a registered broker-dealer, a pooled fund or principal protection. "TirelessInvest" avoids all three. |
| Marketing claims | No promised returns. No "AI" claims. "Autonomous" and "effortless" language must sit next to clear risk statements. |
| Market data licensing | **Alpaca:** its Terms & Conditions limit Content, market data included, to personal, non-commercial use, and require **30 days' advance written notice** before making it available to others through your own application. Hence the notice before the first invitation (A8). **Sharadar** (only for the history gate, P11): personal use only, no access for others, and data deleted within 30 days of the subscription ending. The API exposes derived results only, never raw prices; any future raw price view is admin-only under every plan (Q16). |
| Pattern day trading | Relevant only for Phase 3/4 margin accounts. FINRA replaced the rule with risk-based intraday margin on 2026-06-04; brokers may phase it in until 2027-10-20. |

## 11. Product decisions

The owner settled the open product questions on 2026-11-10. Each answer is reflected in the
sections it changes; this table is the record. No product questions remain open. Individual
requirements can still be marked **Open** where a detail waits on something else (P9 waits on
email setup). Numbers follow the decision session's question log; the gaps were follow-up
questions, folded into the rows they refine.

| # | Question | Decision |
|---|---|---|
| Q1 | **What does success mean?** | Beating buy-and-hold SPY after costs on a **risk-adjusted** basis, not maximum profit. The verdict is decided by Sharpe against SPY's Sharpe; the CAGR difference stays in the sentence as context (§6.4). |
| Q2 | **Can the public sign up?** | No. Public sign-up is closed (A8, built in #24) and stays invite-only until Phase 2's unattended-run metric is met (§9). The owner invites through Supabase, after reviewing existing accounts and giving Alpaca 30 days' notice. Whether to open sign-up is deferred until then. |
| Q3 | **Can Phase 2 users override individual trades?** | No. Pause, resume and close only (P6). |
| Q4 | **What does a risk level promise?** | Only its mechanics (per-symbol cap, volatility target, cash floor), stated as not a loss limit. The dial is 1–10, default 5 (§6.7). |
| Q5 | **Should the dial choose the strategy?** | No. They stay independent; a level may recommend a strategy but never selects one. |
| Q6 | **Is 2016+ history enough?** | Not for trusting a strategy. Results state their 2016+ window, and the history gate (P11) requires testing through 2000–02 and 2008–09 before paper trading. Alpaca Basic stays the only data source until then; Sharadar is bought only for the gate. |
| Q7 | **Should the product guard against overfitting?** | Yes: no parameter optimiser, ever, and an optional holdout period as a later Phase 1 item. |
| Q8 | **Account deletion and retention?** | Self-serve deletion in the MVP: immediate, removes all the user's data, keeps an anonymised audit trail (A7). |
| Q16 | **Can invited users see raw prices?** | No. Invited users see derived results; any raw price view, if ever built, is admin-only under every data licence (§10). |
| Q22 | **Where does day trading sit?** | After Phase 2, as planned (Phase 3). Intraday backtesting may start earlier. |
| Q23 | **Live data?** | No paid live data. Intraday paper trading will use free real-time IEX data; full real-time data ($99/mo) is reconsidered only if IEX-only data proves insufficient (§8). |

## 12. Glossary

| Term | Meaning |
|---|---|
| Backtest | Running a strategy on historical prices as if it had been live |
| Benchmark | What a strategy is compared against; here, buy-and-hold SPY |
| CAGR | Compound annual growth rate: the steady yearly return that gives the same end result |
| Data window | The period a backtest actually had price data for, stated on every result, with a notice when it spans neither long bear market |
| Derived results | What is computed from prices: equity curves, returns, statistics, trades. Distinct from the raw prices themselves |
| Drawdown | Fall from the previous peak value |
| End-of-day data | Daily price bars, available after each day's close. What backtests and paper portfolios run on; not real-time data |
| History gate | The rule that a strategy must be backtested through the 2000–02 and 2008–09 bear markets before it can run in a paper portfolio |
| Holdout | The most recent N years of a backtest, kept out of the in-sample period and reported separately, to expose results that only hold where a strategy was tuned |
| Invited user | Someone the owner has invited; the only way to get an account |
| Real-time data | Prices as trades happen. Only intraday trading needs it |
| Risk dial | The control that sets how much money a strategy may expose |
| Risk level | A setting on the risk dial, 1–10. It caps exposure; it is not a loss limit |
| Sharpe ratio | Return per unit of volatility; higher is better |
| Slippage | The gap between the quoted price and the price you actually get |
| Survivorship bias | Testing only on things that survived, which flatters results |
| Look-ahead bias | A backtest using information that wasn't available at the time |
| Paper trading | Trading with simulated money on real, current market prices (end-of-day prices in Phase 2) |
| Verdict | The result's headline sentence. A strategy is *better risk-adjusted* than SPY when its Sharpe ratio is higher than SPY's over the same dates, after costs; the sentence gives the CAGR difference as context |
| bps | Basis points; 1 bp = 0.01% |
