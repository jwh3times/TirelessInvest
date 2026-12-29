// What Overview (#146) shows of the user's summary and the live catalogue: the leaderboard, the
// research map, the risk dial, the activity feed and the road to paper trading. Pure, so it is
// tested on its own; the page only lays it out.
import { compareLink } from "./compareUrl";
import { ago, pct, signedNum } from "./format";
import { newBacktestLink } from "./labPrefill";
import type { Tone } from "./resultView";
import { labelRun, neverRanked, noteLabels, type RunLabels, runName, runTitle, withLeverage } from "./runLabel";
import type {
  Catalog,
  Comparison,
  GridCell,
  RankedRun,
  Report,
  ResearchSummary,
} from "./types";

const CUSTOM = "custom";

/** The labels lists show for a run's strategy and universe, from the catalogue; a key it no
 *  longer lists shows as itself. An unnamed run is called by its strategy. */
function catalogNames(catalog: Catalog) {
  const strategy = (key: string) => catalog.strategies.find((s) => s.key === key)?.label ?? key;
  return {
    strategy,
    universe: (key: string) =>
      key === CUSTOM
        ? "Custom universe"
        : (catalog.universes.find((u) => u.key === key)?.label ?? key),
    run: (run: RankedRun) => runTitle(run.name, run.mix_label, strategy(run.strategy)),
  };
}

const toneOf = (edge: number | null): Tone =>
  edge == null ? "neutral" : edge > 0 ? "better" : "worse";

export interface LeaderRow {
  id: string;
  /** "01" for the top-ranked run; "—" for one that is never ranked. */
  rank: string;
  name: string;
  note: string;
  edge: string;
  tone: Tone;
  /** On a biased universe or with old scoring: shown beside the ranking, never in it. */
  unranked: boolean;
}

export interface Leaderboard {
  rows: LeaderRow[];
  /** How many runs are ranked in all, when there are more than are listed; null otherwise. */
  countNote: string | null;
  /** What the toggle hides or shows; null when every run can be ranked, so there is no toggle. */
  unrankedNote: string | null;
}

/** How many ranked runs the leaderboard lists. */
const LEADERBOARD_SIZE = 5;

/** What the leaderboard says of the runs it leaves out, or of those it shows beside the ranking. */
function unrankedNote(biased: number, old: number, shown: boolean): string | null {
  if (!biased && !old) return null;
  if (shown)
    return `${old ? "Unranked" : "Biased"} runs shown beside the ranking, never ranked.`;
  const notes: string[] = [];
  if (old) notes.push(old === 1 ? "1 run with old scoring is not ranked." : `${old} runs with old scoring are not ranked.`);
  if (biased)
    notes.push(
      biased === 1
        ? "1 run on a survivorship-biased universe is not ranked."
        : `${biased} runs on survivorship-biased universes are not ranked.`,
    );
  return notes.join(" ");
}

/** The top ranked runs by Sharpe edge, as the summary orders them, and, when `showUnranked`, every
 *  run on a survivorship-biased universe after them, then every run with old scoring: labelled,
 *  unnumbered and never coloured as a win. */
export function leaderboard(
  summary: ResearchSummary,
  catalog: Catalog,
  showUnranked: boolean,
): Leaderboard {
  const names = catalogNames(catalog);
  const row = (run: RankedRun, rank: string): LeaderRow => ({
    id: run.id,
    rank,
    name: runName(run, names),
    note: neverRanked(run)
      ? noteLabels(run)!
      : withLeverage(
          run.mix_label && !run.name
            ? names.strategy(run.strategy)
            : `${names.strategy(run.strategy)} · ${run.mix_label ?? names.universe(run.universe)}`,
          run.leveraged,
        ),
    edge: signedNum(run.sharpe_edge),
    tone: neverRanked(run) ? "neutral" : toneOf(run.sharpe_edge),
    unranked: neverRanked(run),
  });
  const ranked = summary.ranking
    .slice(0, LEADERBOARD_SIZE)
    .map((r, i) => row(r, String(i + 1).padStart(2, "0")));
  const unranked = showUnranked
    ? [...summary.biased, ...summary.old_scoring].map((r) => row(r, "—"))
    : [];
  return {
    rows: [...ranked, ...unranked],
    countNote:
      summary.ranking.length > 0
        ? `Top pick from ${summary.ranking.length} ranked run${summary.ranking.length === 1 ? "" : "s"}. ` +
          "The more you try, the more likely the top result is down to luck."
        : null,
    unrankedNote: unrankedNote(summary.biased.length, summary.old_scoring.length, showUnranked),
  };
}

/** What the user may do, from their permissions and flags: run backtests at all, and run them on
 *  their own symbol lists. */
