// A backtest's result (#142), after the Result boards: the verdict over the charts, and beside
// them the data-window notice with every warning, the full metrics table, the holdout, and the
// holdings. On a phone, one column: headline tiles, one chart at a time, the metrics folded away.
import { useMemo, useState } from "react";
import { money, num, pct, riskAdjustedLabel } from "../lib/format";
import {
  holdingBars,
  holdoutSummary,
  kpiTiles,
  metricRows,
  type Tone,
} from "../lib/resultView";
import { OLD_SCORING_HINT } from "../lib/runLabel";
import type { HoldoutSection, Report } from "../lib/types";
import {
  GrowthPanel,
  MonthlyReturns,
  PhoneChartPanel,
  PhoneMonthlyReturns,
  RollingPanel,
  Segmented,
} from "./Charts";
import { WarningIcon } from "./icons";
import { Badge, LeverageBadge } from "./RunBadges";
import { useIsPhone } from "./useIsPhone";

const TONE_CLASS: Record<Tone, string> = { better: "edge-up", worse: "edge-down", neutral: "sec" };

/** The verdict as a pill: a biased run keeps it here, beside the bias warning, and so does a run
 *  with old scoring, beside its label. */
function VerdictPill({ report }: { report: Report }) {
  const v = report.verdict;
  // The kinds History's badge uses (runLabel.ts), less the unranked ones: here the verdict stays.
  const kind = !v.comparable ? "not_comparable" : v.better_risk_adjusted ? "better" : "worse";
  const label = riskAdjustedLabel(v);
  return (
    <span className={`verdict-badge ${kind}`}>
      {label[0].toUpperCase() + label.slice(1)}
      {v.comparable && ` · Sharpe ${num(v.sharpe)} vs ${num(v.benchmark_sharpe)}`}
    </span>
  );
}

/** "$10,000 became $17,889, 2.0% a year behind SPY's $21,805, with 6.8% volatility against
 *  13.8%." Worded from the verdict, which the API derives for reports saved before it existed. */
function Headline({ report, oldScoring, leveraged }: ResultProps) {
  const s = report.summary;
  const b = report.benchmark.summary;
  const bench = report.benchmark.symbol;
  const diff = report.verdict.cagr_difference;
  return (
    <>
      <span className="run-badges">
        <VerdictPill report={report} />
        {oldScoring && <Badge kind="old_scoring" />}
        <LeverageBadge leveraged={leveraged} />
      </span>
      {oldScoring && <p className="small sec old-scoring-note">{OLD_SCORING_HINT}</p>}
      <p className="verdict">
        {money(s.start_value)} became <span className="mono strategy-value">{money(s.end_value)}</span>
        {diff == null ? (
          <>, against {bench}'s </>
        ) : (
          <>, {pct(Math.abs(diff))} a year {diff >= 0 ? "ahead of" : "behind"} {bench}'s </>
        )}
        <span className="mono benchmark-value">{money(b.end_value)}</span>, with{" "}
        {pct(s.volatility)} volatility against {pct(b.volatility)}
        {report.verdict.comparable
          ? "."
          : oldScoring
            ? ". No risk-adjusted comparison is possible: a Sharpe ratio is undefined when a return series has no volatility."
            : ". No risk-adjusted comparison is possible: a Sharpe ratio is undefined when a return never strays from the T-bill rate."}
      </p>
    </>
  );
}

/** The tested period's notice, and every warning the run raised, together. */
function Notices({ report }: { report: Report }) {
  const w = report.data_window;
  const notes = [...(w.notice ? [w.notice] : []), ...report.warnings];
  if (notes.length === 0)
    return <p className="small sec data-window">Tested {w.first_date} to {w.last_date}.</p>;
  return (
    <div className="warning notices" role="note">
      <WarningIcon size={18} />
      <div>
        {!w.notice && <p>Tested {w.first_date} to {w.last_date}.</p>}
        {notes.map((n) => <p key={n}>{n}</p>)}
      </div>
    </div>
  );
}

