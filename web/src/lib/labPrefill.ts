// New backtest's starting values (#143): the defaults, a link's query parameters, or a past run's
// whole configuration, plus the request the form's values make. A value the catalogue doesn't
// know, or the user can't use, falls back to the default, and a note says so.
import type {
  BacktestRequest,
  Catalog,
  JsonSchemaProp,
  Mix,
  Rebalance,
  RiskSettings,
  RunConfig,
  SavedMix,
  StrategyInfo,
} from "./types";

/** The start of the stored price data, as the "All data" chip uses it. */
export const ALL_DATA_START = "2016-06-01";
const DEFAULT_PRESET = "multi_asset";
const DEFAULT_SYMBOLS = "AAPL, MSFT, NVDA";

export interface MixRow {
  symbol: string;
  percent: string;
  /** Duplicate & edit must keep a saved fraction even if its displayed percentage rounds. */
  originalFraction?: number;
}

export const validMixSymbol = (symbol: string) => /^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol);
const percentText = (fraction: number) => String(Number((fraction * 100).toPrecision(15)));

function rowsFor(mix: Mix): MixRow[] {
  return mix.holdings.map(({ symbol, fraction }) => ({
    symbol, percent: percentText(fraction), originalFraction: fraction,
  }));
}

export function pickSavedMix(form: LabForm, mix: SavedMix, action: "select" | "save" = "select"): LabForm {
  return {
    ...form, mixRows: rowsFor(mix), mixId: mix.id, mixName: mix.name,
    core: action === "save" ? form.core : [],
  };
}

/** A historical copy can outlive its original. Never look up the run's weights by id. */
export function matchingMix(form: LabForm, holdings: Mix["holdings"], saved: SavedMix[]) {
  return saved.find((mix) =>
    !mix.unavailable_reason && mix.name === form.mixName && (!form.mixId || form.mixId === mix.id) &&
    mix.holdings.length === holdings.length &&
    mix.holdings.every((h, i) =>
      h.symbol === holdings[i].symbol && h.fraction === holdings[i].fraction),
  );
}

/** Both saved mixes and the editor's normalized holdings use catalogue symbols. */
export function isLeveraged(holdings: Mix["holdings"], leveragedSymbols: string[] = []) {
  return holdings.some(({ symbol }) => leveragedSymbols.includes(symbol));
}

/** Check the entered percentages before converting them to fractions for the API. */
export function inspectMix(rows: MixRow[], catalog: Catalog, canUseCustom: boolean) {
  const allowed = new Set(catalog.universes.filter((u) => !u.survivorship_biased).flatMap((u) => u.symbols));
  const seen = new Set<string>();
  let sum = 0;
  let correction = 0;
  let error = rows.length && rows.length <= 50 ? null : "A mix needs 1 to 50 holdings.";
  const holdings = rows.map((row, i) => {
    const symbol = row.symbol.trim().toUpperCase();
    const percent = Number(row.percent);
    const fraction = row.originalFraction != null && row.percent === percentText(row.originalFraction)
      ? row.originalFraction
      : percent / 100;
    if (!validMixSymbol(symbol)) error ??= `Row ${i + 1} needs a valid symbol.`;
    else if (seen.has(symbol)) error ??= `${symbol} is already in this mix.`;
    else if (!Number.isFinite(fraction) || fraction <= 0) error ??= `Enter a percentage above zero for ${symbol}.`;
    else if (!canUseCustom && !allowed.has(symbol)) error ??= `${symbol} needs custom symbol permission. Choose a symbol from an unbiased preset.`;
    seen.add(symbol);
    if (Number.isFinite(fraction)) {
      // Compensated summation keeps a fully invested mix from drifting over 100%.
      const adjusted = fraction - correction;
      const next = sum + adjusted;
      correction = (next - sum) - adjusted;
      sum = next;
    }
    return { symbol, fraction };
  });
  const total = Number((sum * 100).toPrecision(15));
  if (sum > 1) error ??= "The mix totals more than 100%. Reduce a percentage.";
  const leveraged = isLeveraged(holdings, catalog.leveraged_funds);
  return { total, cash: Math.max(0, Number((100 - total).toPrecision(12))), holdings, error, leveraged };
}

const previewPercent = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 4 });

