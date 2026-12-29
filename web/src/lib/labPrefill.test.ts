import { describe, expect, it } from "vitest";
import {
  coreNote,
  defaultForm,
  editForm,
  holdoutChoices,
  inspectMix,
  pickSavedMix,
  prefillFromQuery,
  prefillFromRun,
  prefillFromTemplate,
  riskDial,
  templateLink,
  toRequest,
} from "./labPrefill";
import type { Catalog, RiskSettings, RunConfig } from "./types";

const risk = (max: number, vol: number | null, cash = 0): RiskSettings => ({
  max_position_weight: max,
  target_volatility: vol,
  vol_lookback_days: 63,
  cash_buffer: cash,
});

it("flags a leveraged mix as soon as a symbol matches the catalogue in any case", () => {
  const catalogWithLeverage = { ...catalog, leveraged_funds: ["SSO"] };
  const rows = [{ symbol: "SPY", percent: "60" }, { symbol: " sSo ", percent: "" }];
  expect(inspectMix(rows, catalogWithLeverage, true).leveraged).toBe(true);
  expect(inspectMix(rows, catalog, true).leveraged).toBe(false);
  rows[1].symbol = "SSOL";
  expect(inspectMix(rows, catalogWithLeverage, true).leveraged).toBe(false);
});

// The catalogue as the API serves it, trimmed to what the form reads.
const catalog: Catalog = {
  strategies: [
    {
      key: "fixed_weights",
      supports_mix: true,
      label: "Fixed allocation",
      description: "Hold a fixed mix.",
      default_rebalance: "never",
      params_schema: {
        properties: {
          weights: { anyOf: [{ type: "object" }, { type: "null" }], title: "Weights" },
        },
      },
      available: true,
    },
    {
      key: "momentum",
      label: "Momentum rotation",
      description: "Hold the top N.",
      default_rebalance: "monthly",
      params_schema: {
        properties: {
          lookback_days: { type: "integer", default: 252, title: "Lookback Days" },
          top_n: { type: "integer", default: 3, title: "Top N" },
          absolute_filter: { type: "boolean", default: true, title: "Absolute Filter" },
        },
      },
      available: true,
    },
    {
      key: "sma_trend",
      supports_mix: true,
      label: "Trend following",
      description: "Hold while above the average.",
      default_rebalance: "monthly",
      params_schema: {
        properties: {
          sma_days: { type: "integer", default: 200, title: "Sma Days" },
          concentrate: { type: "boolean", default: false },
          core: { type: "array" },
        },
      },
      available: true,
    },
    {
      key: "mean_reversion",
      label: "Mean reversion",
      description: "Buy pullbacks.",
      default_rebalance: "weekly",
      params_schema: { properties: { hold_n: { type: "integer", default: 3 } } },
      available: false,
    },
  ],
  universes: [
    { key: "us_index", label: "S&P 500 index fund", description: "", symbols: ["SPY"],
      survivorship_biased: false, first_dates: { SPY: "2016-01-04" } },
    { key: "multi_asset", label: "Multi-asset", description: "", symbols: ["SPY", "TLT", "GLD", "QQQ"],
      survivorship_biased: false,
      first_dates: { SPY: "2016-01-04", TLT: "2016-01-04", GLD: "2016-01-04" } },
    { key: "us_sectors", label: "US sectors", description: "", symbols: ["XLB", "XLK", "XLC"],
      survivorship_biased: false,
      first_dates: { XLB: "2016-01-04", XLK: "2016-01-04", XLC: "2018-06-19" } },
    { key: "mega_caps_today", label: "Today's mega caps", description: "",
      symbols: ["AAPL", "MSFT"], survivorship_biased: true,
      first_dates: { AAPL: "2016-01-04", MSFT: "2016-01-04" } },
  ],
  risk_levels: [
    { level: 1, label: "Preservation", settings: risk(0.2, 0.04, 0.1) },
    { level: 2, label: "Preservation", settings: risk(0.25, 0.06, 0.05) },
    { level: 3, label: "Conservative", settings: risk(0.3, 0.08) },
    { level: 4, label: "Conservative", settings: risk(0.35, 0.1) },
    { level: 5, label: "Moderate", settings: risk(0.4, 0.12) },
    { level: 6, label: "Moderate", settings: risk(0.5, 0.15) },
    { level: 7, label: "Growth", settings: risk(0.65, 0.18) },
    { level: 8, label: "Growth", settings: risk(0.8, 0.22) },
    { level: 9, label: "Aggressive", settings: risk(1, 0.28) },
    { level: 10, label: "Unconstrained", settings: risk(1, null) },
  ],
  default_risk_level: 5,
  default_costs: { fee_bps: 0, slippage_bps: 5 },
  // Two of the API's templates as it serves them, and one on a strategy that is locked here.
  templates: [
    {
      key: "sixty_forty",
      name: "60/40 SPY + TLT",
      description: "The classic balanced mix.",
      config: {
        strategy: "fixed_weights",
        params: {},
        universe: { mix: { holdings: [{ symbol: "SPY", fraction: 0.6 }, { symbol: "TLT", fraction: 0.4 }] } },
        start_date: "2016-06-01",
        starting_cash: 10000,
        rebalance: "quarterly",
        risk_level: 10,
        costs: { fee_bps: 0, slippage_bps: 5 },
        benchmark: "SPY",
        holdout_years: 2,
      },
    },
    {
      key: "momentum_sectors",
      name: "Momentum top 3 on US sectors",
      description: "The three best sectors.",
      config: {
        strategy: "momentum",
        params: { top_n: 3 },
        universe: { preset: "us_sectors" },
        start_date: "2016-06-01",
        starting_cash: 10000,
        rebalance: "monthly",
        risk_level: 5,
        costs: { fee_bps: 0, slippage_bps: 5 },
        benchmark: "SPY",
        holdout_years: 2,
      },
    },
    {
      key: "pullbacks",
      name: "Pullbacks",
      description: "Buy the dips.",
      config: {
        strategy: "mean_reversion",
        params: { hold_n: 2 },
        universe: { preset: "us_sectors" },
        start_date: "2016-06-01",
        starting_cash: 10000,
        rebalance: "weekly",
        risk_level: 5,
        costs: { fee_bps: 0, slippage_bps: 5 },
        benchmark: "SPY",
        holdout_years: 2,
      },
    },
  ],
  long_bear_markets: [
    { peak: "2000-03", trough: "2002-10" },
    { peak: "2007-10", trough: "2009-03" },
  ],
};

