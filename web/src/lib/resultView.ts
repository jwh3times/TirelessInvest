// What a backtest's result page shows (#142), worked out from the saved report alone. No React and
// no network, so each piece is tested on its own (resultView.test.ts).
import { money, num, pct, riskLevelLabel, signedNum, signedPct } from "./format";
import type { Catalog, Report, RunConfig, StrategyInfo } from "./types";

export type Tone = "better" | "worse" | "neutral";

/** The class that colours a figure of each tone. */
export const TONE_CLASS: Record<Tone, string> = { better: "edge-up", worse: "edge-down", neutral: "" };

export interface MetricRow {
  label: string;
  strategy: string;
  benchmark: string;
  /** Strategy less benchmark, empty where a difference means nothing. */
  delta: string;
  tone: Tone;
}

type Metric = number | null | undefined;

interface Compared {
  label: string;
  key: string;
  format: (v: Metric) => string;
  deltaFormat: (v: Metric) => string;
  /** Whether a higher value is the better one. */
  higherIsBetter: boolean;
}

/** A difference of two percentages, in percentage points. */
const points = (v: Metric) => (v == null ? "–" : `${signedNum(v * 100, 1)} pp`);
const ratio = { format: (v: Metric) => num(v), deltaFormat: (v: Metric) => signedNum(v) };
const percent = { format: (v: Metric) => pct(v), deltaFormat: points };

const DAYS_PER_MONTH = 365.25 / 12;

/** Calendar days as days under two months, else as whole months. */
function duration(days: Metric): string {
  if (days == null) return "–";
  const d = Math.abs(days);
  return d < 60 ? `${Math.round(d)} d` : `${Math.round(d / DAYS_PER_MONTH)} mo`;
}
const signedDuration = (days: Metric) =>
  days == null ? "–" : `${days > 0 ? "+" : days < 0 ? "-" : ""}${duration(days)}`;

const COMPARED: Compared[] = [
  { label: "Total return", key: "total_return", format: (v) => signedPct(v), deltaFormat: points,
    higherIsBetter: true },
  { label: "CAGR", key: "cagr", ...percent, higherIsBetter: true },
  { label: "Volatility", key: "volatility", ...percent, higherIsBetter: false },
  { label: "Sharpe", key: "sharpe", ...ratio, higherIsBetter: true },
  { label: "Sortino", key: "sortino", ...ratio, higherIsBetter: true },
  { label: "Max drawdown", key: "max_drawdown", ...percent, higherIsBetter: true },
  { label: "Drawdown duration", key: "max_drawdown_days", format: duration,
    deltaFormat: signedDuration, higherIsBetter: false },
  { label: "Calmar", key: "calmar", ...ratio, higherIsBetter: true },
];

/** A row of the strategy's own figure, with no difference to judge. */
const plain = (label: string, strategy: string, benchmark = "–"): MetricRow => ({
  label,
  strategy,
  benchmark,
  delta: "",
  tone: "neutral",
});

function comparedRow(m: Compared, s: Metric, b: Metric): MetricRow {
  const diff = s == null || b == null ? null : s - b;
  const tone: Tone =
    diff == null || diff === 0 ? "neutral" : diff > 0 === m.higherIsBetter ? "better" : "worse";
  return {
    label: m.label,
    strategy: m.format(s),
    benchmark: m.format(b),
    delta: diff == null ? "" : m.deltaFormat(diff),
    tone,
  };
}

/** Each calendar month's last value, from daily values that may start with gaps (nulls). */
function monthEnds(dates: string[], values: (number | null)[]) {
  const ends: { month: string; date: string; value: number }[] = [];
  dates.forEach((date, i) => {
    const value = values[i];
    if (value == null) return;
    const month = date.slice(0, 7);
    const last = ends[ends.length - 1];
    if (last?.month === month) Object.assign(last, { date, value });
    else ends.push({ month, date, value });
  });
  return ends;
}

/** Month-by-month returns from daily values, as the engine measures them: the first month from
 *  the first value, each later one from the month end before it. */
export function monthlyFromDaily(dates: string[], values: (number | null)[]) {
  const first = values.find((v) => v != null);
  if (first == null) return [];
  let previous = first;
  return monthEnds(dates, values).map(({ month, value }) => {
    const r = value / previous - 1;
    previous = value;
    return { month, return: r };
  });
}