export interface Access {
  canRun: boolean;
  canUseCustomUniverse: boolean;
}

export interface MapColumn {
  /** A preset's key, or `custom`. */
  key: string;
  label: string;
  biased: boolean;
}

export type MapCell =
  /** A combination tried: its best Sharpe edge and how many runs. */
  | {
      kind: "tried";
      edge: string;
      runs: string;
      tone: Tone;
      /** How far the edge is from zero, 0 to 1, for the cell's shading; full at `FULL_SHADE`. */
      strength: number;
      biased: boolean;
    }
  /** Tried, with no run to rank: on a biased universe with those left out, or every run with old
   *  scoring. `runs` says which. */
  | { kind: "notRanked"; runs: string }
  /** A combination not yet tried, which the user can run. */
  | { kind: "untriedRunnable"; link: string }
  /** Not tried, and not one the user can run. */
  | { kind: "untried" };

export interface MapRow {
  strategy: string;
  label: string;
  cells: MapCell[];
}

export interface ResearchMap {
  columns: MapColumn[];
  rows: MapRow[];
}

/** The Sharpe edge, either side of zero, at which a map cell is shaded fully. */
export const FULL_SHADE = 0.4;

const runCount = (n: number) => `${n} run${n === 1 ? "" : "s"}`;

function triedCell(cell: GridCell, showBiased: boolean): MapCell {
  const allOld = cell.old_scoring === cell.runs;
  const runs = [
    runCount(cell.runs),
    allOld ? "old scoring" : cell.old_scoring ? `${cell.old_scoring} old scoring` : null,
    cell.biased ? "biased" : null,
  ]
    .filter(Boolean)
    .join(" · ");
  if (allOld || (cell.biased && !showBiased)) return { kind: "notRanked", runs };
  const edge = cell.best_sharpe_edge;
  // A biased cell's edge is shown for reference only: never coloured as a win or a loss.
  const judged = !cell.biased && edge != null;
  return {
    kind: "tried",
    edge: signedNum(edge),
    runs,
    tone: judged ? toneOf(edge) : "neutral",
    strength: judged ? Math.min(1, Math.abs(edge) / FULL_SHADE) : 0,
    biased: cell.biased,
  };
}

/** Strategy × universe, from the summary's grid and the catalogue.
 *
 *  A column for each preset, then one for custom lists. A row for each strategy the user can
 *  run, and for any other they already have runs with, such as one whose flag was turned off.
 *  A strategy or preset the catalogue no longer lists keeps its runs, under its key. An empty
 *  cell offers + Run only when the user could run that combination. */
export function researchMap(
  summary: ResearchSummary,
  catalog: Catalog,
  access: Access,
  showBiased: boolean,
): ResearchMap {
  const presets = new Map(catalog.universes.map((u) => [u.key, u]));
  const columns: MapColumn[] = catalog.universes.map((u) => ({
    key: u.key,
    label: u.survivorship_biased ? `${u.label} · biased` : u.label,
    biased: u.survivorship_biased,
  }));
  for (const cell of summary.grid) {
    if (cell.universe === CUSTOM || cell.universe === "mix" || presets.has(cell.universe)) continue;
    if (columns.some((c) => c.key === cell.universe)) continue;
    columns.push({ key: cell.universe, label: cell.universe, biased: cell.biased });
  }
  const mixStrategies = new Set(catalog.strategies.filter((s) => s.supports_mix).map((s) => s.key));
  if (mixStrategies.size || summary.grid.some((cell) => cell.universe === "mix")) {
    columns.push({ key: "mix", label: "Mixes", biased: false });
  }
  columns.push({ key: CUSTOM, label: "Custom", biased: false });

  const tried = new Set(summary.grid.map((g) => g.strategy));
  const strategies = catalog.strategies.map((s) => ({
    key: s.key,
    label: s.label,
    runnable: access.canRun && s.available,
  }));
  for (const key of tried) {
    if (!strategies.some((s) => s.key === key)) strategies.push({ key, label: key, runnable: false });
  }

  function canRunOn(strategy: string, universe: string) {
    if (universe === "mix") return mixStrategies.has(strategy);
    return universe === CUSTOM ? access.canUseCustomUniverse : presets.has(universe);
  }
  const rows = strategies
    .filter((s) => s.runnable || tried.has(s.key))
    .map((s) => ({
      strategy: s.key,
      label: s.label,
      cells: columns.map((c): MapCell => {
        const cell = summary.grid.find((g) => g.strategy === s.key && g.universe === c.key);
        if (cell) return triedCell(cell, showBiased);
        return s.runnable && canRunOn(s.key, c.key)
          ? { kind: "untriedRunnable", link: newBacktestLink(s.key, c.key) }
          : { kind: "untried" };
      }),
    }));
  return { columns, rows };
}

