// What the Research page (#145) shows of the live catalogue and of the user's summary. Pure, so
// it is tested on its own; the page only lays it out.
import { pct, signedNum } from "./format";
import { newBacktestLink, paramProps } from "./labPrefill";
import { startsLate } from "./lateStart";
import type { Tone } from "./resultView";
import type { Catalog, JsonSchemaProp, StrategyFigures, StrategyInfo, UniverseInfo } from "./types";

/** A parameter's key as a reader would say it: `trend_sma_days` is "trend SMA", `top_n`
 *  "top N". */
function paramName(key: string): string {
  return key
    .replace(/_days$/, "")
    .replace(/_n$/, " N")
    .split("_")
    .map((word) => (word === "sma" ? "SMA" : word))
    .join(" ");
}

function paramDefault(key: string, prop: JsonSchemaProp): string {
  const value = prop.default;
  if (value == null) return "optional";
  if (typeof value === "boolean") return value ? "on" : "off";
  return key.endsWith("_days") ? `${value}d` : String(value);
}

/** Each of the strategy's parameters with its default, as Research's chips show them. */
export function paramChips(strategy: StrategyInfo): string[] {
  return paramProps(strategy).map(([key, prop]) => `${paramName(key)} ${paramDefault(key, prop)}`);
}

export interface StrategyRecord {
  runs: string;
  /** The best Sharpe edge among ranked runs, signed. */
  best: string;
  /** Ranked runs that beat the benchmark, out of ranked runs. */
  beat: string;
  /** Whether the best edge beat the benchmark; neutral with no ranked run. */
  tone: Tone;
  /** How many of the runs have old scoring, and so count in no other figure; null for none. */
  oldScoring: string | null;
}

/** How the user's runs with a strategy have gone, from the summary's figures for it (absent when
 *  they have never run it). */
export function strategyRecord(figures: StrategyFigures | undefined): StrategyRecord {
  const best = figures?.best_sharpe_edge ?? null;
  const ranked = figures?.ranked ?? 0;
  const old = figures?.old_scoring ?? 0;
  const [has, are] = old === 1 ? ["has", "it isn't"] : ["have", "they aren't"];
  const which = figures?.runs === 1 ? "Your one run" : `${old} of ${figures?.runs} runs`;
  return {
    runs: String(figures?.runs ?? 0),
    best: best == null ? "–" : signedNum(best),
    beat: ranked ? `${figures!.beat_benchmark} / ${ranked}` : "–",
    tone: best == null ? "neutral" : best > 0 ? "better" : "worse",
    oldScoring: old ? `${which} ${has} old scoring, so ${are} ranked.` : null,
  };
}

/** New backtest with the strategy selected, or null when the user can't run it: it isn't
 *  enabled for them, or they can't run backtests at all (`canRun`, their `backtest:run`). */
export const testLink = (strategy: StrategyInfo, canRun: boolean): string | null =>
  canRun && strategy.available ? newBacktestLink(strategy.key) : null;

export interface RiskRow {
  level: number;
  label: string;
  maxPerSymbol: string;
  volTarget: string;
  cash: string;
  isDefault: boolean;
}

/** The risk dial as a table: each level's per-symbol cap, volatility target and cash floor. */
export function riskRows(catalog: Catalog): RiskRow[] {
  return catalog.risk_levels.map(({ level, label, settings }) => ({
    level,
    label,
    maxPerSymbol: pct(settings.max_position_weight, 0),
    volTarget: settings.target_volatility == null ? "none" : `${pct(settings.target_volatility, 0)} / yr`,
    cash: settings.cash_buffer ? pct(settings.cash_buffer, 0) : "–",
    isDefault: level === catalog.default_risk_level,
  }));
}

export interface LateStarter {
  symbol: string;
  /** Its first trading day, as `YYYY-MM-DD`. */
  date: string;
}

/** The universe's symbols that start trading late, in the universe's order: more than a week
 *  after its earliest first trading day, by the run's rule, so a run from that day would warn
 *  about each of them. */
export function lateStarters(universe: UniverseInfo): LateStarter[] {
  const known = universe.symbols.flatMap((symbol) => {
    const date = universe.first_dates[symbol];
    return date ? [{ symbol, date }] : [];
  });
  if (!known.length) return [];
  const earliest = known.map((d) => d.date).sort()[0];
  return known.filter((d) => startsLate(d.date, earliest));
}