/** Mirror apply_risk's cap and cash buffer. Volatility needs prices on the decision day. */
export function riskDial(form: LabForm, catalog: Catalog, mix: ReturnType<typeof inspectMix> | null) {
  const level = catalog.risk_levels.find((r) => r.level === form.riskLevel);
  const settings = form.pinnedRisk?.settings ?? level?.settings;
  if (!settings || !mix || mix.error || (!form.pinnedRisk && form.riskLevel === 10)) {
    return { level, settings, preview: null };
  }

  let invested = 0;
  const holdings = mix.holdings.map(({ symbol, fraction }) => {
    const capped = Math.min(fraction, settings.max_position_weight);
    const after = capped * (1 - settings.cash_buffer);
    invested += after;
    return { symbol, before: previewPercent.format(fraction), after: previewPercent.format(after) };
  });
  const cash = previewPercent.format(Math.max(0, 1 - invested));
  const note = settings.target_volatility == null ? null
    : "The volatility target may reduce these holdings further, depending on market conditions that day.";
  return { level, settings, preview: { holdings, cash, note } };
}

/** The form's values, as its inputs hold them. */
export interface LabForm {
  strategy: string;
  /** Parameter inputs by key, as typed; a blank or missing one means the strategy's default. */
  params: Record<string, string | boolean>;
  universeMode: "preset" | "custom" | "mix";
  mixRows: MixRow[];
  core: string[];
  /** Keep the update target on edit, but drop the name from new requests. */
  mixId?: string;
  mixName?: string;
  mixNotice?: string;
  beforeMix?: Partial<Pick<LabForm, "riskLevel" | "pinnedRisk" | "rebalance" | "holdoutYears">> & {
    universeMode: "custom" | "preset";
  };
  preset: string;
  customSymbols: string;
  startDate: string;
  endDate: string;
  cash: string;
  riskLevel: number;
  /** A past run's explicit risk settings that no dial level matches, such as the old 1–5 dial's,
   *  kept so it reruns at the same risk. Moving the dial lets them go. */
  pinnedRisk: { settings: RiskSettings; legacyLevel: number | null } | null;
  rebalance: Rebalance;
  feeBps: string;
  slipBps: string;
  benchmark: string;
  holdoutYears: number | null;
  name: string;
  /** A past run's trade threshold, which the form doesn't show, kept so it reruns unchanged. */
  rebalanceThreshold: number | null;
}

export interface PrefillContext {
  catalog: Catalog;
  canUseCustomUniverse: boolean;
  /** Today, as `YYYY-MM-DD`: the default end date. */
  today: string;
}

function defaultStrategy(catalog: Catalog) {
  return catalog.strategies.find((s) => s.available) ?? catalog.strategies[0];
}

export function defaultForm({ catalog, today }: PrefillContext): LabForm {
  const strategy = defaultStrategy(catalog);
  const preset = catalog.universes.some((u) => u.key === DEFAULT_PRESET)
    ? DEFAULT_PRESET
    : catalog.universes[0].key;
  const riskLevel = catalog.risk_levels.some((r) => r.level === catalog.default_risk_level)
    ? catalog.default_risk_level
    : catalog.risk_levels[0].level;
  return {
    strategy: strategy.key,
    params: {},
    universeMode: "preset",
    mixRows: [{ symbol: "", percent: "" }],
    core: [],
    preset,
    customSymbols: DEFAULT_SYMBOLS,
    startDate: ALL_DATA_START,
    endDate: today,
    cash: "10000",
    riskLevel,
    pinnedRisk: null,
    rebalance: strategy.default_rebalance,
    feeBps: String(catalog.default_costs.fee_bps),
    slipBps: String(catalog.default_costs.slippage_bps),
    benchmark: "SPY",
    holdoutYears: null,
    name: "",
    rebalanceThreshold: null,
  };
}

export const isTrendMix = (form: LabForm) =>
  form.strategy === "sma_trend" && form.universeMode === "mix";

export function coreNote(form: LabForm) {
  return isTrendMix(form) && !form.core.length
    ? "Keeping a core tested better in our historical runs."
    : null;
}

const mixSchedule = (strategy: StrategyInfo) =>
  strategy.key === "fixed_weights" ? "quarterly" : strategy.default_rebalance;

