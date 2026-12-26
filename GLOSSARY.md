# TirelessInvest

A personal tool for backtesting and, later, running investment strategies. This glossary fixes the
words the project uses for itself; how anything is built belongs in the other docs.

## Language

### Judging strategies

**Sharpe edge**:
A backtest's Sharpe ratio minus its benchmark's, both measured over the backtest's own data window
for the whole period, on the return above T-bills. A backtest is better risk-adjusted exactly when
its Sharpe edge is above zero. Compare re-measures each backtest over only the dates all of its
backtests share, so a Sharpe edge there is over those dates and can differ from the backtest's own.
_Avoid_: Sharpe vs SPY, Sharpe delta, alpha, best vs SPY

**Ranked**:
Placed in an ordering of backtests by Sharpe edge. A backtest on a survivorship-biased universe is
never ranked; it may be shown beside the ranking, labelled as biased. Nor is one with old scoring,
labelled as such. A backtest on a custom symbol list is ranked, labelled as custom. A backtest with
no Sharpe edge, because a Sharpe ratio is undefined, is not ranked either.
_Avoid_: scored, leaderboard position

**Old scoring**:
How a backtest was measured before uninvested cash earned the T-bill rate and the Sharpe ratio
counted only the return above it. A backtest with old scoring keeps its figures and its own verdict,
but its Sharpe edge isn't comparable with a newer one's, so it is never ranked and never counted as
better or worse. Running it again gives a new backtest that can be ranked.
_Avoid_: legacy run, outdated, cash at 0%

### People

**Suspended user**:
An invited user who holds no permissions. Suspension is nothing more than that; restoring a
permission ends it.
_Avoid_: banned, disabled, deactivated

### Releasing

**Version**:
The single `vX.Y.Z` number that names the whole product (API, web app and database schema
together) at one point on `main`.
_Avoid_: API version, web version, build number

**Release**:
A merge to `main`. Every release mints the next version and goes to production.
_Avoid_: cut, drop, deploy (a deploy is one step of a release)

**Breaking change**:
A result computed differently, or a feature removed. It raises the major version. A new look,
layout or navigation is not one. A change to the API or the schema alone is not one, because
they always ship together with the web app.
_Avoid_: API break, schema break
