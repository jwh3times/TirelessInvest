// Overview (#146), the landing page, after the Overview and Phone Overview boards: Top runs (#148),
// the leaderboard, the research map, the risk dial, recent activity and the road to paper
// trading, from the summary over all of the user's runs and the live catalogue, under the status
// strip (#149) of how fresh and how long the stored prices are.
import { useQuery } from "@tanstack/react-query";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Segmented } from "../components/Charts";
import { TopRunsChart, TopRunsLegend, TopRunsTable } from "../components/CompareCharts";
import { useIsPhone } from "../components/useIsPhone";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { compareApiPath, MIN_COMPARED } from "../lib/compareUrl";
import {
  type Access,
  activity,
  comparedGrowth,
  dialNote,
  FULL_SHADE,
  leaderboard,
  type MapCell,
  mapStartColumn,
  oneRunGrowth,
  type ResearchMap,
  researchMap,
  type Road,
  riskBars,
  roadToPaperTrading,
  type TopRuns,
  topRuns,
} from "../lib/overviewView";
import { riskRows } from "../lib/researchView";
import { TONE_CLASS } from "../lib/resultView";
import { statusStrip, UNKNOWN_SYNC } from "../lib/statusView";
import type {
  BacktestRecord,
  Catalog,
  Comparison,
  PriceStatus,
  ResearchSummary,
} from "../lib/types";

/** How fresh and how long the stored prices are, above everything else. It adds to the page
 *  rather than holding it up, so it waits for `GET /status` without a placeholder; if that fails,
 *  it says the sync's status is unknown. */
function StatusStrip({ catalog, phone }: { catalog: Catalog; phone: boolean }) {
  const status = useQuery({ queryKey: ["status"], queryFn: () => api<PriceStatus>("/status") });
  if (!status.data && !status.error) return null;
  const view = status.data && statusStrip(status.data, catalog.universes, new Date());
  const sync = view?.sync ?? UNKNOWN_SYNC;
  const dot = <span className="status-dot" aria-hidden>●</span>;
  if (phone) {
    return (
      <div className="status-strip phone mono" role="status">
        <span className={`pill status-sync ${sync.tone}`}>{dot}{sync.short}</span>
        {view?.window && <span className="pill">{view.window.short}</span>}
        {view?.notice && (
          <span className="pill pill-warn" title={view.notice.title}>{view.notice.short}</span>
        )}
      </div>
    );
  }
  return (
    <div className="status-strip mono" role="status">
      <span className={`status-sync ${sync.tone}`}>{dot} {sync.text}</span>
      {view?.window && <span>{view.window.text}</span>}
      {view && <span>{view.universes}</span>}
      {view?.notice && <span className="warn" title={view.notice.title}>{view.notice.text}</span>}
    </div>
  );
}

/** Whether runs on survivorship-biased universes are shown beside the ranking. One switch serves
 *  the leaderboard and the map; it starts off on every visit. */
interface BiasToggle {
  showBiased: boolean;
  onToggle: () => void;
}

