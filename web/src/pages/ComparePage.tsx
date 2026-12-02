// Compare (#147): two to four saved backtests re-measured by the API over the dates they all share.
// The runs live in the URL (`/compare?ids=…`, compareUrl.ts), so a comparison survives a reload
// and can be bookmarked. Ranked runs come first, by Sharpe edge; biased runs are labelled and come
// last, as the API orders them.
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { BENCHMARK_STYLE, ComparePanel, LineKey, RUN_STYLES } from "../components/CompareCharts";
import { CloseIcon, WarningIcon } from "../components/icons";
import { useIsPhone } from "../components/useIsPhone";
import { api, ApiError } from "../lib/api";
import {
  historyCompareLink,
  MAX_COMPARED,
  MIN_COMPARED,
  parseCompareIds,
  removeRun,
} from "../lib/compareUrl";
import { compareMetricRows, rankLabels, settingRows } from "../lib/compareView";
import type { Tone } from "../lib/resultView";
import { labelRun } from "../lib/runLabel";
import type { BacktestRecord, Catalog, Comparison, ComparedRun } from "../lib/types";

const TONE_CLASS: Record<Tone, string> = { better: "edge-up", worse: "edge-down", neutral: "" };

const comparePath = (ids: string[]) =>
  `/backtests/compare?${ids.map((id) => `ids=${encodeURIComponent(id)}`).join("&")}`;

const strategyName = (key: string, catalog: Catalog | undefined) =>
  catalog?.strategies.find((s) => s.key === key)?.label ?? key;

function Chip({ name, index, note, onRemove }: {
  name: string;
  index: number;
  note?: string | null;
  onRemove: () => void;
}) {
  return (
    <li className="pill compare-chip">
      {index < RUN_STYLES.length && <LineKey style={RUN_STYLES[index]} width={16} />}
      <span>{name}</span>
      {note && <span className="compare-chip-note">{note}</span>}
      <button type="button" className="chip-remove" onClick={onRemove}
        aria-label={`Remove ${name} from the comparison`}>
        <CloseIcon size={14} />
      </button>
    </li>
  );
}

function Header({ ids, chips }: { ids: string[]; chips: ReactNode }) {
  return (
    <section className="result-header compare-header">
      <div className="result-title">
        {/* On a phone the top bar's h1 already says Compare. */}
        <h2 className="desktop-only">Compare</h2>
        <p className="sec compare-intro">
          Put up to four saved backtests side by side over the dates they share.
        </p>
      </div>
      <div className="compare-runs">
        {chips}
        {ids.length < MAX_COMPARED && (
          <Link to={historyCompareLink(ids)} className="add-from-history">+ Add from History</Link>
        )}
      </div>
    </section>
  );
}