/** The column the phone's map, which shows one universe at a time, opens on: the one with the most
 *  strategies tried, the first of equals, or the first column when nothing has been tried. */
export function mapStartColumn(map: ResearchMap): number {
  let best = 0;
  let most = 0;
  map.columns.forEach((_, col) => {
    const count = map.rows.filter((r) => ["tried", "notRanked"].includes(r.cells[col].kind)).length;
    if (count > most) [best, most] = [col, count];
  });
  return best;
}

export interface ActivityRow {
  id: string;
  name: string;
  badges: RunLabels["badges"];
  /** Its holdout and the holdout's verdict; the verdict left out for a run that is never ranked.
   *  Null with no holdout. */
  holdout: string | null;
  when: string;
}

/** The user's newest runs, each with its verdict, and its holdout's when it had one. A run that is
 *  never ranked is labelled with why instead of better or worse, as in every list. */
export function activity(summary: ResearchSummary, catalog: Catalog, now = Date.now()): ActivityRow[] {
  const names = catalogNames(catalog);
  return summary.feed.map((item) => {
    const { badges } = labelRun(item);
    let holdout: string | null = null;
    if (item.holdout_years != null) {
      holdout = `${item.holdout_years}-year holdout`;
      const better = item.holdout_verdict?.better_risk_adjusted;
      if (!neverRanked(item) && item.holdout_verdict)
        holdout +=
          better == null ? ": not comparable" : `: ${better ? "better" : "worse"} risk-adjusted`;
    }
    return {
      id: item.id,
      name: names.run(item),
      badges,
      holdout,
      when: ago(item.created_at, now),
    };
  });
}

export interface RiskBar {
  level: number;
  /** The volatility target against the dial's highest, 0 to 1; a level with none is full. */
  height: number;
  isDefault: boolean;
  /** The level has no volatility target. */
  noTarget: boolean;
  /** What the bar says, for a screen reader. */
  label: string;
}

/** The risk dial as bars of each level's volatility target, with the catalogue's default
 *  marked. */
export function riskBars(catalog: Catalog): RiskBar[] {
  const targets = catalog.risk_levels.map((r) => r.settings.target_volatility ?? 0);
  const highest = Math.max(...targets) || 1;
  return catalog.risk_levels.map(({ level, settings }) => {
    const target = settings.target_volatility;
    const isDefault = level === catalog.default_risk_level;
    const name = `Level ${level}${isDefault ? " (default)" : ""}`;
    return {
      level,
      height: target == null ? 1 : target / highest,
      isDefault,
      noTarget: target == null,
      label: target == null ? `${name}: no volatility target` : `${name}: ${pct(target, 0)} a year`,
    };
  });
}

/** What the risk dial's bars say, with what the catalogue's default level does. */
export function dialNote(catalog: Catalog): string {
  const standard = catalog.risk_levels.find((r) => r.level === catalog.default_risk_level);
  let note = "Bar height is the volatility target.";
  if (standard) {
    const { max_position_weight: cap, target_volatility: target } = standard.settings;
    note +=
      ` Level ${standard.level} (marked) is the default: it caps each symbol at ${pct(cap, 0)}` +
      (target == null ? ", with no volatility target." : ` and aims for ${pct(target, 0)} a year.`);
  }
  return `${note} It limits exposure; it is not a loss limit.`;
}

export interface RoadStep {
  title: string;
  detail: string;
  done: boolean;
}

export interface Road {
  steps: RoadStep[];
  /** How many steps are done. */
  done: number;
  /** The first step not done; null once all are. */
  next: RoadStep | null;
}

function holdoutStep(road: NonNullable<ResearchSummary["road"]>, beats: boolean): RoadStep {
  const title = "Holdout agrees";
  const years = road.holdout_years;
  if (!beats) return { title, done: false, detail: "Needs a top-ranked run that beats SPY first" };
  if (years == null || road.holdout_verdict == null)
    return { title, done: false, detail: "Rerun it with a holdout to test it on years it never saw" };
  const better = road.holdout_verdict.better_risk_adjusted;
  if (better) {
    const last = years === 1 ? "Last year" : `Last ${years} years`;
    return { title, done: true, detail: `${last}, never tuned on` };
  }
  const held = years === 1 ? "The last year, held out, was" : `The last ${years} years, held out, were`;
  const judged = better == null ? "not comparable risk-adjusted" : "worse risk-adjusted";
  return { title, done: false, detail: `${held} ${judged}` };
}

