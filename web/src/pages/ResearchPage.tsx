// Research (#145), after the Research board: what each strategy, universe and risk level does,
// from the live catalogue, with how the user's own runs with each strategy have gone, from the
// summary over all of their runs.
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { PageTabs, useTabParam } from "../components/PageTabs";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { lateStarters, paramChips, riskRows, strategyRecord, testLink } from "../lib/researchView";
import { TONE_CLASS } from "../lib/resultView";
import { OLD_SCORING_HINT, withLeverage } from "../lib/runLabel";
import type {
  Catalog,
  RankedRun,
  ResearchSummary,
  StrategyFigures,
  StrategyInfo,
  UniverseInfo,
} from "../lib/types";

const TABS = [
  { key: "strategies", label: "Strategies" },
  { key: "universes", label: "Universes" },
  { key: "risk", label: "Risk dial" },
] as const;

function StrategyCard({ strategy, figures, bestMix, pending, canRun }: {
  strategy: StrategyInfo;
  bestMix?: RankedRun;
  /** Absent when the user hasn't run the strategy. */
  figures: StrategyFigures | undefined;
  /** The summary hasn't loaded, so there are no figures to show yet. */
  pending: boolean;
  canRun: boolean;
}) {
  const record = strategyRecord(figures);
  const value = (text: string) => (pending ? "–" : text);
  const link = testLink(strategy, canRun);
  const chips = paramChips(strategy);
  return (
    <article className="card research-card">
      <div className="research-card-head">
        <div>
          <h2>{strategy.label}</h2>
          <span className="mono muted">default rebalance · {strategy.default_rebalance}</span>
        </div>
        {!link && <span className="pill pill-warn">Not enabled for you</span>}
      </div>
      <p className="sec">{strategy.description}</p>
      {chips.length > 0 && (
        <ul className="symbol-chips" aria-label="Parameters and their defaults">
          {chips.map((c) => <li key={c} className="sym">{c}</li>)}
        </ul>
      )}
      <dl className="research-figures">
        <div>
          <dt className="tile-label">Your runs</dt>
          <dd className="mono">{value(record.runs)}</dd>
        </div>
        <div>
          <dt className="tile-label">Best Sharpe edge</dt>
          <dd className={`mono ${TONE_CLASS[record.tone]}`}>{value(record.best)}</dd>
        </div>
        <div>
          <dt className="tile-label">Beat SPY</dt>
          <dd className="mono">{value(record.beat)}</dd>
        </div>
      </dl>
      <span className="small muted">Ranked runs only: never a survivorship-biased universe</span>
      {bestMix && <Link to={`/backtests/${bestMix.id}`}>
        {withLeverage(`Best ranked mix · ${bestMix.mix_label}`, bestMix.leveraged)}
      </Link>}
      {!pending && record.oldScoring && (
        <span className="small sec">{record.oldScoring} {OLD_SCORING_HINT}</span>
      )}
      {link && <Link to={link} className="secondary-link">Test this strategy →</Link>}
    </article>
  );
}

const BIAS_NOTE =
  "Survivorship-biased: picked with hindsight from today's largest companies, so its results " +
  "look better than anyone could have achieved. Runs on it are labelled on every result and " +
  "never ranked.";

function UniverseCard({ universe }: { universe: UniverseInfo }) {
  const biased = universe.survivorship_biased;
  const late = lateStarters(universe);
  return (
    <article className={`card research-card${biased ? " biased" : ""}`}>
      <div className="research-card-head">
        <h2>{universe.label}</h2>
        <span className="mono muted">
          {universe.symbols.length} symbol{universe.symbols.length === 1 ? "" : "s"}
        </span>
      </div>
      {biased && <span className="pill pill-warn research-bias-pill">Survivorship-biased · never ranked</span>}
      <p className="sec">{universe.description}</p>
      <ul className="symbol-chips" aria-label="Symbols">
        {universe.symbols.map((s) => <li key={s} className="sym">{s}</li>)}
      </ul>
      {late.length > 0 && (
        <p className="sec research-late">
          Starts later:{" "}
          <span className="mono">
            {late.map((l, i) => (
              <span key={l.symbol}>
                {i > 0 && ", "}
                <span className="research-late-item">{`${l.symbol} (${l.date})`}</span>
              </span>
            ))}
          </span>
        </p>
      )}
      {biased && <p className="research-note" role="note">{BIAS_NOTE}</p>}
    </article>
  );
}