function MetricsPanel({ comparison, names }: { comparison: Comparison; names: string[] }) {
  const bench = comparison.benchmark!;
  const ranks = rankLabels(comparison.runs);
  const rows = compareMetricRows(comparison);
  return (
    <section className="card compare-metrics" aria-label="Side-by-side metrics">
      <span className="tile-label">Side-by-side metrics · over the shared dates</span>
      <div className="scroll-x">
        <table className="table metrics">
          <thead>
            <tr>
              <th>Metric</th>
              {comparison.runs.map((r, i) => (
                <th key={r.id} className="num">
                  <span className="compare-col">
                    <LineKey style={RUN_STYLES[i]} width={16} />
                    {ranks[i] && `${ranks[i]} `}{names[i]}
                  </span>
                </th>
              ))}
              <th className="num">
                <span className="compare-col"><LineKey style={BENCHMARK_STYLE} width={16} />{bench.symbol}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Verdict</td>
              {comparison.runs.map((r) => {
                const { badge } = labelRun({ verdict: r.verdict!, biased: r.biased, custom: r.custom });
                return (
                  <td key={r.id} className="num">
                    <span className={`verdict-badge ${badge.kind}`}>{badge.text}</span>
                  </td>
                );
              })}
              <td />
            </tr>
            {rows.map((m) => (
              <tr key={m.label}>
                <td>{m.label}</td>
                {m.runs.map((cell, i) => (
                  <td key={comparison.runs[i].id} className={`num ${TONE_CLASS[cell.tone]}`}>
                    {cell.text}
                  </td>
                ))}
                <td className="num sec">{m.benchmark}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint">
        Sharpe edge is a run's Sharpe less {bench.symbol}'s, both over the shared dates. Only
        ranked runs are numbered: biased runs are shown but never ranked, and a run with no Sharpe
        can't be ranked either.
      </p>
    </section>
  );
}

function SettingsPanel({ runs, names, catalog }: {
  runs: ComparedRun[];
  names: string[];
  catalog: Catalog | undefined;
}) {
  const rows = settingRows(runs, catalog);
  return (
    <section className="card" aria-label="Settings">
      <div className="card-head">
        <span className="tile-label">Settings · what differs</span>
        <span className="small sec">Rows that differ are marked</span>
      </div>
      <div className="scroll-x">
        <table className="table compare-settings">
          <thead>
            <tr>
              <th>Setting</th>
              {runs.map((r, i) => (
                <th key={r.id}>
                  <span className="compare-col"><LineKey style={RUN_STYLES[i]} width={16} />{names[i]}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label} className={row.differs ? "differs" : undefined}>
                <td>
                  {row.label}
                  {row.differs && <span className="differs-mark"> · differs</span>}
                </td>
                {row.values.map((v, i) => <td key={i} className={row.differs ? "" : "sec"}>{v}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function SharedWindowNote({ comparison }: { comparison: Comparison }) {
  const w = comparison.shared_window!;
  const days = comparison.dates.length.toLocaleString("en-US");
  const text = `Measured over the ${days} trading days from ${w.first_date} to ${w.last_date} that every run shares, so these figures differ from each run's own result page.`;
  if (!w.notice) return <p className="small sec compare-note">{text}</p>;
  return (
    <div className="warning notices" role="note">
      <WarningIcon size={18} />
      <div><p>{text}</p><p>{w.notice}</p></div>
    </div>
  );
}

function NoSharedDates({ runs, names }: { runs: ComparedRun[]; names: string[] }) {
  return (
    <section className="card empty">
      <h3>These runs share no dates.</h3>
      <p className="sec">
        A fair comparison needs dates every run covers. Each run's own period:
      </p>
      <ul className="compare-windows">
        {runs.map((r, i) => (
          <li key={r.id}>
            <strong>{names[i]}</strong>{" "}
            <span className="mono">{r.window.first_date} → {r.window.last_date}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A chip for a run the page has no comparison for (one run alone, or a comparison the API
 *  refused), named from the run itself; a run that is gone says so, and its × removes it. */
function RunIdChip({ id, index, catalog, onRemove }: {
  id: string;
  index: number;
  catalog: Catalog | undefined;
  onRemove: () => void;
}) {
  const run = useQuery({
    queryKey: ["backtests", id],
    queryFn: () => api<BacktestRecord>(`/backtests/${id}`),
    retry: false,
  });
  const name = run.data
    ? run.data.name || strategyName(run.data.report.config.strategy, catalog)
    : `Run ${index + 1}`;
  const note = run.error ? (run.error instanceof ApiError && run.error.status === 404 ? "Not found" : "Couldn't load") : null;
  return <Chip name={name} index={index} note={note} onRemove={onRemove} />;
}

function RunIdChips({ ids, catalog, onRemove }: {
  ids: string[];
  catalog: Catalog | undefined;
  onRemove: (id: string) => void;
}) {
  return (
    <ul className="pills" aria-label="Runs compared">
      {ids.map((id, i) => (
        <RunIdChip key={id} id={id} index={i} catalog={catalog} onRemove={() => onRemove(id)} />
      ))}
    </ul>
  );
}

export function ComparePage() {
  const [params, setParams] = useSearchParams();
  const ids = useMemo(() => parseCompareIds(params.get("ids")), [params]);
  const phone = useIsPhone();
  const catalog = useQuery({ queryKey: ["catalog"], queryFn: () => api<Catalog>("/catalog") });
  const comparison = useQuery({
    queryKey: ["backtests", "compare", ids],
    queryFn: () => api<Comparison>(comparePath(ids)),
    enabled: ids.length >= MIN_COMPARED,
  });

  const remove = (id: string) => {
    const next = removeRun(ids, id);
    setParams(next.length ? { ids: next.join(",") } : {});
  };

  if (ids.length === 0)
    return (
      <div className="compare-page">
        <Header ids={ids} chips={null} />
        <section className="card empty">
          <h3>Pick two or more runs in History, then choose Compare.</h3>
          <p className="sec">Up to four runs, measured over the dates they all share.</p>
          <Link to="/lab/history" className="button-link">Open History</Link>
        </section>
      </div>
    );

  if (ids.length < MIN_COMPARED)
    return (
      <div className="compare-page">
        <Header ids={ids} chips={<RunIdChips ids={ids} catalog={catalog.data} onRemove={remove} />} />
        <section className="card empty">
          <h3>Add one to three more runs to compare.</h3>
          <Link to={historyCompareLink(ids)} className="button-link">Add from History</Link>
        </section>
      </div>
    );

  const data = comparison.data;
  const names = data?.runs.map((r) => r.name || strategyName(r.strategy, catalog.data)) ?? [];
  const chips = data ? (
    <ul className="pills" aria-label="Runs compared">
      {data.runs.map((r, i) => {
        // The badge's text for a biased run; the custom label for a run on the user's own list.
        const { badge, customLabel } = labelRun({ verdict: r.verdict!, biased: r.biased, custom: r.custom });
        return (
          <Chip key={r.id} name={names[i]} index={i} onRemove={() => remove(r.id)}
            note={r.biased ? badge.text : customLabel} />
        );
      })}
    </ul>
  ) : comparison.error ? (
    <RunIdChips ids={ids} catalog={catalog.data} onRemove={remove} />
  ) : null;

  return (
    <div className="compare-page">
      <Header ids={ids} chips={chips} />
      {comparison.isLoading ? (
        <p className="muted">Loading…</p>
      ) : comparison.error ? (
        <section className="card empty">
          <p className="error">{comparison.error.message}</p>
          <p className="sec">
            A run may have been deleted: remove it with its ×, or pick the runs again in History.
          </p>
          <Link to="/lab/history" className="button-link">Open History</Link>
        </section>
      ) : !data!.shared_window ? (
        <NoSharedDates runs={data!.runs} names={names} />
      ) : (
        <>
          <SharedWindowNote comparison={data!} />
          <div className={`compare-columns${data!.runs.length > 2 ? " stacked" : ""}`}>
            <ComparePanel comparison={data!} names={names} phone={phone} />
            <MetricsPanel comparison={data!} names={names} />
          </div>
          <SettingsPanel runs={data!.runs} names={names} catalog={catalog.data} />
        </>
      )}
    </div>
  );
}