const ctx = { catalog, canUseCustomUniverse: true, today: "2026-12-01" };

it("uses a saved mix name only for the unchanged selection and never sends its id", () => {
  const holdings = [{ symbol: "GLD", fraction: 0.4 }, { symbol: "SPY", fraction: 0.5 }];
  const mix = { id: "a", name: "Balance", holdings, updated_at: "2026-12-27T10:00:00Z" };
  const start = editForm(defaultForm(ctx), { universeMode: "mix" }, catalog);
  const picked = pickSavedMix({ ...start, riskLevel: 7 }, mix);
  expect(picked.riskLevel).toBe(7);
  expect(toRequest(picked, catalog, false, [mix]).universe).toEqual({
    mix: { name: "Balance", holdings },
  });
  const rows = picked.mixRows.map((row, i) => i ? row : { ...row, percent: "35" });
  const changed = editForm(picked, { mixRows: rows }, catalog);
  expect(toRequest(changed, catalog, false, [mix]).universe).toEqual({
    mix: { holdings: [{ symbol: "GLD", fraction: 0.35 }, holdings[1]] },
  });
  const reverted = editForm(changed, { mixRows: picked.mixRows }, catalog);
  expect(toRequest(reverted, catalog, false, [mix]).universe).toEqual({ mix: { holdings } });
  expect(toRequest(picked, catalog, false, []).universe).toEqual({ mix: { holdings } });
  const replaced = { ...mix, holdings: [...holdings].reverse() };
  expect(toRequest(picked, catalog, false, [replaced]).universe).toEqual({ mix: { holdings } });
  const recreated = { ...mix, id: "b" };
  expect(toRequest(picked, catalog, false, [recreated]).universe).toEqual({ mix: { holdings } });
});