/** Only a deliberate switch to Mix applies its defaults. Editing a default cancels its restore. */
export function editForm(form: LabForm, patch: Partial<LabForm>, catalog: Catalog): LabForm {
  const next = { ...form, ...patch };
  if (patch.mixRows) {
    delete next.mixName;
    const symbols = new Set(next.mixRows.map((row) => row.symbol.trim().toUpperCase()));
    next.core = next.core.filter((symbol) => symbols.has(symbol));
  }
  const strategy = catalog.strategies.find((s) => s.key === next.strategy)!;
  if (patch.strategy && patch.strategy !== form.strategy) {
    next.params = {};
    next.core = [];
    if (form.universeMode !== "mix") next.rebalance = strategy.default_rebalance;
    else if (strategy.supports_mix) next.rebalance = mixSchedule(strategy);
  }
  if (patch.universeMode || patch.strategy) delete next.mixNotice;
  if (next.universeMode === "mix" && !strategy.supports_mix) {
    next.universeMode = form.beforeMix?.universeMode ?? "preset";
    const fallback = next.universeMode === "custom" ? "custom symbols" : "your preset";
    next.mixNotice = `${strategy.label} chooses its own weights. Switched to ${fallback} and kept your mix rows.`;
  }
  if (form.universeMode !== "mix" && next.universeMode === "mix") {
    const { riskLevel, pinnedRisk, rebalance, holdoutYears, universeMode } = form;
    next.beforeMix = { riskLevel, pinnedRisk, rebalance, holdoutYears, universeMode };
    next.riskLevel = 10;
    next.pinnedRisk = null;
    next.rebalance = mixSchedule(strategy);
    // The API counts back two calendar years and requires a full year before that.
    const cutoff = new Date(`${form.endDate}T00:00:00Z`);
    if (Number.isFinite(cutoff.getTime())) {
      const month = cutoff.getUTCMonth();
      cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 3);
      if (cutoff.getUTCMonth() !== month) cutoff.setUTCDate(0);
      if (form.startDate && form.startDate <= cutoff.toISOString().slice(0, 10)) next.holdoutYears = 2;
    }
  } else if (form.beforeMix) {
    const restore = { ...form.beforeMix };
    if (next.strategy !== form.strategy && restore.rebalance ===
        catalog.strategies.find((s) => s.key === form.strategy)?.default_rebalance) {
      restore.rebalance = strategy.default_rebalance;
    }
    if ("riskLevel" in patch) {
      delete restore.riskLevel;
      delete restore.pinnedRisk;
    }
    if ("rebalance" in patch) delete restore.rebalance;
    if ("holdoutYears" in patch) delete restore.holdoutYears;
    if (next.universeMode === "mix") next.beforeMix = restore;
    else {
      Object.assign(next, restore, { universeMode: next.universeMode });
      delete next.beforeMix;
    }
  }
  return next;
}

/** The form's starting values, and a note for each value that had to fall back. */
export interface Prefill {
  form: LabForm;
  notes: string[];
}

const CUSTOM = "custom";

/** Sets the strategy when the user can run it; otherwise leaves the default and says why. */
function applyStrategy(form: LabForm, key: string, ctx: PrefillContext, notes: string[]): boolean {
  const fallback = ctx.catalog.strategies.find((s) => s.key === form.strategy)!.label;
  const strategy = ctx.catalog.strategies.find((s) => s.key === key);
  if (!strategy) {
    notes.push(`There is no strategy "${key}", so the form starts on ${fallback}.`);
    return false;
  }
  if (!strategy.available) {
    notes.push(
      `${strategy.label} isn't enabled for your account, so the form starts on ${fallback}.`,
    );
    return false;
  }
  form.strategy = strategy.key;
  form.rebalance = strategy.default_rebalance;
  return true;
}

/** Sets a preset universe by key, or custom symbols (`symbols`, or the default list for
 *  `custom`), when the user may use them; otherwise leaves the default and says why. */
function applyUniverse(
  form: LabForm,
  universe: { preset: string } | { symbols: string[] } | typeof CUSTOM,
  ctx: PrefillContext,
  notes: string[],
) {
  const fallback = ctx.catalog.universes.find((u) => u.key === form.preset)!.label;
  if (universe === CUSTOM || "symbols" in universe) {
    if (!ctx.canUseCustomUniverse) {
      notes.push(
        `Custom symbol lists aren't enabled for your account, so the form starts on ${fallback}.`,
      );
      return;
    }
    form.universeMode = "custom";
    if (universe !== CUSTOM) form.customSymbols = universe.symbols.join(", ");
    return;
  }
  if (!ctx.catalog.universes.some((u) => u.key === universe.preset)) {
    notes.push(`There is no universe "${universe.preset}", so the form starts on ${fallback}.`);
    return;
  }
  form.preset = universe.preset;
}

/** New backtest, prefilled from a saved run: Duplicate & edit. */
export const duplicateLink = (id: string) => `/lab?from=${encodeURIComponent(id)}`;

/** New backtest with a strategy selected, and a universe (a preset's key, or `custom`) when one is
 *  given: the query `prefillFromQuery` reads. */