function RiskDial({ catalog }: { catalog: Catalog }) {
  const rows = riskRows(catalog);
  const lookback = catalog.risk_levels[0]?.settings.vol_lookback_days;
  const defaultLevel = rows.find((r) => r.isDefault)?.level;
  return (
    <section className="card research-dial">
      <div>
        <h2>The risk dial</h2>
        <p className="sec">
          It caps exposure on top of any strategy. It never borrows, never moves freed-up weight
          elsewhere, and is not a loss limit.
        </p>
      </div>
      <div className="scroll-x">
        <table className="table">
          <thead>
            <tr>
              <th scope="col">Level</th>
              <th scope="col">Label</th>
              {/* Shorter headings on a phone, so the whole table fits its width. */}
              <th scope="col" className="num">
                <span className="desktop-only">Max per symbol</span>
                <span className="phone-only">Max</span>
              </th>
              <th scope="col" className="num">
                <span className="desktop-only">Volatility target</span>
                <span className="phone-only">Vol target</span>
              </th>
              <th scope="col" className="num">
                <span className="desktop-only">Always in cash</span>
                <span className="phone-only">Cash</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.level} className={r.isDefault ? "default-level" : undefined}>
                <td className="mono strong">
                  {r.level}
                  {r.isDefault && <span className="sr-only"> (default)</span>}
                </td>
                <td>{r.label}</td>
                <td className="num">{r.maxPerSymbol}</td>
                <td className="num">{r.volTarget}</td>
                <td className="num">{r.cash}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="sec small">
        {lookback != null &&
          `Volatility targeting looks at the last ${lookback} trading days and scales every position down when the estimate exceeds the target. `}
        {defaultLevel != null && `Level ${defaultLevel} is the default.`}
      </p>
    </section>
  );
}

export function ResearchPage() {
  const [tab, setTab] = useTabParam(TABS);
  // Without it the Lab refuses every run, so no strategy gets a Test link. The API checks it too.
  const canRun = useAuth().me?.permissions.includes("backtest:run") ?? false;
  const catalog = useQuery({ queryKey: ["catalog"], queryFn: () => api<Catalog>("/catalog") });
  // Under "backtests", so saving or deleting a run refetches it.
  const summary = useQuery({
    queryKey: ["backtests", "summary"],
    queryFn: () => api<ResearchSummary>("/backtests/summary"),
  });

  return (
    <div className="research">
      <section className="result-header">
        <div className="result-title">
          {/* On a phone the top bar's h1 already says Research. */}
          <h2 className="desktop-only">Research</h2>
          <p className="sec research-intro">
            What each strategy does, what each universe holds, and what the risk dial promises,
            with how your own runs have gone.
          </p>
        </div>
        <PageTabs id="research" label="Research sections" tabs={TABS} tab={tab} onPick={setTab} />
      </section>

      <div id="research-panel" role="tabpanel" aria-labelledby={`research-tab-${tab}`}>
        {catalog.isLoading ? (
          <p className="muted">Loading…</p>
        ) : catalog.error ? (
          <p className="error">{catalog.error.message}</p>
        ) : tab === "strategies" ? (
          <>
            {summary.error && (
              <p className="error research-summary-error">
                Couldn't load your runs: {summary.error.message}
              </p>
            )}
            <div className="research-grid">
              {catalog.data!.strategies.map((s) => (
                <StrategyCard key={s.key} strategy={s} figures={summary.data?.strategies[s.key]}
                  bestMix={summary.data?.ranking.find((r) => r.strategy === s.key && r.mix_label)}
                  pending={!summary.data} canRun={canRun} />
              ))}
            </div>
          </>
        ) : tab === "universes" ? (
          <div className="research-grid universes">
            {catalog.data!.universes.map((u) => <UniverseCard key={u.key} universe={u} />)}
          </div>
        ) : (
          <RiskDial catalog={catalog.data!} />
        )}
      </div>
    </div>
  );
}