it("turns mix percentages into ordered fractions and refuses invalid or restricted rows", () => {
  const rows = [{ symbol: " xlk ", percent: "55.5" }, { symbol: "GLD", percent: "40" }];
  const form = { ...defaultForm(ctx), universeMode: "mix" as const, mixRows: rows };
  expect(inspectMix(rows, catalog, false)).toMatchObject({ total: 95.5, cash: 4.5, error: null });
  expect(toRequest(form, catalog, false).universe).toEqual({
    mix: { holdings: [{ symbol: "XLK", fraction: 0.555 }, { symbol: "GLD", fraction: 0.4 }] },
  });
  for (const [symbol, percent, error] of [
    ["GLD", "45", "100%"], ["XLK", "1", "already"], ["?", "1", "symbol"],
    ["GLD", "0", "above zero"], ["GLD", "-2", "above zero"], ["AAPL", "1", "permission"],
    ["XYZ", "1", "permission"],
  ]) {
    const changed = { ...form, mixRows: [rows[0], { symbol, percent }] };
    expect(() => toRequest(changed, catalog, false)).toThrow(error);
  }
  expect(toRequest({ ...form, params: { weights: "SPY:1" } }, catalog).params).toEqual({});
  expect(() => toRequest({ ...form, strategy: "momentum" }, catalog)).toThrow("mix");
});

it("accepts a fully invested mix of 50 two-percent rows and catches a small excess", () => {
  const rows = Array.from({ length: 50 }, (_, i) => ({ symbol: `X${i}`, percent: "2" }));
  expect(inspectMix(rows, catalog, true)).toMatchObject({ total: 100, cash: 0, error: null });
  rows[0].percent = "2.00000000000003";
  expect(inspectMix(rows, catalog, true).error).toContain("100%");
});

it("uses the new strategy's schedule when switching away from an untouched mix", () => {
  const mix = editForm(defaultForm(ctx), { universeMode: "mix" }, catalog);
  expect(editForm(mix, { strategy: "momentum" }, catalog).rebalance).toBe("monthly");
});

it("restores only untouched mix defaults and keeps rows on a strategy switch", () => {
  const previous = { ...defaultForm(ctx), universeMode: "custom" as const, holdoutYears: 1 };
  const mix = editForm(previous, { universeMode: "mix" }, catalog);
  expect(mix).toMatchObject({ riskLevel: 10, rebalance: "quarterly", holdoutYears: 2 });
  expect(editForm(mix, { universeMode: "preset" }, catalog)).toMatchObject({
    riskLevel: 5, rebalance: "never", holdoutYears: 1,
  });
  const mixRows = [{ symbol: "GLD", percent: "80" }];
  const edited = editForm(mix, { mixRows, riskLevel: 7, rebalance: "weekly", holdoutYears: 3 }, catalog);
  expect(editForm(edited, { strategy: "momentum" }, catalog)).toMatchObject({
    universeMode: "custom", riskLevel: 7, rebalance: "weekly", holdoutYears: 3, mixRows,
    mixNotice: expect.stringContaining("custom"),
  });
  const short = { ...previous, startDate: "2023-12-02" };
  expect(editForm(short, { universeMode: "mix" }, catalog).holdoutYears).toBe(1);
  const link = prefillFromQuery(new URLSearchParams("strategy=fixed_weights&universe=mix"), ctx);
  expect(link.form).toMatchObject({ universeMode: "mix", riskLevel: 10, holdoutYears: 2 });
});

describe("the form's defaults", () => {
  it("start on the first strategy you can run, multi-asset, all data to today, at risk 5", () => {
    const form = defaultForm(ctx);
    expect(form).toMatchObject({
      strategy: "fixed_weights",
      params: {},
      universeMode: "preset",
      preset: "multi_asset",
      startDate: "2016-06-01",
      endDate: "2026-12-01",
      cash: "10000",
      riskLevel: 5,
      pinnedRisk: null,
      rebalance: "never",
      feeBps: "0",
      slipBps: "5",
      benchmark: "SPY",
      holdoutYears: null,
      name: "",
    });
  });

  it("skip a strategy you can't run", () => {
    const locked = {
      ...catalog,
      strategies: [{ ...catalog.strategies[3] }, ...catalog.strategies.slice(1, 3)],
    };
    expect(defaultForm({ ...ctx, catalog: locked }).strategy).toBe("momentum");
  });

  it("start on the risk level the catalogue names as the default", () => {
    const form = defaultForm({ ...ctx, catalog: { ...catalog, default_risk_level: 7 } });
    expect(form.riskLevel).toBe(7);
  });

  it("start on the catalogue's default even when the dial has no level 5", () => {
    const levels = catalog.risk_levels.filter((r) => [1, 7, 10].includes(r.level));
    const dial = { ...catalog, risk_levels: levels, default_risk_level: 7 };
    expect(defaultForm({ ...ctx, catalog: dial }).riskLevel).toBe(7);
  });

  it("fall back to the first level when the default isn't on the dial", () => {
    const dial = { ...catalog, default_risk_level: 11 };
    expect(defaultForm({ ...ctx, catalog: dial }).riskLevel).toBe(1);
  });
});