export const newBacktestLink = (strategy: string, universe?: string) =>
  `/lab?${new URLSearchParams(universe ? { strategy, universe } : { strategy })}`;

/** A link's `strategy` and `universe` (a preset's key, or `custom`); other keys are ignored. */
export function prefillFromQuery(query: URLSearchParams, ctx: PrefillContext): Prefill {
  const form = defaultForm(ctx);
  const notes: string[] = [];
  const strategy = query.get("strategy");
  if (strategy) applyStrategy(form, strategy, ctx, notes);
  const universe = query.get("universe");
  if (universe === "mix") return { form: editForm(form, { universeMode: "mix" }, ctx.catalog), notes };
  if (universe) applyUniverse(form, universe === CUSTOM ? CUSTOM : { preset: universe }, ctx, notes);
  return { form, notes };
}

/** Resolve `anyOf: [X, null]` (Optional fields) to X. */
export function baseType(prop: JsonSchemaProp): string | undefined {
  if (prop.type) return prop.type;
  return prop.anyOf?.find((p) => p.type !== "null")?.type;
}

/** Editable parameters in catalogue order. Older requests alone use the weights parameter. */
export function paramProps(strategy: StrategyInfo, mixing = false): [string, JsonSchemaProp][] {
  return Object.entries(strategy.params_schema.properties ?? {}).filter(([key]) =>
    key !== "weights" && key !== "core" && !(mixing && key === "concentrate"));
}

/** A run's saved parameter values as the inputs hold them. Keys the strategy doesn't have, and
 *  values left at the default (null), are dropped. */
function paramInputs(strategy: StrategyInfo, saved: Record<string, unknown>) {
  const out: Record<string, string | boolean> = {};
  for (const [key] of paramProps(strategy)) {
    const value = saved[key];
    if (value == null) continue;
    out[key] = typeof value === "boolean" ? value : String(value);
  }
  return out;
}

const sameRisk = (a: RiskSettings, b: RiskSettings) =>
  a.max_position_weight === b.max_position_weight &&
  a.target_volatility === b.target_volatility &&
  a.vol_lookback_days === b.vol_lookback_days &&
  a.cash_buffer === b.cash_buffer;

/** The values a form can be filled from: a saved run's configuration, or a template's with
 *  today as its end date. A template has no explicit risk settings. */
type FormConfig = Omit<RunConfig, "risk" | "symbols"> & { risk?: RiskSettings | null };

/** The run's risk settings, when its dial level alone wouldn't reproduce them: a run saved on the
 *  old 1–5 dial, or one sent with explicit settings. */
function pinnedRisk(config: FormConfig, catalog: Catalog): LabForm["pinnedRisk"] {
  const legacyLevel = config.legacy_risk_level ?? null;
  if (!config.risk) return null;
  const level = catalog.risk_levels.find((r) => r.level === config.risk_level);
  if (legacyLevel == null && level && sameRisk(level.settings, config.risk)) return null;
  return { settings: config.risk, legacyLevel };
}

/** The holdout lengths the form offers: none, or one to three years, plus a past run's own
 *  length when it is another. */
export function holdoutChoices(form: LabForm): (number | null)[] {
  const choices: (number | null)[] = [null, 1, 2, 3];
  if (!choices.includes(form.holdoutYears)) {
    choices.push(form.holdoutYears);
  }
  return choices;
}

/** A past run's whole configuration, for Duplicate & edit: run unchanged, the form sends the
 *  same request. */
export function prefillFromRun(config: RunConfig, ctx: PrefillContext): Prefill {
  return prefillFromConfig(config, ctx);
}

/** New backtest with a template chosen: the query `prefillFromTemplate` reads. */
export const templateLink = (key: string) => `/lab?${new URLSearchParams({ template: key })}`;

/** A template's values, ending today and named after the template. */
export function prefillFromTemplate(key: string, ctx: PrefillContext): Prefill {
  const template = ctx.catalog.templates.find((t) => t.key === key);
  if (!template) {
    return {
      form: defaultForm(ctx),
      notes: [`There is no template "${key}", so the form starts fresh.`],
    };
  }
  const prefill = prefillFromConfig({ ...template.config, end_date: ctx.today }, ctx);
  prefill.form.name = template.name;
  return prefill;
}