function bestAndWorst(returns: { return: number }[]): [Metric, Metric] {
  if (returns.length === 0) return [null, null];
  const rs = returns.map((m) => m.return);
  return [Math.max(...rs), Math.min(...rs)];
}

const MONTH = { format: (v: Metric) => signedPct(v), deltaFormat: points, higherIsBetter: true };

export interface RollingWindow {
  /** The window's last day: a month's last trading day in the series. */
  end: string;
  strategy: number;
  benchmark: number;
  /** Strategy less benchmark: above zero when the strategy was ahead over that year. */
  excess: number;
}

/** Every 12-month window between month ends a year apart, strategy against benchmark, and how
 *  many of them the strategy was ahead in. A window either series lacks a value for is left out. */
export function rolling12(report: Report): { windows: RollingWindow[]; ahead: number } {
  const { dates, equity, benchmark } = report.series;
  // The strategy has a value every day, so its month ends are every month in the run.
  const months = monthEnds(dates, equity);
  const bench = new Map(monthEnds(dates, benchmark).map((m) => [m.month, m.value]));
  const windows: RollingWindow[] = [];
  for (let i = 12; i < months.length; i++) {
    const [from, to] = [months[i - 12], months[i]];
    const [benchFrom, benchTo] = [bench.get(from.month), bench.get(to.month)];
    if (benchFrom == null || benchTo == null) continue;
    const s = to.value / from.value - 1;
    const b = benchTo / benchFrom - 1;
    windows.push({ end: to.date, strategy: s, benchmark: b, excess: s - b });
  }
  return { windows, ahead: windows.filter((w) => w.excess > 0).length };
}

/** One line on whether the held-out years agree with the rest; null for a run with no holdout,
 *  including one saved before holdouts existed. */
export function holdoutSummary(report: Report): string | null {
  const { in_sample: inSample, holdout } = report;
  if (!inSample || !holdout) return null;
  const bench = report.benchmark.symbol;
  const [early, late] = [inSample.verdict.better_risk_adjusted, holdout.verdict.better_risk_adjusted];
  const undefinedIn = (where: string) =>
    `${where} can't be compared with ${bench} risk-adjusted: a Sharpe ratio is undefined there.`;
  if (early == null && late == null)
    return `Neither period can be compared with ${bench} risk-adjusted: a Sharpe ratio is undefined in both.`;
  if (early == null) return undefinedIn("The in-sample period");
  if (late == null) return undefinedIn("The holdout");
  if (early && late)
    return `Both periods beat ${bench} risk-adjusted, so the result is not only a product of the years it was tuned on.`;
  if (early)
    return `Better than ${bench} risk-adjusted in-sample but not in the holdout, so the result may be fitted to the years it was tuned on.`;
  if (late) return `Worse than ${bench} risk-adjusted in-sample, better in the holdout.`;
  return `Neither period beat ${bench} risk-adjusted.`;
}

export interface HoldingBar {
  symbol: string;
  /** Null for cash. */
  shares: number | null;
  value: number;
  weight: number;
  /** The bar's length, from 0 to 1, against the largest holding. */
  bar: number;
}

/** What the run held at the end, largest first, then cash. */
export function holdingBars(report: Report): HoldingBar[] {
  const positions = [...report.final_positions].sort((a, b) => b.value - a.value);
  const endValue =
    report.summary.end_value ??
    positions.reduce((sum, p) => sum + p.value, 0) + report.final_cash;
  const rows: Omit<HoldingBar, "bar">[] = positions.map((p) => ({
    symbol: p.symbol,
    shares: p.shares,
    value: p.value,
    weight: p.weight,
  }));
  // Cash under a cent is rounding, not a holding.
  if (Math.abs(report.final_cash) >= 0.005 || rows.length === 0)
    rows.push({
      symbol: "Cash",
      shares: null,
      value: report.final_cash,
      weight: endValue ? report.final_cash / endValue : 0,
    });
  const largest = Math.max(...rows.map((r) => r.value));
  return rows.map((r) => ({ ...r, bar: largest > 0 ? Math.max(r.value, 0) / largest : 0 }));
}