describe("prefilling from a link's query parameters", () => {
  const query = (q: string) => prefillFromQuery(new URLSearchParams(q), ctx);

  it("selects the strategy and the preset universe, with the strategy's own rebalance", () => {
    const { form, notes } = query("strategy=momentum&universe=us_sectors");
    expect(form).toMatchObject({
      strategy: "momentum",
      rebalance: "monthly",
      universeMode: "preset",
      preset: "us_sectors",
    });
    expect(notes).toEqual([]);
  });

  it("leaves everything else at its default", () => {
    const { form } = query("strategy=sma_trend&universe=us_index");
    expect({ ...form, strategy: "fixed_weights", rebalance: "never", preset: "multi_asset" })
      .toEqual(defaultForm(ctx));
  });

  it("opens custom symbols for universe=custom, when you may use them", () => {
    expect(query("universe=custom").form.universeMode).toBe("custom");
  });

  it("ignores keys it doesn't know", () => {
    expect(query("risk=9&start=2020-01-01&foo=bar")).toEqual({
      form: defaultForm(ctx),
      notes: [],
    });
  });

  it("falls back to the default strategy, with a note, for one you can't run", () => {
    const { form, notes } = query("strategy=mean_reversion&universe=us_sectors");
    expect(form.strategy).toBe("fixed_weights");
    expect(form.rebalance).toBe("never");
    expect(form.preset).toBe("us_sectors");
    expect(notes).toEqual([
      "Mean reversion isn't enabled for your account, so the form starts on Fixed allocation.",
    ]);
  });

  it("falls back to the defaults, with notes, for a strategy or universe that doesn't exist", () => {
    const { form, notes } = query("strategy=astrology&universe=moon_stocks");
    expect(form).toEqual(defaultForm(ctx));
    expect(notes).toEqual([
      'There is no strategy "astrology", so the form starts on Fixed allocation.',
      'There is no universe "moon_stocks", so the form starts on Multi-asset.',
    ]);
  });

  it("falls back to the default preset, with a note, for custom symbols you may not use", () => {
    const { form, notes } = prefillFromQuery(new URLSearchParams("universe=custom"), {
      ...ctx,
      canUseCustomUniverse: false,
    });
    expect(form.universeMode).toBe("preset");
    expect(form.preset).toBe("multi_asset");
    expect(notes).toEqual([
      "Custom symbol lists aren't enabled for your account, so the form starts on Multi-asset.",
    ]);
  });
});

// A run's configuration as its report saves it: the request the API ran, with the rebalance and
// risk settings it resolved and the universe's symbols.
const saved = (over: Partial<RunConfig> = {}): RunConfig => ({
  strategy: "momentum",
  params: { lookback_days: 126, absolute_filter: false },
  universe: { preset: "us_sectors", symbols: null },
  start_date: "2018-03-01",
  end_date: "2026-11-27",
  starting_cash: 25000.0,
  rebalance: "weekly",
  risk_level: 7,
  risk: risk(0.65, 0.18),
  legacy_risk_level: null,
  costs: { fee_bps: 1.5, slippage_bps: 8.0 },
  rebalance_threshold: 0.005,
  benchmark: "QQQ",
  holdout_years: 2,
  symbols: ["XLB", "XLK"],
  ...over,
});