function prefillFromConfig(config: FormConfig, ctx: PrefillContext): Prefill {
  const form = defaultForm(ctx);
  const notes: string[] = [];
  if (applyStrategy(form, config.strategy, ctx, notes)) {
    const strategy = ctx.catalog.strategies.find((s) => s.key === form.strategy)!;
    form.params = paramInputs(strategy, config.params ?? {});
    form.rebalance = config.rebalance;
  }
  const { preset, symbols } = config.universe;
  const mix = config.universe.mix ?? legacyMix(config.params?.weights);
  if (mix?.holdings.length === 0) {
    // The old API allowed all cash. Leave the default blank row so Run stays disabled.
    form.universeMode = "mix";
    notes.push("This run held 100% cash. A mix needs a positive holding. Choose what to invest in before running again.");
  } else if (mix) {
    form.mixRows = rowsFor(mix);
    if (mix.name) form.mixName = mix.name;
    const { error } = inspectMix(form.mixRows, ctx.catalog, ctx.canUseCustomUniverse);
    if (error) notes.push(`${error} The form starts on a preset instead.`);
    else form.universeMode = "mix";
    if (isTrendMix(form) && Array.isArray(config.params?.core)) form.core = config.params.core;
  } else {
    applyUniverse(form, preset != null ? { preset } : { symbols: symbols ?? [] }, ctx, notes);
  }
  form.startDate = config.start_date;
  form.endDate = config.end_date;
  form.cash = String(config.starting_cash);
  form.riskLevel = config.risk_level;
  form.pinnedRisk = pinnedRisk(config, ctx.catalog);
  form.feeBps = String(config.costs.fee_bps);
  form.slipBps = String(config.costs.slippage_bps);
  form.benchmark = config.benchmark;
  form.holdoutYears = config.holdout_years ?? null;
  form.rebalanceThreshold = config.rebalance_threshold ?? null;
  return { form, notes };
}

/** Older Fixed allocation runs keep fractions in the strategy parameters. */
function legacyMix(weights: unknown): Mix | null {
  if (!weights || typeof weights !== "object") return null;
  const holdings = Object.entries(weights)
    .map(([symbol, weight]) => ({ symbol: symbol.toUpperCase(), fraction: Number(weight) }))
    .filter(({ fraction }) => fraction > 0);
  // FixedWeightsParams tolerated a small excess. Match apply_risk's normalization.
  const total = holdings.reduce((sum, h) => sum + h.fraction, 0);
  if (total > 1) {
    for (const holding of holdings) holding.fraction /= total;
  }
  return { holdings };
}

/** The benchmark the run is measured against: the typed symbol, or SPY when it is blank. */
export const benchmarkSymbol = (form: LabForm) => form.benchmark.trim().toUpperCase() || "SPY";

/** The request the form's values make. Invalid mixes raise an error for the user. */
export function toRequest(
  form: LabForm, catalog: Catalog, canUseCustom = false, saved: SavedMix[] = [],
): BacktestRequest {
  const strategy = catalog.strategies.find((s) => s.key === form.strategy)!;
  let universe: BacktestRequest["universe"];
  if (form.universeMode === "mix") {
    if (!strategy.supports_mix) throw new Error("This strategy cannot use a mix.");
    const { holdings, error } = inspectMix(form.mixRows, catalog, canUseCustom);
    if (error) throw new Error(error);
    const name = matchingMix(form, holdings, saved)?.name;
    universe = { mix: { holdings, ...(name ? { name } : {}) } };
  } else if (form.universeMode === "custom") {
    universe = { symbols: form.customSymbols.split(/[\s,]+/).filter(Boolean) };
  } else universe = { preset: form.preset };
  const params: Record<string, unknown> = {};
  if (isTrendMix(form) && form.core.length) params.core = form.core;
  for (const [key, prop] of paramProps(strategy, form.universeMode === "mix")) {
    const raw = form.params[key];
    if (raw === undefined || raw === "") continue;
    params[key] = baseType(prop) === "boolean" ? raw : Number(raw);
  }
  return {
    name: form.name.trim() || null,
    strategy: form.strategy,
    params,
    universe,
    start_date: form.startDate,
    end_date: form.endDate,
    starting_cash: Number(form.cash),
    rebalance: form.rebalance,
    risk_level: form.riskLevel,
    ...(form.pinnedRisk ? { risk: form.pinnedRisk.settings } : {}),
    ...(form.pinnedRisk?.legacyLevel != null
      ? { legacy_risk_level: form.pinnedRisk.legacyLevel }
      : {}),
    costs: { fee_bps: Number(form.feeBps), slippage_bps: Number(form.slipBps) },
    ...(form.rebalanceThreshold != null ? { rebalance_threshold: form.rebalanceThreshold } : {}),
    benchmark: benchmarkSymbol(form),
    holdout_years: form.holdoutYears,
  };
}