export interface YearRow {
  year: string;
  /** The year's worst drawdown, for the strategy and the benchmark. */
  drawdown: number | null;
  benchmarkDrawdown: number | null;
  /** The share of the portfolio invested, averaged over the year's days. */
  exposure: number | null;
}

/** The drawdown and exposure charts as a table: one row per calendar year. */
export function yearlyRows(report: Report): YearRow[] {
  const { dates, drawdown, benchmark_drawdown: benchDrawdown, exposure } = report.series;
  const years = new Map<string, { dd: number[]; bdd: number[]; exp: number[] }>();
  dates.forEach((date, i) => {
    const year = date.slice(0, 4);
    if (!years.has(year)) years.set(year, { dd: [], bdd: [], exp: [] });
    const y = years.get(year)!;
    if (drawdown[i] != null) y.dd.push(drawdown[i]);
    if (benchDrawdown[i] != null) y.bdd.push(benchDrawdown[i]!);
    if (exposure?.[i] != null) y.exp.push(exposure[i]);
  });
  const worst = (v: number[]) => (v.length ? Math.min(...v) : null);
  return [...years].map(([year, y]) => ({
    year,
    drawdown: worst(y.dd),
    benchmarkDrawdown: worst(y.bdd),
    exposure: y.exp.length ? y.exp.reduce((a, b) => a + b, 0) / y.exp.length : null,
  }));
}

export interface KpiTile {
  label: string;
  value: string;
  benchmark: string;
  /** The comparison in a word ("Calmer"), empty where a figure is missing. */
  word: string;
  tone: Tone;
}

/** A tile comparing one figure, worded for higher and for lower. */
function kpi(
  label: string,
  s: Metric,
  b: Metric,
  format: (v: Metric) => string,
  [higher, lower]: [string, string],
  higherIsBetter: boolean | null,
): KpiTile {
  const known = s != null && b != null && s !== b;
  const up = known && s! > b!;
  return {
    label,
    value: format(s),
    benchmark: format(b),
    word: known ? (up ? higher : lower) : "",
    tone: !known || higherIsBetter == null ? "neutral" : up === higherIsBetter ? "better" : "worse",
  };
}

/** The phone's headline figures, two to a row, each against the benchmark. */
export function kpiTiles(report: Report): KpiTile[] {
  const s = report.summary;
  const b = report.benchmark.summary;
  // The benchmark is held in full throughout, so its beta is one and it is always fully invested.
  return [
    kpi("Sharpe", s.sharpe, b.sharpe, (v) => num(v), ["Better", "Worse"], true),
    kpi("CAGR", s.cagr, b.cagr, (v) => pct(v), ["Higher", "Lower"], true),
    kpi("Volatility", s.volatility, b.volatility, (v) => pct(v), ["Choppier", "Calmer"], false),
    kpi("Max drawdown", s.max_drawdown, b.max_drawdown, (v) => pct(v), ["Shallower", "Deeper"],
      true),
    kpi("Beta", s.beta, s.beta == null ? null : 1, (v) => num(v), ["Higher", "Lower"], null),
    {
      label: "Exposure",
      value: pct(s.average_exposure, 0),
      benchmark: "100%",
      word: s.average_exposure == null ? "" : s.average_exposure >= 0.995 ? "Fully in" : "Less in",
      tone: "neutral",
    },
  ];
}

export const REBALANCE: Record<string, string> = {
  never: "No rebalancing",
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
  quarterly: "Quarterly",
};

/** A run's strategy parameters in short ("Top N 3"), named by the catalogue's strategy once it
 *  has loaded. A table of weights is too long to show; the holdings show what the run ended with. */
export function paramTexts(config: RunConfig, strategy: StrategyInfo | undefined): string[] {
  const props = strategy?.params_schema.properties ?? {};
  return Object.entries(config.params ?? {})
    .filter(([, v]) => typeof v === "number" || typeof v === "boolean")
    .map(([key, v]) => `${props[key]?.title ?? key} ${v === true ? "on" : v === false ? "off" : v}`);
}

/** The run's settings in short, as the pills under its title show them. The catalogue names
 *  them once it has loaded; until then, the keys the report saved. */