it("keeps the core on the trend run and drops removed symbols", () => {
  const { form } = prefillFromQuery(new URLSearchParams("strategy=sma_trend&universe=mix"), ctx);
  expect(form).toMatchObject({ riskLevel: 10, holdoutYears: 2, rebalance: "monthly", core: [] });
  expect(coreNote(form)).toContain("Keeping a core tested better");
  const rows = [{ symbol: "GLD", percent: "40" }, { symbol: "QQQ", percent: "60" }];
  const chosen = editForm(form, {
    mixRows: rows, core: ["GLD"], params: { sma_days: "125", concentrate: true },
  }, catalog);
  expect(coreNote(chosen)).toBeNull();
  const request = toRequest(chosen, catalog);
  expect(request.params).toEqual({ core: ["GLD"], sma_days: 125 });
  const mix = {
    id: "a", name: "Gold", updated_at: "2026-12-27T10:00:00Z",
    holdings: [{ symbol: "GLD", fraction: 0.4 }, { symbol: "QQQ", fraction: 0.6 }],
  };
  const afterSave = pickSavedMix(chosen, mix, "save");
  expect(toRequest(afterSave, catalog, false, [mix]).params).toEqual(request.params);
  expect(pickSavedMix(afterSave, { ...mix, id: "b" }).core).toEqual([]);
  const copy = prefillFromRun(saved({
    strategy: "sma_trend", params: request.params, universe: request.universe,
  }), ctx).form;
  expect(copy.core).toEqual(["GLD"]);
  const reduced = editForm(copy, { mixRows: rows.slice(1) }, catalog);
  expect(toRequest(reduced, catalog).params).toEqual({ sma_days: 125 });
  expect(coreNote(reduced)).toBeTruthy();
  const fixed = editForm(chosen, { strategy: "fixed_weights" }, catalog);
  expect(coreNote(fixed)).toBeNull();
  expect(fixed.rebalance).toBe("quarterly");
  expect(editForm(fixed, { strategy: "sma_trend" }, catalog)).toMatchObject({
    rebalance: "monthly", core: [],
  });
  const preset = editForm(chosen, { universeMode: "preset" }, catalog);
  expect(toRequest(preset, catalog).params).toEqual({ sma_days: 125, concentrate: true });
});

describe("risk dial for a mix", () => {
  const mix = inspectMix([{ symbol: "SPY", percent: "60" }, { symbol: "TLT", percent: "12.5" }], catalog, false);

  it("caps each holding before applying the cash floor and keeps idle cash", () => {
    const form = { ...defaultForm(ctx), riskLevel: 1 };
    expect(riskDial(form, catalog, mix).preview).toMatchObject({
      holdings: [
        { symbol: "SPY", before: "60%", after: "18%" },
        { symbol: "TLT", before: "12.5%", after: "11.25%" },
      ],
      cash: "70.75%",
    });
  });

  it("still explains the volatility target when the cap leaves every holding alone", () => {
    const preview = riskDial({ ...defaultForm(ctx), riskLevel: 9 }, catalog, mix).preview;
    expect(preview?.holdings[0].after).toBe("60%");
    expect(preview?.cash).toBe("27.5%");
    expect(preview?.note).toContain("volatility target");
  });

  it("hides the preview at level 10 and for an incomplete mix", () => {
    const form = defaultForm(ctx);
    expect(riskDial({ ...form, riskLevel: 10 }, catalog, mix).preview).toBeNull();
    expect(riskDial(form, catalog, inspectMix(form.mixRows, catalog, false)).preview).toBeNull();
    expect(riskDial(form, catalog, null).preview).toBeNull();
  });

  it("uses the old dial and explicit settings until the user moves the slider", () => {
    const config = saved({
      strategy: "fixed_weights", params: { weights: { SPY: 0.6, TLT: 0.125 } },
      universe: { preset: "multi_asset" }, symbols: ["SPY", "TLT", "GLD"],
      risk_level: 3, risk: risk(0.5, 0.15), legacy_risk_level: 3,
    });
    const { form } = prefillFromRun(config, ctx);
    expect(riskDial(form, catalog, mix).preview?.holdings[0].after).toBe("50%");
    const own = { ...form, riskLevel: 10, pinnedRisk: { settings: risk(0.33, null), legacyLevel: null } };
    expect(riskDial(own, catalog, mix).preview).toMatchObject({ cash: "54.5%", note: null });
    const moved = editForm(form, { riskLevel: 5, pinnedRisk: null }, catalog);
    expect(riskDial(moved, catalog, mix).preview?.holdings[0].after).toBe("40%");
  });
});

