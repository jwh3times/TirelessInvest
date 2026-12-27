// What the Compare page shows (#147), worked out from the API's comparison alone: the metrics side
// by side, the settings that differ, and the charts as tables. No React and no network
// (compareView.test.ts).
import { money, num, pct, riskLevelLabel, signedNum, signedPct } from "./format";
import { paramTexts, REBALANCE, type Tone } from "./resultView";
import { neverRanked } from "./runLabel";
import type { Catalog, ComparedRun, Comparison, Metrics, RunConfig } from "./types";

type Metric = number | null | undefined;

export interface CompareMetricRow {
  label: string;
  /** One cell per run, in the comparison's order. */
  runs: { text: string; tone: Tone }[];
  benchmark: string;
}

const neutral = (text: string) => ({ text, tone: "neutral" as Tone });

/** A ranked run's edge reads better above zero and worse below; one that is never ranked, on a
 *  biased universe or with old scoring, stays neutral. */
function edgeCell(r: ComparedRun) {
  const edge = r.sharpe_edge;
  const tone: Tone =
    neverRanked(r) || edge == null || edge === 0 ? "neutral" : edge > 0 ? "better" : "worse";
  return { text: signedNum(edge), tone };
}

const SUMMARY_ROWS: { label: string; key: string; format: (v: Metric) => string }[] = [
  { label: "Sharpe", key: "sharpe", format: (v) => num(v) },
  { label: "$10,000 became", key: "end_value", format: (v) => money(v) },
  { label: "Total return", key: "total_return", format: (v) => signedPct(v) },
  { label: "CAGR", key: "cagr", format: (v) => pct(v) },
  { label: "Volatility", key: "volatility", format: (v) => pct(v) },
  { label: "Max drawdown", key: "max_drawdown", format: (v) => pct(v) },
  { label: "Sortino", key: "sortino", format: (v) => num(v) },
  { label: "Calmar", key: "calmar", format: (v) => num(v) },
];

/** Each run's figures over the shared dates beside the benchmark's: the Sharpe edge first. The
 *  benchmark measured against itself has a beta and a correlation of one. */
export function compareMetricRows(c: Comparison): CompareMetricRow[] {
  const bench: Metrics = c.benchmark?.summary ?? {};
  const own = (r: ComparedRun, key: string) => r.summary?.[key];
  return [
    { label: "Sharpe edge", runs: c.runs.map(edgeCell), benchmark: "" },
    ...SUMMARY_ROWS.map(({ label, key, format }) => ({
      label,
      runs: c.runs.map((r) => neutral(format(own(r, key)))),
      benchmark: format(bench[key]),
    })),
    { label: "Beta", runs: c.runs.map((r) => neutral(num(own(r, "beta")))), benchmark: num(1) },
    {
      label: "Correlation",
      runs: c.runs.map((r) => neutral(num(own(r, "correlation")))),
      benchmark: num(1),
    },
  ];
}

/** "#1", "#2" for the ranked runs, which the API puts first by Sharpe edge; null for the rest. */
export function rankLabels(runs: ComparedRun[]): (string | null)[] {
  let rank = 0;
  return runs.map((r) => (r.ranked ? `#${++rank}` : null));
}

export interface SettingRow {
  label: string;
  /** One value per run, in the comparison's order. */
  values: string[];
  /** Whether the runs' values are not all the same: what could explain their results' gap. */
  differs: boolean;
}

function strategyText(c: RunConfig, catalog: Catalog | undefined): string {
  const strategy = catalog?.strategies.find((s) => s.key === c.strategy);
  return [strategy?.label ?? c.strategy, ...paramTexts(c, strategy)].join(" · ");
}

function universeText(c: RunConfig, catalog: Catalog | undefined): string {
  if (c.mix_label) return c.mix_label;
  const preset = c.universe.preset;
  if (preset == null) return `Custom: ${c.symbols.join(" ")}`;
  return catalog?.universes.find((u) => u.key === preset)?.label ?? preset;
}

function riskText(c: RunConfig, catalog: Catalog | undefined): string {
  if (c.legacy_risk_level != null) return riskLevelLabel(c.risk_level, c.legacy_risk_level);
  const label = catalog?.risk_levels.find((r) => r.level === c.risk_level)?.label;
  return [c.risk_level, label].filter(Boolean).join(" · ");
}

function costsText(c: RunConfig): string {
  const fee = c.costs?.fee_bps ?? 0;
  const slippage = c.costs?.slippage_bps ?? 0;
  return `${fee + slippage} bps (fee ${fee} + slippage ${slippage})`;
}

/** The settings that shape a result, side by side: strategy, universe, risk and costs, then
 *  rebalancing, each run's own period and its holdout. */
export function settingRows(runs: ComparedRun[], catalog: Catalog | undefined): SettingRow[] {
  const row = (label: string, value: (r: ComparedRun) => string): SettingRow => {
    const values = runs.map(value);
    return { label, values, differs: new Set(values).size > 1 };
  };
  const universe = row("Universe", (r) => universeText(r.config, catalog));
  // Two short labels can hide different holdings, even under the same saved name.
  const mixes = runs.map(({ config }) =>
    JSON.stringify(config.universe.mix?.holdings.map(({ symbol, fraction }) => [symbol, fraction])),
  );
  universe.differs ||= new Set(mixes).size > 1;
  return [
    row("Strategy", (r) => strategyText(r.config, catalog)),
    universe,
    row("Risk", (r) => riskText(r.config, catalog)),
    row("Costs", (r) => costsText(r.config)),
    row("Rebalance", (r) => REBALANCE[r.config.rebalance] ?? r.config.rebalance),
    row("Own period", (r) => `${r.window.first_date} → ${r.window.last_date}`),
    row("Holdout", (r) => (r.config.holdout_years ? `${r.config.holdout_years}y` : "None")),
  ];
}

export interface YearRow {
  /** The year's last date in the series, for values; the year alone, for drawdowns. */
  label: string;
  values: number[];
}

/** Each series' value on each year's last date: the growth chart as a table. */
export function yearEndRows(dates: string[], series: number[][]): YearRow[] {
  const rows: YearRow[] = [];
  dates.forEach((date, i) => {
    if (i < dates.length - 1 && dates[i + 1].slice(0, 4) === date.slice(0, 4)) return;
    rows.push({ label: date, values: series.map((s) => s[i]) });
  });
  return rows;
}

/** Each series' worst drawdown in each calendar year: the drawdown chart as a table. */
export function yearDrawdownRows(dates: string[], series: number[][]): YearRow[] {
  const rows: YearRow[] = [];
  dates.forEach((date, i) => {
    const year = date.slice(0, 4);
    let row = rows[rows.length - 1];
    if (row?.label !== year) {
      row = { label: year, values: series.map(() => 0) };
      rows.push(row);
    }
    series.forEach((s, k) => (row.values[k] = Math.min(row.values[k], s[i])));
  });
  return rows;
}