function Leaderboard({ summary, catalog, showBiased, onToggle, phone }: BiasToggle & {
  summary: ResearchSummary;
  catalog: Catalog;
  phone: boolean;
}) {
  const board = leaderboard(summary, catalog, showBiased);
  return (
    <section className="card overview-panel" aria-labelledby="leaderboard-title">
      <div className="overview-head">
        <h2 id="leaderboard-title" className="tile-label">
          {phone ? "Leaderboard" : "Leaderboard · by Sharpe edge"}
        </h2>
        <span className="small sec">{phone ? "Sharpe edge" : "Unbiased universes only"}</span>
      </div>
      {board.rows.length === 0 ? (
        <p className="sec small overview-empty">
          No ranked run yet. Runs on survivorship-biased universes, and runs whose Sharpe can't be
          computed, are never ranked.
        </p>
      ) : (
        <ol className="leaders">
          {board.rows.map((r) => (
            <li key={r.id}>
              <Link to={`/backtests/${r.id}`} className={r.biased ? "leader biased" : "leader"}>
                <span className="mono muted" aria-hidden={r.biased || undefined}>{r.rank}</span>
                <span className="leader-name">
                  <strong>{r.name}</strong>
                  <span className={r.biased ? "small biased-note" : "small sec"}>{r.note}</span>
                </span>
                <span className={`mono leader-edge ${TONE_CLASS[r.tone]}`}>
                  {r.edge}
                  <span className="sr-only"> Sharpe edge</span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
      {(board.biasNote || board.countNote) && (
        <div className="overview-foot small sec">
          {board.countNote && (
            <span>
              {board.countNote} <Link to="/lab/history">All runs in History</Link>
            </span>
          )}
          {board.biasNote && (
            <>
              <span>{board.biasNote}</span>
              <button type="button" className="link" aria-pressed={showBiased} onClick={onToggle}>
                {showBiased ? "Hide" : "Show"}
                <span className="sr-only"> biased runs</span>
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
}

/** A tried cell's shading: gains in the fill colour, losses in the negative one, stronger the
 *  further the edge is from zero, as the board draws them. */
function shade(cell: Extract<MapCell, { kind: "tried" }>): CSSProperties {
  if (cell.tone === "neutral") return {};
  const colour = cell.tone === "better" ? "var(--fill)" : "var(--negFill)";
  return {
    background: `color-mix(in srgb, ${colour} ${Math.round(12 + cell.strength * 60)}%, transparent)`,
    color: cell.strength > 0.55 ? "var(--onAcc)" : undefined,
  };
}

function MapCellView({ cell, strategy, universe }: {
  cell: MapCell;
  strategy: string;
  universe: string;
}) {
  switch (cell.kind) {
    case "tried":
      return (
        <div className={`map-cell${cell.biased ? " biased" : ""}`} style={shade(cell)}>
          <span className="mono strong">{cell.edge}</span>
          <span className="map-sub">{cell.runs}</span>
        </div>
      );
    case "hiddenBiased":
      return (
        <div className="map-cell hatched">
          <span className="strong">Not ranked</span>
          <span className="map-sub">{cell.runs}</span>
        </div>
      );
    case "untriedRunnable":
      return (
        <Link to={cell.link} className="map-cell open" aria-label={`Run ${strategy} on ${universe}`}>
          <span className="mono strong">+ Run</span>
          <span className="map-sub">not tried</span>
        </Link>
      );
    case "untried":
      return (
        <div className="map-cell open">
          <span className="mono">–</span>
          <span className="map-sub">not tried</span>
        </div>
      );
  }
}

function BiasSwitch({ showBiased, onToggle }: BiasToggle) {
  return (
    <button type="button" className="switch-button" aria-pressed={showBiased} onClick={onToggle}>
      <span className="switch-track" aria-hidden="true"><span /></span>
      Include survivorship-biased universes
    </button>
  );
}

function DesktopMap({ map, showBiased, onToggle }: BiasToggle & { map: ResearchMap }) {
  return (
    <section className="card overview-panel" aria-labelledby="map-title">
      <div className="overview-head wrap">
        <div className="stack-tight">
          <span className="tile-label">Research map</span>
          <h2 id="map-title" className="panel-title">Strategy × universe: best Sharpe edge</h2>
        </div>
        <div className="toolbar">
          {map.columns.some((c) => c.biased) && (
            <BiasSwitch showBiased={showBiased} onToggle={onToggle} />
          )}
          <span className="map-scale small sec" aria-hidden="true">
            <span className="mono">-{FULL_SHADE}</span>
            <span className="map-gradient" />
            <span className="mono">+{FULL_SHADE}</span>
          </span>
        </div>
      </div>
      <div className="scroll-x">
        <table className="map-table">
          <caption className="sr-only">
            Your best Sharpe edge and run count for each strategy on each universe
          </caption>
          <thead>
            <tr>
              <td />
              {map.columns.map((c) => (
                <th key={c.key} scope="col" className={c.biased ? "biased-note" : undefined}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {map.rows.map((r) => (
              <tr key={r.strategy}>
                <th scope="row">{r.label}</th>
                {r.cells.map((cell, i) => (
                  <td key={map.columns[i].key}>
                    <MapCellView cell={cell} strategy={r.label} universe={map.columns[i].label} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="sec small overview-note">
        Empty cells are combinations you haven't tried; select one to run it.
        {map.columns.some((c) => c.biased) &&
          " A biased universe holds today's winners picked with hindsight, so its runs are left out of rankings unless you include them."}
      </p>
    </section>
  );
}

/** On a phone the map shows one universe at a time, each strategy's edge as a bar either side of
 *  zero. */
function PhoneMap({ map, showBiased, onToggle }: BiasToggle & { map: ResearchMap }) {
  const [picked, setPicked] = useState<number | null>(null);
  const col = picked ?? mapStartColumn(map);
  const column = map.columns[col];
  const chips = useRef<HTMLDivElement>(null);
  // The universe it opens on may be past the screen's edge: scroll the chip row, not the page, to
  // show it.
  useEffect(() => {
    const row = chips.current;
    const chip = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (row && chip) row.scrollLeft = chip.offsetLeft - row.offsetLeft - 16;
  }, []);
  return (
    <section className="card overview-panel" aria-labelledby="map-title">
      <h2 id="map-title" className="tile-label">Research map</h2>
      <div ref={chips} role="group" aria-label="Universe" className="map-chips">
        {map.columns.map((c, i) => (
          <button key={c.key} type="button" aria-pressed={i === col}
            className={c.biased ? "chip filter-chip biased-note" : "chip filter-chip"}
            onClick={() => setPicked(i)}>
            {c.label}
          </button>
        ))}
      </div>
      {column.biased && (
        <>
          <p className="research-note" role="note">
            Survivorship-biased: today's winners picked with hindsight. Shown for reference, never
            ranked.
          </p>
          <BiasSwitch showBiased={showBiased} onToggle={onToggle} />
        </>
      )}
      <ul className="map-bars">
        {map.rows.map((r) => {
          const cell = r.cells[col];
          return (
            <li key={r.strategy}>
              <div className="spread small">
                <span>{r.label}</span>
                {cell.kind === "tried" ? (
                  <span className={`mono strong ${TONE_CLASS[cell.tone]}`}>
                    {cell.edge}
                    <span className="sr-only">, {cell.runs}</span>
                  </span>
                ) : cell.kind === "hiddenBiased" ? (
                  <span className="sec">Not ranked</span>
                ) : cell.kind === "untriedRunnable" ? (
                  <Link to={cell.link} aria-label={`Run ${r.label} on ${column.label}`}>+ Run</Link>
                ) : (
                  <span className="muted">Not tried</span>
                )}
              </div>
              <div className="map-bar" aria-hidden="true">
                <span className="map-zero" />
                {cell.kind === "tried" && cell.tone !== "neutral" && (
                  <span
                    className={`map-fill ${cell.tone}`}
                    style={{
                      left: cell.tone === "better" ? "50%" : `${50 - cell.strength * 50}%`,
                      width: `${cell.strength * 50}%`,
                    }}
                  />
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function RiskDialPanel({ catalog }: { catalog: Catalog }) {
  const [view, setView] = useState<"chart" | "table">("chart");
  const bars = riskBars(catalog);
  const rows = riskRows(catalog);
  return (
    <section className="card overview-panel" aria-labelledby="dial-title">
      <div className="overview-head">
        <h2 id="dial-title" className="tile-label">Risk dial · what each level does</h2>
        <Segmented label="View" value={view} onChange={setView}
          options={[{ value: "chart", label: "Chart" }, { value: "table", label: "Table" }]} />
      </div>
      {view === "chart" ? (
        <>
          <div className="dial-chart" role="img"
            aria-label={`Volatility target by level. ${bars.map((b) => b.label).join("; ")}.`}
            style={{ gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))` }}>
            {bars.map((b) => (
              <span key={b.level} title={b.label}
                className={b.isDefault ? "current" : b.noTarget ? "unlimited" : undefined}
                style={{ height: `${Math.max(4, b.height * 100)}%` }} />
            ))}
          </div>
          <div className="dial-levels mono" aria-hidden="true"
            style={{ gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))` }}>
            {/* The default is underlined as well as coloured, so it doesn't rest on colour alone. */}
            {bars.map((b) => (
              <span key={b.level} className={b.isDefault ? "current" : undefined}>{b.level}</span>
            ))}
          </div>
        </>
      ) : (
        <div className="scroll-x">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Level</th>
                <th scope="col" className="num">Max per symbol</th>
                <th scope="col" className="num">Vol target</th>
                <th scope="col" className="num">Cash</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.level} className={r.isDefault ? "default-level" : undefined}>
                  <td className="mono strong">
                    {r.level}
                    {r.isDefault && <span className="muted default-mark"> · default</span>}
                  </td>
                  <td className="num">{r.maxPerSymbol}</td>
                  <td className="num">{r.volTarget}</td>
                  <td className="num">{r.cash}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="sec small overview-note">{dialNote(catalog)}</p>
    </section>
  );
}

function Activity({ summary, catalog }: { summary: ResearchSummary; catalog: Catalog }) {
  const rows = activity(summary, catalog);
  return (
    <section className="card overview-panel" aria-labelledby="activity-title">
      <h2 id="activity-title" className="tile-label">Activity</h2>
      <ul className="activity">
        {rows.map((r) => (
          <li key={r.id}>
            <span className={`activity-dot ${r.badge.kind}`} aria-hidden="true" />
            <span className="activity-text">
              <Link to={`/backtests/${r.id}`}>{r.name}</Link>
              <span className="small sec">
                {r.badge.text}
                {r.holdout && ` · ${r.holdout}`}
              </span>
            </span>
            <span className="mono muted small">{r.when}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function RoadPanel({ road, phone }: { road: Road; phone: boolean }) {
  const label = `${road.done} of ${road.steps.length} steps done`;
  return (
    <section className="card overview-panel" aria-labelledby="road-title">
      <h2 id="road-title" className="tile-label">Road to paper trading</h2>
      {phone ? (
        <>
          <div className="road-progress" role="img" aria-label={label}>
            {road.steps.map((s) => <span key={s.title} className={s.done ? "done" : undefined} />)}
          </div>
          <span className="small sec">
            {road.next ? `Next: ${road.next.title}. ${road.next.detail}.` : "Every step is done."}
          </span>
        </>
      ) : (
        <ol className="road" aria-label={label}>
          {road.steps.map((s, i) => (
            <li key={s.title} className={s.done ? "done" : undefined}>
              <span className="road-mark mono" aria-hidden="true">{s.done ? "✓" : i + 1}</span>
              <span className="road-text">
                <strong>
                  {s.title}
                  <span className="sr-only">{s.done ? ": done" : ": not yet"}</span>
                </strong>
                <span className="small sec">{s.detail}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** Growth of $10,000 for the top two ranked runs against the benchmark, over the dates they
 *  share, from Compare; with one ranked run, that run alone over its own dates. */
function TopRunsPanel({ top, phone }: { top: TopRuns; phone: boolean }) {
  const [view, setView] = useState<"chart" | "table">("chart");
  const ids = top.runs.map((r) => r.id);
  const pair = ids.length >= MIN_COMPARED;
  // The keys Compare and the result page use, so either page opens on what this fetched.
  const comparison = useQuery({
    queryKey: ["backtests", "compare", ids],
    queryFn: () => api<Comparison>(compareApiPath(ids)),
    enabled: pair,
  });
  const record = useQuery({
    queryKey: ["backtests", ids[0]],
    queryFn: () => api<BacktestRecord>(`/backtests/${ids[0]}`),
    enabled: !pair,
  });
  const source = pair ? comparison : record;
  const growth = pair
    ? comparison.data && comparedGrowth(top, comparison.data)
    : record.data && oneRunGrowth(top.runs[0], record.data.report);
  const whose = pair ? "your top runs" : "your top run";
  const title = `Growth of $10,000, ${whose} vs ${growth ? growth.benchmark.symbol : "the benchmark"}`;

  return (
    <section className="card overview-panel top-runs" aria-labelledby="top-runs-title">
      <div className="overview-head wrap">
        <div className="stack-tight">
          <span className="tile-label">{phone ? "Top runs · growth of $10,000" : "Top runs"}</span>
          <h2 id="top-runs-title" className={phone ? "sr-only" : "panel-title"}>{title}</h2>
        </div>
        {growth && (
          <Segmented label="View" value={view} onChange={setView}
            options={[{ value: "chart", label: "Chart" }, { value: "table", label: "Table" }]} />
        )}
      </div>
      {source.error ? (
        <p className="error small">{source.error.message}</p>
      ) : source.isLoading ? (
        <p className="muted small">Loading…</p>
      ) : !growth ? (
        <p className="sec small overview-empty">
          {pair
            ? "Your top two runs share no dates, so they can't be drawn together."
            : "Your top run has too few dates to draw."}
        </p>
      ) : view === "table" ? (
        <TopRunsTable growth={growth} />
      ) : (
        <>
          {!phone && <TopRunsLegend growth={growth} />}
          <TopRunsChart growth={growth} height={phone ? 160 : 320} />
          {phone && <TopRunsLegend growth={growth} />}
        </>
      )}
      <div className="overview-foot small sec">
        <span>{pair ? "Over the dates both runs share." : "Your only ranked run so far."}</span>
        <Link to={top.compareLink}>Open in Compare</Link>
      </div>
    </section>
  );
}

/** A new user's Overview: one panel pointing to the Lab, with the risk dial beside it. */
function FirstRun({ catalog, canRun }: { catalog: Catalog; canRun: boolean }) {
  return (
    <div className="overview-row">
      <section className="card overview-panel first-run" aria-labelledby="first-run-title">
        <span className="tile-label">Overview</span>
        <h2 id="first-run-title" className="panel-title">Run your first backtest</h2>
        <p className="sec">
          Pick a strategy and a universe, and see whether it beats simply holding SPY, after
          costs and on the same dates. Your leaderboard, research map and road to paper trading
          fill in from there.
        </p>
        {canRun ? (
          <Link to="/lab" className="button-link">Open the Lab</Link>
        ) : (
          <p className="small muted">Your account can't run backtests yet; ask the owner.</p>
        )}
      </section>
      <RiskDialPanel catalog={catalog} />
    </div>
  );
}

export function OverviewPage() {
  const { me } = useAuth();
  const phone = useIsPhone();
  const [showBiased, setShowBiased] = useState(false);
  const catalog = useQuery({ queryKey: ["catalog"], queryFn: () => api<Catalog>("/catalog") });
  // Under "backtests", so saving or deleting a run refetches it.
  const summary = useQuery({
    queryKey: ["backtests", "summary"],
    queryFn: () => api<ResearchSummary>("/backtests/summary"),
  });
  // Cosmetic, like the Lab's own checks: the API refuses what the user may not run.
  const access: Access = {
    canRun: me?.permissions.includes("backtest:run") ?? false,
    canUseCustomUniverse: me?.permissions.includes("backtest:custom_universe") ?? false,
  };

  const error = catalog.error ?? summary.error;
  if (error) return <p className="error">{error.message}</p>;
  if (!catalog.data || !summary.data) return <p className="muted">Loading…</p>;
  const offered = catalog.data;
  const research = summary.data;
  const toggle: BiasToggle = { showBiased, onToggle: () => setShowBiased((v) => !v) };
  const top = topRuns(research, offered);

  return (
    <div className="overview">
      {/* On a phone the top bar's h1 already says Overview. */}
      <h1 className="sr-only desktop-only">Overview</h1>
      <StatusStrip catalog={offered} phone={phone} />
      {research.feed.length === 0 ? (
        <FirstRun catalog={offered} canRun={access.canRun} />
      ) : phone ? (
        <>
          {top && <TopRunsPanel top={top} phone />}
          <Leaderboard summary={research} catalog={offered} phone {...toggle} />
          <PhoneMap map={researchMap(research, offered, access, showBiased)} {...toggle} />
          <RoadPanel road={roadToPaperTrading(research)} phone />
        </>
      ) : (
        <>
          <div className={top ? "overview-row top-runs-row" : "overview-row"}>
            {top && <TopRunsPanel top={top} phone={false} />}
            <Leaderboard summary={research} catalog={offered} phone={false} {...toggle} />
          </div>
          <DesktopMap map={researchMap(research, offered, access, showBiased)} {...toggle} />
          <div className="overview-row thirds">
            <RiskDialPanel catalog={offered} />
            <Activity summary={research} catalog={offered} />
            <RoadPanel road={roadToPaperTrading(research)} phone={false} />
          </div>
        </>
      )}
    </div>
  );
}
