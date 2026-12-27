import { describe, expect, it } from "vitest";
import {
  compareMetricRows,
  rankLabels,
  settingRows,
  yearDrawdownRows,
  yearEndRows,
} from "./compareView";
import type { Catalog, ComparedRun, Comparison, RunConfig } from "./types";

const catalog = {
  strategies: [
    {
      key: "momentum",
      label: "Momentum",
      params_schema: { properties: { top_n: { title: "Top N" } } },
    },
    { key: "sma_trend", label: "Trend 200d", params_schema: { properties: {} } },
  ],
  universes: [{ key: "us_sectors", label: "US sectors" }],
  risk_levels: [
    { level: 5, label: "Moderate" },
    { level: 7, label: "Growth" },
  ],
} as unknown as Catalog;

function run(config: Partial<RunConfig>, window = { first_date: "2019-01-02", last_date: "2023-12-29" }): ComparedRun {
  return {
    id: "x",
    name: null,
    strategy: config.strategy ?? "momentum",
    created_at: "2026-11-30T12:00:00Z",
    biased: false,
    custom: false,
    old_scoring: false,
    ranked: true,
    window,
    summary: null,
    verdict: null,
    sharpe_edge: null,
    growth: null,
    drawdown: null,
    config: {
      strategy: "momentum",
      params: { top_n: 3 },
      universe: { preset: "us_sectors", symbols: null },
      symbols: ["XLK", "XLF"],
      start_date: "2019-01-01",
      end_date: "2023-12-31",
      starting_cash: 10_000,
      rebalance: "monthly",
      risk_level: 5,
      risk: { max_position_weight: 0.3, target_volatility: 0.12, vol_lookback_days: 63, cash_buffer: 0 },
      costs: { fee_bps: 1, slippage_bps: 4 },
      benchmark: "SPY",
      ...config,
    },
  };
}

describe("settingRows", () => {
  it("marks different mix holdings even when their short labels match", () => {
    const label = "SPY 40 / QQQ 30 / GLD 20 +1";
    const withFourth = (symbol: string) => run({
      strategy: "fixed_weights", params: {}, mix_label: label, symbols: ["SPY", "QQQ", "GLD", symbol],
      universe: { mix: { holdings: [
        { symbol: "SPY", fraction: 0.4 }, { symbol: "QQQ", fraction: 0.3 },
        { symbol: "GLD", fraction: 0.2 }, { symbol, fraction: 0.1 },
      ] } },
    });
    const universe = (other: string) =>
      settingRows([withFourth("TLT"), withFourth(other)], catalog).find((r) => r.label === "Universe");
    expect(universe("IEF")).toMatchObject({ values: [label, label], differs: true });
    expect(universe("TLT")?.differs).toBe(false);
  });

  it("names each run's strategy, universe, risk and costs, and marks the ones that differ", () => {
    const rows = settingRows(
      [run({}), run({ strategy: "sma_trend", params: {}, risk_level: 7 })],
      catalog,
    );
    const byLabel = Object.fromEntries(rows.map((r) => [r.label, r]));
    expect(byLabel.Strategy).toEqual({
      label: "Strategy",
      values: ["Momentum · Top N 3", "Trend 200d"],
      differs: true,
    });
    expect(byLabel.Universe).toEqual({ label: "Universe", values: ["US sectors", "US sectors"], differs: false });
    expect(byLabel.Risk.values).toEqual(["5 · Moderate", "7 · Growth"]);
    expect(byLabel.Risk.differs).toBe(true);
    expect(byLabel.Costs.values[0]).toBe("5 bps (fee 1 + slippage 4)");
    expect(byLabel.Costs.differs).toBe(false);
  });

  it("names a custom list by its symbols and an old-scale run by its old level", () => {
    const rows = settingRows(
      [run({ universe: { preset: null, symbols: ["SPY", "TLT"] }, symbols: ["SPY", "TLT"], legacy_risk_level: 2 })],
      catalog,
    );
    const byLabel = Object.fromEntries(rows.map((r) => [r.label, r.values[0]]));
    expect(byLabel.Universe).toBe("Custom: SPY TLT");
    expect(byLabel.Risk).toBe("2 (old 1–5 scale)");
  });

  it("shows each run's own period and holdout, which can differ from the shared dates", () => {
    const rows = settingRows(
      [run({ holdout_years: 2 }), run({}, { first_date: "2021-01-04", last_date: "2024-06-28" })],
      catalog,
    );
    const byLabel = Object.fromEntries(rows.map((r) => [r.label, r]));
    expect(byLabel["Own period"].values).toEqual(["2019-01-02 → 2023-12-29", "2021-01-04 → 2024-06-28"]);
    expect(byLabel.Holdout.values).toEqual(["2y", "None"]);
  });
});