describe("prefilling from a past run (Duplicate & edit)", () => {
  it("duplicates a mix of seven equal holdings without rounding past 100%", () => {
    const holdings = ["SPY", "TLT", "GLD", "XLK", "XLB", "XLC", "MSFT"]
      .map((symbol) => ({ symbol, fraction: 1 / 7 }));
    const config = saved({ strategy: "fixed_weights", params: {}, universe: { mix: { holdings } } });
    const { form } = prefillFromRun(config, ctx);
    expect(toRequest(form, catalog, true).universe).toEqual({ mix: { holdings } });
  });

  it("duplicates a mix in order with its own settings and drops the name on edit", () => {
    const mix = { name: "Mine", holdings: [{ symbol: "TLT", fraction: 0.29 }, { symbol: "SPY", fraction: 0.51 }] };
    const config = saved({ strategy: "fixed_weights", params: {}, universe: { mix }, holdout_years: null });
    const { form } = prefillFromRun(config, ctx);
    expect(form.mixRows).toMatchObject([{ symbol: "TLT", percent: "29" }, { symbol: "SPY", percent: "51" }]);
    const changed = editForm(form, { mixRows: [{ ...form.mixRows[0], percent: "30" }] }, catalog);
    expect(toRequest(changed, catalog).universe).toEqual({
      mix: { holdings: [{ symbol: "TLT", fraction: 0.3 }] },
    });
    const original = { id: "mine", updated_at: "2026-12-27T10:00:00Z", ...mix };
    expect(toRequest(form, catalog, false, [original])).toMatchObject({
      universe: { mix }, risk_level: 7, rebalance: "weekly", holdout_years: null,
    });
    // The saved version was renamed or replaced since the run. Keep the historical rows.
    for (const current of [{ ...mix, name: "New" }, { ...mix, holdings: [mix.holdings[0]] }]) {
      expect(toRequest(form, catalog, false, [{ ...original, ...current }]).universe)
        .toEqual({ mix: { holdings: mix.holdings } });
    }
    const edited = editForm(form, { mixRows: [form.mixRows[0]] }, catalog);
    expect(toRequest(edited, catalog).universe).toEqual({ mix: { holdings: [mix.holdings[0]] } });
  });

  const rerun = (config: RunConfig) =>
    toRequest(prefillFromRun(config, ctx).form, catalog);

  it("reproduces the run's request, so rerunning it unchanged runs the same backtest", () => {
    expect(rerun(saved())).toEqual({
      name: null,
      strategy: "momentum",
      params: { lookback_days: 126, absolute_filter: false },
      universe: { preset: "us_sectors" },
      start_date: "2018-03-01",
      end_date: "2026-11-27",
      starting_cash: 25000,
      rebalance: "weekly",
      risk_level: 7,
      costs: { fee_bps: 1.5, slippage_bps: 8 },
      rebalance_threshold: 0.005,
      benchmark: "QQQ",
      holdout_years: 2,
    });
    expect(prefillFromRun(saved(), ctx).notes).toEqual([]);
  });

  it("shows the run's settings in the form's inputs", () => {
    expect(prefillFromRun(saved(), ctx).form).toMatchObject({
      params: { lookback_days: "126", absolute_filter: false },
      cash: "25000",
      feeBps: "1.5",
      slipBps: "8",
      riskLevel: 7,
      pinnedRisk: null,
    });
  });

  it.each([
    { source: "preset", universe: { preset: "multi_asset" }, symbols: ["SPY", "GLD", "TLT"], custom: false },
    { source: "custom", universe: { symbols: ["AAPL", "MSFT", "NVDA"] }, symbols: ["AAPL", "MSFT", "NVDA"], custom: true },
  ])("opens old $source weights as an unsaved mix at the original settings", ({ universe, symbols, custom }) => {
    const [first, second, unused] = symbols;
    const config = saved({
      strategy: "fixed_weights",
      params: { weights: { [first]: 0.6, [second]: 0.25, [unused]: 0 } },
      universe, symbols, rebalance: "never", holdout_years: null,
    });
    const { form, notes } = prefillFromRun(config, { ...ctx, canUseCustomUniverse: custom });
    expect(notes).toEqual([]);
    expect(form.universeMode).toBe("mix");
    expect(form.mixRows).toMatchObject([{ symbol: first, percent: "60" }, { symbol: second, percent: "25" }]);
    expect(toRequest(form, catalog, custom)).toEqual({
      name: null, strategy: "fixed_weights", params: {},
      universe: { mix: { holdings: [{ symbol: first, fraction: 0.6 }, { symbol: second, fraction: 0.25 }] } },
      start_date: "2018-03-01", end_date: "2026-11-27", starting_cash: 25000,
      rebalance: "never", risk_level: 7, holdout_years: null, benchmark: "QQQ",
      costs: { fee_bps: 1.5, slippage_bps: 8 }, rebalance_threshold: 0.005,
    });
  });

  it("keeps an all-cash run from submitting a preset when no positive weights remain", () => {
    const { form, notes } = prefillFromRun(saved({
      strategy: "fixed_weights", params: { weights: { SPY: 0 } },
      universe: { preset: "us_index" }, symbols: ["SPY"],
    }), ctx);
    expect(form.universeMode).toBe("mix");
    expect(notes[0]).toContain("100% cash");
    expect(() => toRequest(form, catalog)).toThrow("valid symbol");
  });

  it("normalizes the small rounding excess allowed in old weights", () => {
    const config = saved({
      strategy: "fixed_weights", params: { weights: { SPY: 0.5000000001, TLT: 0.5000000001 } },
      universe: { preset: "multi_asset" }, symbols: ["SPY", "TLT", "GLD"],
    });
    expect(rerun(config).universe).toEqual({
      mix: { holdings: [{ symbol: "SPY", fraction: 0.5 }, { symbol: "TLT", fraction: 0.5 }] },
    });
  });

  it("falls back with a note for restricted old weights and sends no weights", () => {
    const config = saved({
      strategy: "fixed_weights", universe: { preset: "mega_caps_today" },
      symbols: ["AAPL", "MSFT"], params: { weights: { AAPL: 1 } },
    });
    const { form, notes } = prefillFromRun(config, { ...ctx, canUseCustomUniverse: false });
    expect(notes[0]).toContain("AAPL needs custom symbol permission");
    const request = toRequest(form, catalog);
    expect(request.universe).toEqual({ preset: "multi_asset" });
    expect(request.params).toEqual({});
  });

  it("leaves out a parameter the run left at its default", () => {
    const config = saved({ strategy: "fixed_weights", params: { weights: null }, rebalance: "never" });
    expect(rerun(config).params).toEqual({});
  });

  it("keeps a run saved on the old 1–5 dial on its old settings, marked as legacy", () => {
    const old = risk(0.5, 0.15);
    const config = saved({ risk_level: 3, risk: old, legacy_risk_level: 3 });
    expect(prefillFromRun(config, ctx).form.pinnedRisk).toEqual({ settings: old, legacyLevel: 3 });
    expect(rerun(config)).toMatchObject({ risk_level: 3, risk: old, legacy_risk_level: 3 });
  });

  it("keeps explicit risk settings that no dial level matches", () => {
    const own = risk(0.33, 0.09, 0.02);
    const config = saved({ risk_level: 5, risk: own });
    expect(prefillFromRun(config, ctx).form.pinnedRisk).toEqual({ settings: own, legacyLevel: null });
    const request = rerun(config);
    expect(request.risk).toEqual(own);
    expect(request).not.toHaveProperty("legacy_risk_level");
  });

  it.each([4, 5])("keeps a %i-year holdout, which the form's choices gain", (years) => {
    const { form } = prefillFromRun(saved({ holdout_years: years }), ctx);
    expect(rerun(saved({ holdout_years: years })).holdout_years).toBe(years);
    expect(holdoutChoices(form)).toEqual([null, 1, 2, 3, years]);
  });

  it("offers None and one to three years of holdout otherwise", () => {
    expect(holdoutChoices(defaultForm(ctx))).toEqual([null, 1, 2, 3]);
    expect(holdoutChoices(prefillFromRun(saved({ holdout_years: 2 }), ctx).form))
      .toEqual([null, 1, 2, 3]);
  });

  it("keeps a run with no holdout, or saved before holdouts existed, without one", () => {
    const { holdout_years: _, ...beforeHoldouts } = saved();
    expect(rerun(beforeHoldouts as RunConfig).holdout_years).toBeNull();
    expect(rerun(saved({ holdout_years: null })).holdout_years).toBeNull();
  });

  it("starts on the default strategy, keeping the rest, when you can't run the run's", () => {
    const config = saved({ strategy: "mean_reversion", params: { hold_n: 5 } });
    const { form, notes } = prefillFromRun(config, ctx);
    expect(form).toMatchObject({
      strategy: "fixed_weights",
      params: {},
      rebalance: "never",
      preset: "us_sectors",
      startDate: "2018-03-01",
      riskLevel: 7,
    });
    expect(notes).toEqual([
      "Mean reversion isn't enabled for your account, so the form starts on Fixed allocation.",
    ]);
  });

  it("drops parameter keys the strategy doesn't have", () => {
    const config = saved({ params: { lookback_days: 126, retired_knob: 3 } });
    expect(rerun(config).params).toEqual({ lookback_days: 126 });
  });

  it("keeps an old-dial run pinned even when its settings match a level on today's dial", () => {
    // The marker alone keeps the pin: the run is labelled "old 1–5 scale" and reruns as one.
    const same = risk(0.3, 0.08);
    const config = saved({ risk_level: 3, risk: same, legacy_risk_level: 3 });
    expect(prefillFromRun(config, ctx).form.pinnedRisk).toEqual({ settings: same, legacyLevel: 3 });
    expect(rerun(config)).toMatchObject({ risk: same, legacy_risk_level: 3 });
  });

  it.each([
    ["the cap per symbol", risk(0.45, 0.12)],
    ["the volatility target", risk(0.4, 0.13)],
    ["the cash floor", risk(0.4, 0.12, 0.05)],
    ["the volatility lookback", { ...risk(0.4, 0.12), vol_lookback_days: 21 }],
  ])("pins settings that differ from their level's only in %s", (_, own) => {
    expect(prefillFromRun(saved({ risk_level: 5, risk: own }), ctx).form.pinnedRisk)
      .toEqual({ settings: own, legacyLevel: null });
  });

  it("sends no trade threshold for a run saved without one", () => {
    const { rebalance_threshold: _, ...noThreshold } = saved();
    expect(rerun(noThreshold as RunConfig)).not.toHaveProperty("rebalance_threshold");
  });
});

