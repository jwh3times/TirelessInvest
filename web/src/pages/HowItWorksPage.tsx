// How it works (#150): the rules behind every number a backtest shows, in plain words. The design
// has no board for it, so it takes the Account page's narrow column of panels. Static, and kept
// in step with PRD §6.4 (running a backtest) and §6.7 (the risk dial); the dial's own table lives
// on Research, from the live catalogue.
import type { ReactNode } from "react";
import { Link } from "react-router-dom";

interface Rule {
  id: string;
  title: string;
  /** Its label in the contents row. */
  short: string;
  body: ReactNode;
}

const RULES: Rule[] = [
  {
    id: "mixes",
    short: "Mixes",
    title: "Choose how much to hold in each symbol",
    body: (
      <>
        <p>
          In <Link to="/lab?strategy=fixed_weights&universe=mix">Fixed allocation</Link>, choose
          Mix and enter a positive percentage for each of up to 50 different symbols. With 60% in
          QQQ and 30% in GLD, the other 10% stays in cash and earns the T-bill rate. The total
          cannot exceed 100%. Symbols outside the unbiased presets need custom symbol permission.
          With a preset or custom list, Fixed allocation gives each symbol an equal share.
        </p>
        <p>
          Try a quarterly mix of 60% SPY and 40% TLT, 60% QQQ and 40% gold (GLD), or
          80% SPY and 20% gold. Each starts at level 10 with two years held out. We chose
          them with hindsight, and our prices start in a period that suited them. Overview
          counts all ranked runs because the more ideas you try, the more likely luck
          explains the winner.
        </p>
        <p>
          <strong>Leveraged</strong> means a mix or backtest includes a fund on our list that
          targets two or three times the daily move of an index, sector, commodity, bond or
          single stock, in either direction. That can amplify losses as well as gains. A fund
          targeting the opposite move at 1× gets no label. Our list can miss a fund. When we
          add one, earlier runs get the label too. Their rankings and verdicts stay the same.
        </p>
        <p>
          A mix starts at risk level 10 so the dial leaves your percentages alone. Prices move
          those shares over time. Fixed allocation brings them back toward your targets quarterly.
          You can change the schedule, lower the risk level or adjust the two-year holdout,
          which needs at least a year of earlier data.
        </p>
        <p>
          With <Link to="/lab?strategy=sma_trend&universe=mix">Trend following</Link>, tick
          the core you want to keep for this run. At each monthly check, each other symbol
          gets its share only if it closes above its own moving average. Otherwise, including
          when prices are missing, its share stays in cash earning the T-bill rate. The starter
          always holds 40% gold and checks QQQ monthly for the other 60% using 200 days.
          We chose it with hindsight to limit drops.
        </p>
        <p>
          Below level 10, the preview shows how much stays in each symbol and in cash. At level
          5, the 40% cap cuts QQQ from 60% to 40%. GLD stays at 30%, leaving 30% in cash.
          Levels 1 and 2 also reduce each capped amount by 10% and 5% respectively to keep a
          cash floor. The volatility target can reduce holdings further depending on market
          conditions that day.
        </p>
        <p>
          Choose Save mix and give it a name of up to 60 characters. Only you can see it.
          Pick it from Saved mixes to use it again. If you edit a row, a new run shows the
          weights instead of the name until you choose Save changes or Save as new.
          If your permissions change, you can still see why a mix is unavailable and delete it.
        </p>
        <p>
          Picking past winners can flatter a backtest. Each result keeps the name and holdings
          it ran with, even if you change, rename or delete the saved mix. Filter History by Mixes
          to find the result, or use Duplicate &amp; edit to start from its copy.
          Older runs with specific percentages open as unsaved mixes with the original risk,
          rebalancing and holdout settings. If a run held only cash, you need to choose a
          holding before you can run a mix.
        </p>
      </>
    ),
  },
  {
    id: "fills",
    short: "Decisions and fills",
    title: "Decisions on closing prices, filled at the next day's open",
    body: (
      <>
        <p>
          A strategy decides using closing prices up to and including the decision day, and
          nothing later. Its orders fill at the <strong>next trading day's open</strong>, so it
          never trades at a price it has already seen; a test checks this for every strategy.
        </p>
        <p>
          Prices are adjusted for splits and dividends, so a buy-and-hold return is a total
          return. Fractional shares are allowed. If a symbol's data ends, through a delisting or a
          merger, the position is sold at its last close rather than left frozen.
        </p>
      </>
    ),
  },
  {
    id: "costs",
    short: "Costs",
    title: "Costs",
    body: (
      <>
        <p>
          Every trade pays a fee and slippage: by default no fee and{" "}
          <span className="mono">5 bps</span> of slippage, both adjustable in the Lab. When cash
          runs short, buys are scaled down rather than borrowed for.
        </p>
        <p>
          Trades smaller than <span className="mono">0.5%</span> of the portfolio's value are
          skipped, so a rebalance doesn't churn for nothing; selling a position off entirely
          always goes through.
        </p>
      </>
    ),
  },
  {
    id: "cash",
    short: "Cash",
    title: "Cash earns the T-bill rate",
    body: (
      <>
        <p>
          Money a run keeps out of the market earns what short-term US government debt paid at the
          time: the US Treasury's 3-month yield. Each trading day uses the last yield published
          before it, so the run never knows a rate early, and the benchmark's cash follows the same
          rule. The metrics table shows the interest earned.
        </p>
        <p>
          The full rate is used, with nothing taken off. A broker may pay less on idle cash.
        </p>
      </>
    ),
  },
  {
    id: "benchmark",
    short: "Benchmark",
    title: "The benchmark",
    body: (
      <>
        <p>
          Every run is measured against a benchmark, <span className="mono">SPY</span> unless you
          pick another symbol in the Lab, bought and held with the same deposit, on the same dates
          and paying the same costs.
        </p>
        <p>
          The verdict is decided risk-adjusted: by the strategy's Sharpe ratio against the
          benchmark's over the same dates, after costs. The sentence still gives the difference
          in yearly growth and both volatilities as context.
        </p>
        <p>
          A Sharpe ratio measures the return <strong>above T-bills</strong> against how much it
          varies, so a portfolio gets no credit for being calm by sitting in cash. Sortino and alpha
          measure the return above T-bills too. A portfolio that does exactly as T-bills do has no
          Sharpe ratio, and the result says no risk-adjusted comparison is possible.
        </p>
        <p>
          Backtests saved before these rules are labelled <strong>Old scoring</strong>: in them, cash
          earned 0% and Sharpe ignored T-bills. They keep their results but are never ranked. Run one
          again to rank it.
        </p>
      </>
    ),
  },
  {
    id: "data-window",
    short: "Data window",
    title: "The data window",
    body: (
      <>
        <p>
          Every result states its data window: the first and last dates it had prices for. When
          that window spans neither the 2000–02 nor the 2008–09 bear market in full, peak to
          trough, the result says so: a strategy that has never met a long bear market hasn't
          been tested against one.
        </p>
        <p>
          Enough extra history is loaded before the start date to cover a strategy's lookback, so
          it can act from the first day. Warnings above a result say when data starts later than
          asked, when a symbol starts trading after the start date, when there isn't enough
          history for the lookback, when a universe is survivorship-biased, and when the prices
          are synthetic rather than real.
        </p>
      </>
    ),
  },
  {
    id: "risk-dial",
    short: "Risk dial",
    title: "The risk dial",
    body: (
      <>
        <p>
          The dial runs from 1 to 10, default 5, and applies on top of any strategy. Each level
          caps how much of the portfolio one symbol may hold and sets a volatility target; the
          two most cautious levels also keep some cash aside. Level 10 has no target.
        </p>
        <p>
          The portfolio's volatility is estimated over the last 63 trading days; when it is above
          the target, every position is scaled down by the same proportion. The dial only caps
          exposure: it never moves freed-up weight to other symbols and never borrows.
        </p>
        <p>
          <strong>It is not a loss limit.</strong> A level promises only these mechanics. How deep
          a drawdown goes depends on the strategy and universe as much as the level, so each
          result shows its own worst drawdown next to the benchmark's.{" "}
          <Link to="/research?tab=risk">See every level on Research</Link>.
        </p>
      </>
    ),
  },
  {
    id: "holdout",
    short: "Holdout",
    title: "The holdout",
    body: (
      <>
        <p>
          A run can hold out its last whole years, one or more, before the end date. At least a
          year must stay in-sample, or the run is refused.
        </p>
        <p>
          The in-sample and held-out periods are reported side by side, each with its own metrics
          and its own risk-adjusted verdict against the benchmark. The run itself stays
          continuous: the holdout is measured from the portfolio's value at the last in-sample close. A strategy
          tuned on the in-sample years that still does well on years it never saw is more
          believable.
        </p>
      </>
    ),
  },
];

export function HowItWorksPage() {
  return (
    <div className="how">
      <div className="stack-tight">
        {/* On a phone the top bar's h1 already says How it works. */}
        <h1 className="desktop-only">How it works</h1>
        <p className="sec how-intro">
          The rules behind every number a backtest shows. Every run is simulated money only, and
          past performance in a backtest does not predict future results.
        </p>
      </div>
      <nav aria-label="On this page" className="how-contents">
        {RULES.map((r) => <a key={r.id} href={`#${r.id}`}>{r.short}</a>)}
      </nav>
      {RULES.map((r) => (
        <section key={r.id} id={r.id} className="card how-rule" aria-labelledby={`${r.id}-title`}>
          <h2 id={`${r.id}-title`}>{r.title}</h2>
          {r.body}
        </section>
      ))}
    </div>
  );
}