function MetricsTable({ report }: { report: Report }) {
  const rows = useMemo(() => metricRows(report), [report]);
  return (
    <table className="table metrics">
      <thead>
        <tr><th>Metric</th><th className="num">Strategy</th>
          <th className="num">{report.benchmark.symbol}</th><th className="num">Δ</th></tr>
      </thead>
      <tbody>
        {rows.map((m) => (
          <tr key={m.label}>
            <td>{m.label}</td>
            <td className="num">{m.strategy}</td>
            <td className="num sec">{m.benchmark}</td>
            <td className={`num ${TONE_CLASS[m.tone]}`}>{m.delta}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function KpiTiles({ report }: { report: Report }) {
  return (
    <div className="kpi-tiles">
      {kpiTiles(report).map((k) => (
        <div key={k.label} className="tile">
          <div className="tile-label">{k.label}</div>
          <div className="tile-value">{k.value}</div>
          <div className="tile-compare">
            {report.benchmark.symbol} {k.benchmark}
            {k.word && <> · <span className={`strong ${TONE_CLASS[k.tone]}`}>{k.word}</span></>}
          </div>
        </div>
      ))}
    </div>
  );
}

const SECTION_ROWS: { label: string; key: string; format: (v: number | null) => string }[] = [
  { label: "Annual return (CAGR)", key: "cagr", format: (v) => pct(v) },
  { label: "Sharpe ratio", key: "sharpe", format: (v) => num(v) },
  { label: "Worst drawdown", key: "max_drawdown", format: (v) => pct(v) },
  { label: "Volatility", key: "volatility", format: (v) => pct(v) },
];

function SectionTile({ label, section, bench, held }: {
  label: string;
  section: HoldoutSection;
  bench: string;
  held?: boolean;
}) {
  return (
    <div className={`holdout-tile${held ? " held" : ""}`}>
      <span className="small">{label} {section.first_date.slice(0, 4)} → {section.last_date.slice(0, 4)}</span>
      <span className="mono tile-value">{num(section.verdict.sharpe)}</span>
      <span className="small sec">Sharpe · {bench} {num(section.verdict.benchmark_sharpe)}</span>
    </div>
  );
}

/** The in-sample and holdout Sharpe side by side, a line on whether they agree, and every
 *  figure of both on request. */
function HoldoutPanel({ report }: { report: Report }) {
  const { in_sample: inSample, holdout } = report;
  if (!inSample || !holdout) return null;
  const bench = report.benchmark.symbol;
  const sections = [
    { label: "In-sample", section: inSample },
    { label: "Holdout", section: holdout },
  ];
  return (
    <section className="card stack">
      <span className="tile-label">In-sample vs holdout</span>
      <div className="holdout-tiles">
        <SectionTile label="In-sample" section={inSample} bench={bench} />
        <SectionTile label="Holdout" section={holdout} bench={bench} held />
      </div>
      <p className="small sec holdout-summary">{holdoutSummary(report)}</p>
      <details>
        <summary className="small">Every figure, both periods</summary>
        <p className="hint">
          One continuous run, split at {holdout.first_date}. The holdout starts from where the
          portfolio stood, not from a fresh deposit.
        </p>
        <div className="scroll-x">
          <table className="table">
            <thead>
              <tr><th />{sections.map(({ label }) => <th key={label} className="num">{label}</th>)}</tr>
            </thead>
            <tbody>
              <tr>
                <td>Against {bench}</td>
                {sections.map(({ label, section }) => (
                  <td key={label} className="num">{riskAdjustedLabel(section.verdict)}</td>
                ))}
              </tr>
              {SECTION_ROWS.map((row) => (
                <tr key={row.key}>
                  <td>{row.label}</td>
                  {sections.map(({ label, section }) => (
                    <td key={label} className="num">
                      {row.format(section.summary[row.key])}{" "}
                      <span className="muted">{bench} {row.format(section.benchmark.summary[row.key])}</span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}

/** Holdings as weight bars, with their shares and value a tap away. */
function HoldingsPanel({ report }: { report: Report }) {
  const [view, setView] = useState<"bars" | "table">("bars");
  const rows = useMemo(() => holdingBars(report), [report]);
  return (
    <section className="card stack">
      <div className="card-head">
        <span className="tile-label">Holdings at end</span>
        <Segmented label="Holdings view" value={view} onChange={setView}
          options={[{ value: "bars", label: "Weights" }, { value: "table", label: "Shares & value" }]} />
      </div>
      {view === "bars" ? (
        <ul className="holding-bars">
          {rows.map((h) => (
            <li key={h.symbol}>
              <span className={h.shares == null ? "" : "mono strong"}>{h.symbol}</span>
              <span className="bar-track" aria-hidden>
                <span className={`bar${h.shares == null ? " cash" : ""}`}
                  style={{ width: `${(h.bar * 100).toFixed(1)}%` }} />
              </span>
              <span className="mono sec">{pct(h.weight, 0)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="scroll-x">
          <table className="table">
            <thead>
              <tr><th>Symbol</th><th className="num">Shares</th><th className="num">Value</th>
                <th className="num">Weight</th></tr>
            </thead>
            <tbody>
              {rows.map((h) => (
                <tr key={h.symbol}>
                  <td className={h.shares == null ? "" : "mono"}>{h.symbol}</td>
                  <td className="num">{h.shares == null ? "" : num(h.shares, 3)}</td>
                  <td className="num">{money(h.value)}</td>
                  <td className="num">{pct(h.weight)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Trades({ report }: { report: Report }) {
  return (
    <details className="card">
      <summary>
        Trades ({report.trades_truncated ? `last ${report.trades.length}` : report.trades.length})
      </summary>
      <div className="scroll-y scroll-x">
        <table className="table">
          <thead>
            <tr><th>Date</th><th>Side</th><th>Symbol</th><th className="num">Shares</th>
              <th className="num">Price</th><th className="num">Amount</th><th>Note</th></tr>
          </thead>
          <tbody>
            {[...report.trades].reverse().map((t, i) => (
              <tr key={i}>
                <td className="mono">{t.date}</td><td>{t.side}</td><td className="mono">{t.symbol}</td>
                <td className="num">{num(t.shares, 3)}</td>
                <td className="num">{money(t.price, true)}</td>
                <td className="num">{money(t.notional, true)}</td>
                <td className="muted">{t.reason === "delisted" ? "data ended" : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

interface ResultProps {
  report: Report;
  oldScoring: boolean;
  leveraged?: boolean;
}

export function Results(props: ResultProps) {
  const { report } = props;
  const phone = useIsPhone();
  if (phone)
    return (
      <div className="result phone">
        <section className="card headline">
          <Headline {...props} />
        </section>
        <Notices report={report} />
        <PhoneChartPanel report={report} />
        <KpiTiles report={report} />
        <HoldoutPanel report={report} />
        <RollingPanel report={report} />
        <PhoneMonthlyReturns report={report} />
        <HoldingsPanel report={report} />
        <details className="card">
          <summary>All metrics</summary>
          <MetricsTable report={report} />
        </details>
        <Trades report={report} />
      </div>
    );
  // The notices have a grid area of their own, so that when the result is too narrow for two
  // columns they move above the charts, still beside the verdict (styles.css).
  return (
    <div className="result">
      <div className="result-columns">
        <div className="result-main">
          <GrowthPanel report={report}
            headline={<Headline {...props} />} />
          <RollingPanel report={report} />
          <MonthlyReturns report={report} />
        </div>
        <div className="result-notices"><Notices report={report} /></div>
        <aside className="result-aside">
          <section className="card"><MetricsTable report={report} /></section>
          <HoldoutPanel report={report} />
          <HoldingsPanel report={report} />
        </aside>
      </div>
      <Trades report={report} />
    </div>
  );
}
