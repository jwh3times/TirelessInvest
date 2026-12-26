import { describe, expect, it } from "vitest";
import { lateStarters, paramChips, riskRows, strategyRecord, testLink } from "./researchView";
import { prefillFromQuery } from "./labPrefill";
import type { Catalog, RiskSettings, StrategyInfo, UniverseInfo } from "./types";

const strategy = (key: string, properties: StrategyInfo["params_schema"]["properties"]) => ({
  key,
  label: key,
  description: "",
  default_rebalance: "monthly" as const,
  params_schema: { properties },
  available: true,
});

describe("a strategy's parameter chips", () => {
  it("name each parameter with its default, days as d and switches as on or off", () => {
    const momentum = strategy("momentum", {
      lookback_days: { type: "integer", default: 252, title: "Lookback Days" },
      skip_days: { type: "integer", default: 21, title: "Skip Days" },
      top_n: { type: "integer", default: 3, title: "Top N" },
      absolute_filter: { type: "boolean", default: true, title: "Absolute Filter" },
    });
    expect(paramChips(momentum)).toEqual([
      "lookback 252d",
      "skip 21d",
      "top N 3",
      "absolute filter on",
    ]);
  });

  it("spell the moving average as SMA, and a switch left off as off", () => {
    const trend = strategy("sma_trend", {
      sma_days: { type: "integer", default: 200, title: "Sma Days" },
      concentrate: { type: "boolean", default: false, title: "Concentrate" },
    });
    const reversion = strategy("mean_reversion", {
      trend_sma_days: { type: "integer", default: 200, title: "Trend Sma Days" },
      hold_n: { type: "integer", default: 3, title: "Hold N" },
    });
    expect(paramChips(trend)).toEqual(["SMA 200d", "concentrate off"]);
    expect(paramChips(reversion)).toEqual(["trend SMA 200d", "hold N 3"]);
  });

  it("call a parameter with no default optional", () => {
    const fixed = strategy("fixed_weights", {
      weights: { anyOf: [{ type: "object" }, { type: "null" }], default: null, title: "Weights" },
    });
    expect(paramChips(fixed)).toEqual(["weights optional"]);
  });

  it("are none for a strategy with no parameters", () => {
    expect(paramChips(strategy("plain", undefined))).toEqual([]);
  });
});

describe("a strategy's record from the summary", () => {
  it("gives the runs, the best edge signed, and ranked runs that beat SPY", () => {
    const record = strategyRecord({ runs: 9, ranked: 7, old_scoring: 0, beat_benchmark: 4, best_sharpe_edge: 0.11 });
    expect(record).toEqual({ runs: "9", best: "+0.11", beat: "4 / 7", tone: "better", oldScoring: null });
  });

  it("marks a best edge below zero as worse", () => {
    const record = strategyRecord({ runs: 6, ranked: 6, old_scoring: 0, beat_benchmark: 0, best_sharpe_edge: -0.04 });
    expect(record).toEqual({ runs: "6", best: "-0.04", beat: "0 / 6", tone: "worse", oldScoring: null });
  });

  it("marks a best edge of exactly zero as worse, as no run beat SPY", () => {
    const record = strategyRecord({ runs: 1, ranked: 1, old_scoring: 0, beat_benchmark: 0, best_sharpe_edge: 0 });
    expect(record.tone).toBe("worse");
  });

  it("shows no best edge or count when no run with it is ranked", () => {
    const biasedOnly = { runs: 2, ranked: 0, old_scoring: 0, beat_benchmark: 0, best_sharpe_edge: null };
    expect(strategyRecord(biasedOnly)).toEqual({ runs: "2", best: "–", beat: "–", tone: "neutral", oldScoring: null });
  });

  it("says how many runs have old scoring, and so count in no figure but the runs", () => {
    const figures = { runs: 5, ranked: 0, old_scoring: 5, beat_benchmark: 0, best_sharpe_edge: null };
    expect(strategyRecord(figures)).toMatchObject({
      runs: "5",
      best: "–",
      beat: "–",
      oldScoring: "5 of 5 runs have old scoring, so they aren't ranked.",
    });
    expect(strategyRecord({ ...figures, ranked: 4, old_scoring: 1 }).oldScoring).toBe(
      "1 of 5 runs has old scoring, so it isn't ranked.",
    );
    expect(strategyRecord({ ...figures, runs: 1, old_scoring: 1 }).oldScoring).toBe(
      "Your one run has old scoring, so it isn't ranked.",
    );
  });

  it("is zero runs for a strategy never run", () => {
    expect(strategyRecord(undefined)).toEqual({ runs: "0", best: "–", beat: "–", tone: "neutral", oldScoring: null });
  });
});