/** The four steps between the user's top-ranked run and paper trading: a Sharpe edge above zero,
 *  a holdout whose verdict is also better risk-adjusted, the history gate (which needs price
 *  history the app doesn't hold yet), and Phase 2. With no ranked run, none is done. */
export function roadToPaperTrading(summary: ResearchSummary): Road {
  const road = summary.road;
  const beats = road != null && road.sharpe_edge > 0;
  const name = road?.run.name;
  const first: RoadStep = {
    title: "Backtest beats SPY risk-adjusted",
    done: beats,
    detail: !road
      ? "No ranked run yet"
      : withLeverage(
          beats
            ? `${name || "Your top-ranked run"} · Sharpe edge ${signedNum(road.sharpe_edge)}`
            : `Your top-ranked run${name ? `, ${name},` : ""} trails SPY (${signedNum(road.sharpe_edge)})`,
          summary.ranking[0]?.leveraged,
        ),
  };
  const steps: RoadStep[] = [
    first,
    road
      ? holdoutStep(road, beats)
      : { title: "Holdout agrees", done: false, detail: "Needs a ranked run with a holdout" },
    {
      title: "Survive 2000–02 and 2008–09",
      done: false,
      detail: "Needs longer price history, bought at promotion",
    },
    { title: "Run unattended as a paper portfolio", done: false, detail: "Phase 2 · simulated money" },
  ];
  return {
    steps,
    done: steps.filter((s) => s.done).length,
    next: steps.find((s) => !s.done) ?? null,
  };
}

export interface TopRuns {
  /** The highest-ranked runs, best first: one or two. */
  runs: { id: string; name: string }[];
  /** Compare, opened on exactly these runs. */
  compareLink: string;
}

/** The runs Top runs puts against the benchmark, named as the leaderboard names them; null with
 *  no ranked run, when it is hidden. */
export function topRuns(summary: ResearchSummary, catalog: Catalog): TopRuns | null {
  const names = catalogNames(catalog);
  // The summary names its top runs by identity; the ranking they head holds their strategies, in
  // the same order.
  const top = new Set(summary.top_runs.map((r) => r.id));
  const runs = summary.ranking
    .filter((r) => top.has(r.id))
    .map((r) => ({ id: r.id, name: withLeverage(names.run(r), r.leveraged) }));
  if (runs.length === 0) return null;
  return { runs, compareLink: compareLink(runs.map((r) => r.id)) };
}

/** Top runs' lines: each run's growth of $10,000 and the benchmark's, over the same dates. */
export interface TopRunsGrowth {
  dates: string[];
  runs: { id: string; name: string; growth: number[] }[];
  benchmark: { symbol: string; growth: number[] };
}

/** What Compare starts every series at. */
const GROWTH_START = 10_000;

const cents = (v: number) => Math.round(v * 100) / 100;

/** `values` rescaled to start at $10,000, to the cent, as Compare rescales them. */
const rescaled = (values: number[]) => values.map((v) => cents((v / values[0]) * GROWTH_START));

/** The top runs against their benchmark from Compare's response, named as Top runs names them.
 *  They keep Compare's order, by Sharpe edge over the shared dates, so each run is drawn in the
 *  style Compare gives it. Null when they share no dates. */
export function comparedGrowth(top: TopRuns, comparison: Comparison): TopRunsGrowth | null {
  if (!comparison.shared_window) return null;
  // The API measures the benchmark exactly when the runs share dates.
  const benchmark = comparison.benchmark!;
  return {
    dates: comparison.dates,
    runs: comparison.runs.map((c) => ({
      id: c.id,
      name: top.runs.find((r) => r.id === c.id)?.name ?? c.name ?? "",
      growth: c.growth ?? [],
    })),
    benchmark: { symbol: benchmark.symbol, growth: benchmark.growth },
  };
}

/** One ranked run against its benchmark from its own saved report, as Compare can't take one run
 *  alone: Compare's calculation on one run, over the dates the benchmark has a value (the run has
 *  one on every date). Null when fewer than two do, too few to draw. */
export function oneRunGrowth(
  run: TopRuns["runs"][number],
  report: { benchmark: { symbol: string }; series: Pick<Report["series"], "dates" | "equity" | "benchmark"> },
): TopRunsGrowth | null {
  const { series } = report;
  const kept = series.dates.flatMap((date, i) => {
    const benchmark = series.benchmark[i];
    return benchmark == null ? [] : [{ date, equity: series.equity[i], benchmark }];
  });
  if (kept.length < 2) return null;
  return {
    dates: kept.map((k) => k.date),
    runs: [{ ...run, growth: rescaled(kept.map((k) => k.equity)) }],
    benchmark: { symbol: report.benchmark.symbol, growth: rescaled(kept.map((k) => k.benchmark)) },
  };
}