export function configPills(report: Report, catalog: Catalog | undefined): string[] {
  const c = report.config;
  const strategy = catalog?.strategies.find((s) => s.key === c.strategy);
  const params = paramTexts(c, strategy);
  const preset = "preset" in c.universe ? c.universe.preset : null;
  const shown = c.symbols.slice(0, c.symbols.length > 5 ? 4 : 5);
  const more = c.symbols.length - shown.length;
  const universe = c.mix_label ?? (
    preset == null
      ? `Custom: ${shown.join(" ")}${more ? ` +${more}` : ""}`
      : `${catalog?.universes.find((u) => u.key === preset)?.label ?? preset} · ${c.symbols.length}`);
  const costs = (c.costs?.fee_bps ?? 0) + (c.costs?.slippage_bps ?? 0);
  return [
    strategy?.label ?? c.strategy,
    ...params,
    ...(Array.isArray(c.params?.core) && c.params.core.length ? [`Core: ${c.params.core.join(", ")}`] : []),
    universe,
    REBALANCE[c.rebalance] ?? c.rebalance,
    `Risk ${riskLevelLabel(c.risk_level, c.legacy_risk_level)}`,
    `Costs ${costs} bps`,
    // The section, not the request, says whether the page shows a holdout.
    ...(report.holdout && c.holdout_years ? [`Holdout ${c.holdout_years}y`] : []),
    ...(c.benchmark && c.benchmark !== "SPY" ? [`Against ${c.benchmark}`] : []),
  ];
}

const WIDE_STEPS = [1, 2, 5];
const NARROW_STEPS = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8];

/** A log-scale value axis that labels the whole line: round ticks from the last one at or below
 *  the lowest value to the first at or above the highest, finer when the range is narrow. Null
 *  when there is no positive value to scale. */
export function logAxis(values: (number | null)[]): { domain: [number, number]; ticks: number[] } | null {
  const positive = values.filter((v): v is number => v != null && v > 0);
  if (positive.length === 0) return null;
  const [lo, hi] = [Math.min(...positive), Math.max(...positive)];
  const steps = hi / lo >= 3 ? WIDE_STEPS : NARROW_STEPS;
  const candidates: number[] = [];
  for (let e = Math.floor(Math.log10(lo)) - 1; e <= Math.ceil(Math.log10(hi)); e++)
    for (const m of steps) candidates.push(Number((m * 10 ** e).toPrecision(12)));
  const first = candidates.filter((t) => t <= lo).at(-1)!;
  const last = candidates.find((t) => t >= hi)!;
  return { domain: [first, last], ticks: candidates.filter((t) => t >= first && t <= last) };
}

/** The Strategy / benchmark / Δ table: every measure the engine saved. */
export function metricRows(report: Report): MetricRow[] {
  const s = report.summary;
  const b = report.benchmark.summary;
  const [best, worst] = bestAndWorst(report.monthly_returns);
  const [benchBest, benchWorst] = bestAndWorst(
    monthlyFromDaily(report.series.dates, report.series.benchmark),
  );
  const costs =
    s.total_fees == null && s.total_slippage == null
      ? null
      : (s.total_fees ?? 0) + (s.total_slippage ?? 0);
  return [
    ...COMPARED.map((m) => comparedRow(m, s[m.key], b[m.key])),
    // The benchmark measured against itself: a beta and a correlation of one, no alpha.
    plain("Beta", num(s.beta), s.beta == null ? "–" : num(1)),
    plain("Alpha", pct(s.alpha)),
    plain("Correlation", num(s.correlation), s.correlation == null ? "–" : num(1)),
    comparedRow({ label: "Best month", key: "", ...MONTH }, best, benchBest),
    comparedRow({ label: "Worst month", key: "", ...MONTH }, worst, benchWorst),
    plain("Fees + slippage", money(costs)),
    // A report saved before cash earned interest has none to show.
    ...(s.total_interest == null ? [] : [plain("Interest on cash", money(s.total_interest))]),
    plain(
      "Trades · turnover",
      s.trade_count == null ? "–" : `${s.trade_count} · ${num(s.annual_turnover, 1)}×`,
    ),
  ];
}