const risk = (max: number, vol: number | null, cash = 0): RiskSettings => ({
  max_position_weight: max,
  target_volatility: vol,
  vol_lookback_days: 63,
  cash_buffer: cash,
});

const catalog: Catalog = {
  strategies: [
    strategy("fixed_weights", {}),
    strategy("momentum", {}),
    { ...strategy("mean_reversion", {}), available: false },
  ],
  universes: [
    {
      key: "us_sectors",
      label: "US sectors",
      description: "",
      symbols: ["XLK"],
      survivorship_biased: false,
      first_dates: {},
    },
  ],
  risk_levels: [
    { level: 1, label: "Preservation", settings: risk(0.2, 0.04, 0.1) },
    { level: 5, label: "Moderate", settings: risk(0.4, 0.12) },
    { level: 10, label: "Unconstrained", settings: risk(1, null) },
  ],
  default_risk_level: 5,
  default_costs: { fee_bps: 0, slippage_bps: 5 },
  templates: [],
  long_bear_markets: [],
};

describe("the risk dial's rows", () => {
  it("give each level's cap, volatility target and cash floor, marking the default", () => {
    expect(riskRows(catalog)).toEqual([
      {
        level: 1,
        label: "Preservation",
        maxPerSymbol: "20%",
        volTarget: "4% / yr",
        cash: "10%",
        isDefault: false,
      },
      {
        level: 5,
        label: "Moderate",
        maxPerSymbol: "40%",
        volTarget: "12% / yr",
        cash: "–",
        isDefault: true,
      },
      {
        level: 10,
        label: "Unconstrained",
        maxPerSymbol: "100%",
        volTarget: "none",
        cash: "–",
        isDefault: false,
      },
    ]);
  });

  it("mark the default the catalogue names", () => {
    const rows = riskRows({ ...catalog, default_risk_level: 10 });
    expect(rows.filter((r) => r.isDefault).map((r) => r.level)).toEqual([10]);
  });
});

describe("Test this strategy", () => {
  it("opens New backtest with the strategy selected", () => {
    // Not the strategy the form starts on by default, the first one available.
    const link = testLink(catalog.strategies[1], true);
    expect(link?.startsWith("/lab?")).toBe(true);
    const query = new URLSearchParams(link!.slice("/lab?".length));
    const ctx = { catalog, canUseCustomUniverse: false, today: "2026-12-01" };
    const { form, notes } = prefillFromQuery(query, ctx);
    expect(notes).toEqual([]);
    expect(form.strategy).toBe("momentum");
  });

  it("is not offered for a strategy the user can't run", () => {
    expect(testLink(catalog.strategies[2], true)).toBeNull();
  });

  it("is not offered to a user who can't run backtests at all", () => {
    expect(testLink(catalog.strategies[1], false)).toBeNull();
  });
});

const universe = (
  first_dates: UniverseInfo["first_dates"],
  symbols = Object.keys(first_dates),
): UniverseInfo => ({
  key: "us_sectors",
  label: "US sectors",
  description: "",
  symbols,
  survivorship_biased: false,
  first_dates,
});

describe("a universe's late starters", () => {
  it("are the symbols that start more than a week after the universe's earliest one", () => {
    const sectors = universe({
      XLB: "2010-01-04",
      XLRE: "2010-01-11",
      XLC: "2010-01-12",
    });
    expect(lateStarters(sectors)).toEqual([{ symbol: "XLC", date: "2010-01-12" }]);
  });

  it("are none when no first trading day is known, as under synthetic prices", () => {
    expect(lateStarters(universe({ XLB: null, XLC: null }))).toEqual([]);
  });

  it("leave out a symbol whose first day is unknown, and keep the universe's order", () => {
    const sectors = universe(
      {
        XLRE: "2015-10-08",
        XLB: null,
        XLK: "2010-01-04",
        XLC: "2018-06-19",
        XLU: "2020-01-02",
      },
      ["XLC", "XLB", "XLK", "XLRE"],
    );
    expect(lateStarters(sectors)).toEqual([
      { symbol: "XLC", date: "2018-06-19" },
      { symbol: "XLRE", date: "2015-10-08" },
    ]);
  });

  it("are none in a single-symbol universe", () => {
    expect(lateStarters(universe({ SPY: "1993-01-29" }))).toEqual([]);
  });
});