describe("prefilling from a template", () => {
  it("round trips both gold starters with their original settings", () => {
    for (const [symbol, fraction, gold] of [["QQQ", 0.6, 0.4], ["SPY", 0.8, 0.2]] as const) {
      const holdings = [{ symbol, fraction }, { symbol: "GLD", fraction: gold }];
      const config = { ...catalog.templates[0].config, universe: { mix: { holdings } } };
      const template = { key: "gold", name: symbol + " and gold", description: "", config };
      const offered = { ...catalog, templates: [template] };
      const { form, notes } = prefillFromTemplate("gold", { ...ctx, catalog: offered });
      expect(notes).toEqual([]);
      expect(form.universeMode).toBe("mix");
      expect(toRequest(form, offered)).toEqual({ ...config, name: template.name, end_date: ctx.today });
    }
  });

  it("opens a weighted template as an unsaved mix ending today", () => {
    const { form, notes } = prefillFromTemplate("sixty_forty", ctx);
    expect(notes).toEqual([]);
    expect(toRequest(form, catalog)).toEqual({
      name: "60/40 SPY + TLT",
      strategy: "fixed_weights",
      params: {},
      universe: { mix: { holdings: [{ symbol: "SPY", fraction: 0.6 }, { symbol: "TLT", fraction: 0.4 }] } },
      start_date: "2016-06-01",
      end_date: "2026-12-01",
      starting_cash: 10000,
      rebalance: "quarterly",
      risk_level: 10,
      costs: { fee_bps: 0, slippage_bps: 5 },
      benchmark: "SPY",
      holdout_years: 2,
    });
  });

  it("shows the template's values in the form's inputs", () => {
    expect(prefillFromTemplate("momentum_sectors", ctx).form).toMatchObject({
      strategy: "momentum",
      params: { top_n: "3" },
      universeMode: "preset",
      preset: "us_sectors",
      rebalance: "monthly",
      riskLevel: 5,
      pinnedRisk: null,
    });
  });

  it("starts on the default strategy, keeping the rest, when you can't run the template's", () => {
    const { form, notes } = prefillFromTemplate("pullbacks", ctx);
    expect(form).toMatchObject({ strategy: "fixed_weights", params: {}, preset: "us_sectors" });
    expect(notes).toEqual([
      "Mean reversion isn't enabled for your account, so the form starts on Fixed allocation.",
    ]);
  });

  it("starts fresh, with a note, for a template that doesn't exist", () => {
    expect(prefillFromTemplate("gone", ctx)).toEqual({
      form: defaultForm(ctx),
      notes: ['There is no template "gone", so the form starts fresh.'],
    });
  });

  it("links to New backtest with the template chosen", () => {
    expect(templateLink("sixty_forty")).toBe("/lab?template=sixty_forty");
  });
});

describe("the request the form makes", () => {
  it("leaves out a parameter input the user cleared, so the strategy's default applies", () => {
    const form = { ...defaultForm(ctx), strategy: "momentum", params: { lookback_days: "", top_n: "4" } };
    expect(toRequest(form, catalog).params).toEqual({ top_n: 4 });
  });

  it("sends SPY as the benchmark when the field is blank, and upper-cases a typed one", () => {
    expect(toRequest({ ...defaultForm(ctx), benchmark: "  " }, catalog).benchmark).toBe("SPY");
    expect(toRequest({ ...defaultForm(ctx), benchmark: " qqq " }, catalog).benchmark).toBe("QQQ");
  });
});