function measured(over: Partial<ComparedRun>): ComparedRun {
  return { ...run({}), summary: { sharpe: 0.8, end_value: 15_000, beta: 0.4 }, ...over };
}

const comparison = (runs: ComparedRun[]): Comparison => ({
  shared_window: { first_date: "2019-01-02", last_date: "2023-12-29", notice: null },
  dates: [],
  benchmark: { symbol: "SPY", summary: { sharpe: 0.6, end_value: 14_000 }, growth: [], drawdown: [] },
  runs,
});

describe("compareMetricRows", () => {
  it("leads with each run's Sharpe edge, toned by its sign, neutral for a run never ranked", () => {
    const [edge] = compareMetricRows(
      comparison([
        measured({ sharpe_edge: 0.2 }),
        measured({ sharpe_edge: -0.1 }),
        measured({ sharpe_edge: 0.4, biased: true, ranked: false }),
        measured({ sharpe_edge: 0.5, old_scoring: true, ranked: false }),
        measured({ sharpe_edge: null, ranked: false }),
      ]),
    );
    expect(edge.label).toBe("Sharpe edge");
    expect(edge.runs).toEqual([
      { text: "+0.20", tone: "better" },
      { text: "-0.10", tone: "worse" },
      { text: "+0.40", tone: "neutral" },
      { text: "+0.50", tone: "neutral" },
      { text: "–", tone: "neutral" },
    ]);
  });

  it("leaves a ranked run's zero edge neutral: level with the benchmark, neither better nor worse", () => {
    const [edge] = compareMetricRows(comparison([measured({ sharpe_edge: 0 }), measured({ sharpe_edge: 0.1 })]));
    expect(edge.runs[0]).toEqual({ text: "0.00", tone: "neutral" });
  });

  it("puts each figure beside the benchmark's, whose beta and correlation are one", () => {
    const rows = Object.fromEntries(
      compareMetricRows(comparison([measured({}), measured({ summary: null })])).map((r) => [r.label, r]),
    );
    expect(rows.Sharpe.runs.map((c) => c.text)).toEqual(["0.80", "–"]);
    expect(rows.Sharpe.benchmark).toBe("0.60");
    expect(rows["$10,000 became"].runs[0].text).toBe("$15,000");
    expect(rows["$10,000 became"].benchmark).toBe("$14,000");
    expect([rows.Beta.runs[0].text, rows.Beta.benchmark]).toEqual(["0.40", "1.00"]);
  });
});

describe("rankLabels", () => {
  it("numbers only the ranked runs, in order", () => {
    const labels = rankLabels([
      measured({ ranked: true }),
      measured({ ranked: true }),
      measured({ ranked: false }),
      measured({ ranked: false, biased: true }),
    ]);
    expect(labels).toEqual(["#1", "#2", null, null]);
  });

  it("numbers nothing when no run is ranked, as when every run is biased", () => {
    expect(rankLabels([measured({ ranked: false, biased: true }), measured({ ranked: false, biased: true })]))
      .toEqual([null, null]);
  });
});

const dates = ["2020-12-30", "2020-12-31", "2021-01-04", "2021-06-30", "2021-12-31"];

describe("yearEndRows", () => {
  it("takes each series' value on each year's last date", () => {
    const rows = yearEndRows(dates, [[1, 2, 3, 4, 5], [10, 20, 30, 40, 50]]);
    expect(rows).toEqual([
      { label: "2020-12-31", values: [2, 20] },
      { label: "2021-12-31", values: [5, 50] },
    ]);
  });
});

describe("yearDrawdownRows", () => {
  it("takes each series' worst drawdown in each year", () => {
    const rows = yearDrawdownRows(dates, [[0, -0.1, -0.05, -0.2, 0], [-0.3, 0, 0, -0.01, -0.02]]);
    expect(rows).toEqual([
      { label: "2020", values: [-0.1, -0.3] },
      { label: "2021", values: [-0.2, -0.02] },
    ]);
  });
});
