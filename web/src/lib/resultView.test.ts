import { describe, expect, it } from "vitest";
import {
  configPills,
  holdingBars,
  holdoutSummary,
  kpiTiles,
  logAxis,
  metricRows,
  rolling12,
  yearlyRows,
} from "./resultView";
import type { Catalog, HoldoutSection, Report } from "./types";

/** A report with only what a test sets; the rest is the smallest valid shape. */
function report(over: Partial<Report> = {}): Report {
  return {
    config: {} as Report["config"],
    summary: {},
    benchmark: { symbol: "SPY", summary: {} },
    verdict: {
      comparable: true,
      better_risk_adjusted: true,
      sharpe: 0.84,
      benchmark_sharpe: 0.56,
      cagr_difference: -0.02,
    },
    data_window: { first_date: "2016-06-01", last_date: "2026-11-27", notice: null },
    series: { dates: [], equity: [], benchmark: [], drawdown: [], benchmark_drawdown: [], exposure: [] },
    monthly_returns: [],
    trades: [],
    trades_truncated: false,
    final_positions: [],
    final_cash: 0,
    warnings: [],
    ...over,
  };
}

const row = (r: Report, label: string) => metricRows(r).find((m) => m.label === label);

describe("the metrics table", () => {
  it("gives Sharpe for the strategy and the benchmark, and the difference, higher being better", () => {
    const r = report({
      summary: { sharpe: 0.84 },
      benchmark: { symbol: "SPY", summary: { sharpe: 0.56 } },
    });
    expect(row(r, "Sharpe")).toEqual({
      label: "Sharpe",
      strategy: "0.84",
      benchmark: "0.56",
      delta: "+0.28",
      tone: "better",
    });
  });

  it("gives a percentage's difference in points, and a calmer volatility as the better one", () => {
    const r = report({
      summary: { volatility: 0.068 },
      benchmark: { symbol: "SPY", summary: { volatility: 0.138 } },
    });
    expect(row(r, "Volatility")).toMatchObject({
      strategy: "6.8%",
      benchmark: "13.8%",
      delta: "-7.0 pp",
      tone: "better",
    });
  });

  it("counts a shallower worst fall as better", () => {
    const r = report({
      summary: { max_drawdown: -0.133 },
      benchmark: { symbol: "SPY", summary: { max_drawdown: -0.34 } },
    });
    expect(row(r, "Max drawdown")).toMatchObject({
      strategy: "-13.3%",
      benchmark: "-34.0%",
      delta: "+20.7 pp",
      tone: "better",
    });
  });

  it("gives the longest time under water in months, shorter being better", () => {
    const r = report({
      summary: { max_drawdown_days: 426 },
      benchmark: { symbol: "SPY", summary: { max_drawdown_days: 578 } },
    });
    expect(row(r, "Drawdown duration")).toMatchObject({
      strategy: "14 mo",
      benchmark: "19 mo",
      delta: "-5 mo",
      tone: "better",
    });
  });

  it("counts a return above the benchmark's as better, and below it as worse", () => {
    const r = report({
      summary: { total_return: 1.18, cagr: 0.057 },
      benchmark: { symbol: "SPY", summary: { total_return: 0.789, cagr: 0.078 } },
    });
    expect(row(r, "Total return")).toMatchObject({ delta: "+39.1 pp", tone: "better" });
    expect(row(r, "CAGR")).toMatchObject({ delta: "-2.1 pp", tone: "worse" });
  });

  it("gives two months under water as months", () => {
    const r = report({
      summary: { max_drawdown_days: 60 },
      benchmark: { symbol: "SPY", summary: { max_drawdown_days: 59 } },
    });
    expect(row(r, "Drawdown duration")).toMatchObject({ strategy: "2 mo", benchmark: "59 d" });
  });

  it("gives a time under water of under two months in days", () => {
    const r = report({
      summary: { max_drawdown_days: 45 },
      benchmark: { symbol: "SPY", summary: { max_drawdown_days: 30 } },
    });
    expect(row(r, "Drawdown duration")).toMatchObject({
      strategy: "45 d",
      benchmark: "30 d",
      delta: "+15 d",
      tone: "worse",
    });
  });

  it("gives the best and worst month, the benchmark's from its daily values", () => {
    const r = report({
      monthly_returns: [
        { month: "2020-01", return: 0.02 },
        { month: "2020-02", return: -0.041 },
        { month: "2020-03", return: 0.061 },
      ],
      series: {
        // SPY from 100: to 110 by January's end (+10%, from the first value, not a month end),
        // 88 by February's (-20%), 92.4 by March's (+5%).
        dates: ["2020-01-02", "2020-01-31", "2020-02-14", "2020-02-28", "2020-03-31"],
        benchmark: [100, 110, 95, 88, 92.4],
        equity: [], drawdown: [], benchmark_drawdown: [], exposure: [],
      },
    });
    expect(row(r, "Best month")).toMatchObject({ strategy: "+6.1%", benchmark: "+10.0%" });
    expect(row(r, "Worst month")).toMatchObject({ strategy: "-4.1%", benchmark: "-20.0%" });
  });

  it("starts the benchmark's first month from its first value when the series opens with gaps", () => {
    const r = report({
      monthly_returns: [{ month: "2020-01", return: 0.02 }],
      series: {
        // SPY has no value for the first two days, then 100, 110 by January's end (+10%) and
        // 88 by February's (-20%).
        dates: ["2020-01-02", "2020-01-03", "2020-01-06", "2020-01-31", "2020-02-28"],
        benchmark: [null, null, 100, 110, 88],
        equity: [], drawdown: [], benchmark_drawdown: [], exposure: [],
      },
    });
    expect(row(r, "Best month")).toMatchObject({ benchmark: "+10.0%" });
    expect(row(r, "Worst month")).toMatchObject({ benchmark: "-20.0%" });
  });

  it("lists every measure the engine saves, in the design's order", () => {
    expect(metricRows(report()).map((m) => m.label)).toEqual([
      "Total return",
      "CAGR",
      "Volatility",
      "Sharpe",
      "Sortino",
      "Max drawdown",
      "Drawdown duration",
      "Calmar",
      "Beta",
      "Alpha",
      "Correlation",
      "Best month",
      "Worst month",
      "Fees + slippage",
      "Trades · turnover",
    ]);
  });

  it("shows the interest earned on cash after the fees, and leaves it out of an older report", () => {
    const r = report({ summary: { total_fees: 0, total_slippage: 12.4, total_interest: 431.7 } });
    const labels = metricRows(r).map((m) => m.label);
    expect(labels.slice(labels.indexOf("Fees + slippage"))).toEqual([
      "Fees + slippage",
      "Interest on cash",
      "Trades · turnover",
    ]);
    expect(row(r, "Interest on cash")).toMatchObject({ strategy: "$432", benchmark: "–", delta: "" });
    // Fully invested throughout still says so, rather than looking like an older report.
    expect(row(report({ summary: { total_interest: 0 } }), "Interest on cash")?.strategy).toBe("$0");
    expect(row(report({ summary: { total_fees: 0 } }), "Interest on cash")).toBeUndefined();
  });

  it("shows a dash and no difference for a measure an older report never saved", () => {
    const r = report({
      summary: { sharpe: 0.84 },
      benchmark: { symbol: "SPY", summary: { sharpe: 0.56 } },
    });
    expect(row(r, "Sortino")).toEqual({
      label: "Sortino",
      strategy: "–",
      benchmark: "–",
      delta: "",
      tone: "neutral",
    });
  });
});

/** One value at the end of each month from January 2020, so month i ends on the 28th. */
function monthly(strategy: (number | null)[], benchmark: (number | null)[]): Report["series"] {
  const dates = strategy.map((_, i) => {
    const y = 2020 + Math.floor(i / 12);
    const m = String((i % 12) + 1).padStart(2, "0");
    return `${y}-${m}-28`;
  });
  return {
    dates,
    equity: strategy as number[],
    benchmark,
    drawdown: [],
    benchmark_drawdown: [],
    exposure: [],
  };
}

const flat = (n: number) => Array<number>(n).fill(100);

describe("rolling 12-month return against the benchmark", () => {
  it("measures each window between month ends a year apart, and counts those ahead", () => {
    // From 100 a year earlier: the strategy reaches 110 then 105, SPY 105 then 108.
    const r = report({ series: monthly([...flat(12), 110, 105], [...flat(12), 105, 108]) });
    const { windows, ahead } = rolling12(r);
    expect(windows.map((w) => w.end)).toEqual(["2021-01-28", "2021-02-28"]);
    expect(windows[0].strategy).toBeCloseTo(0.1);
    expect(windows[0].benchmark).toBeCloseTo(0.05);
    expect(windows[0].excess).toBeCloseTo(0.05);
    expect(windows[1].excess).toBeCloseTo(-0.03);
    expect(ahead).toBe(1);
  });

  it("skips a window the benchmark has no value to start from", () => {
    const r = report({
      series: monthly([...flat(12), 110, 105], [null, ...flat(11), 105, 108]),
    });
    expect(rolling12(r).windows.map((w) => w.end)).toEqual(["2021-02-28"]);
  });

  it("doesn't count a window level with the benchmark as ahead", () => {
    const r = report({ series: monthly([...flat(12), 110], [...flat(12), 110]) });
    expect(rolling12(r)).toMatchObject({ windows: [{ excess: 0 }], ahead: 0 });
  });

  it("measures a window from the month end exactly a year before", () => {
    // Eleven months back the strategy stood at 50, twelve back at 100: only 100 is right.
    const r = report({ series: monthly([100, 50, ...flat(10), 120], flat(13)) });
    expect(rolling12(r).windows[0].strategy).toBeCloseTo(0.2);
  });

  it("has no windows for a run shorter than a year and a month", () => {
    const r = report({ series: monthly(flat(12), flat(12)) });
    expect(rolling12(r)).toEqual({ windows: [], ahead: 0 });
  });
});

function section(better: boolean | null, first: string, last: string): HoldoutSection {
  return {
    first_date: first,
    last_date: last,
    summary: {},
    benchmark: { summary: {} },
    verdict: {
      comparable: better != null,
      better_risk_adjusted: better,
      sharpe: better == null ? null : 0.8,
      benchmark_sharpe: 0.6,
      cagr_difference: 0,
    },
  };
}

const withHoldout = (inSample: boolean | null, holdout: boolean | null) =>
  report({
    in_sample: section(inSample, "2016-06-01", "2024-11-26"),
    holdout: section(holdout, "2024-11-27", "2026-11-27"),
  });

describe("the holdout summary", () => {
  it.each([
    [true, true, "Both periods beat SPY risk-adjusted, so the result is not only a product of the years it was tuned on."],
    [true, false, "Better than SPY risk-adjusted in-sample but not in the holdout, so the result may be fitted to the years it was tuned on."],
    [false, true, "Worse than SPY risk-adjusted in-sample, better in the holdout."],
    [false, false, "Neither period beat SPY risk-adjusted."],
    [true, null, "The holdout can't be compared with SPY risk-adjusted: a Sharpe ratio is undefined there."],
    [null, true, "The in-sample period can't be compared with SPY risk-adjusted: a Sharpe ratio is undefined there."],
    [null, null, "Neither period can be compared with SPY risk-adjusted: a Sharpe ratio is undefined in both."],
  ])("in-sample better %s, holdout better %s", (inSample, holdout, line) => {
    expect(holdoutSummary(withHoldout(inSample, holdout))).toBe(line);
  });

  it("names the benchmark the run was measured against", () => {
    const r = { ...withHoldout(false, false), benchmark: { symbol: "QQQ", summary: {} } };
    expect(holdoutSummary(r)).toBe("Neither period beat QQQ risk-adjusted.");
  });

  it("is absent when either section is missing", () => {
    expect(holdoutSummary({ ...withHoldout(true, true), in_sample: null })).toBeNull();
    expect(holdoutSummary({ ...withHoldout(true, true), holdout: null })).toBeNull();
  });

  it("is absent for a run with no holdout, or one saved before holdouts existed", () => {
    expect(holdoutSummary(report({ in_sample: null, holdout: null }))).toBeNull();
    expect(holdoutSummary(report())).toBeNull();
  });
});

describe("holdings at the end", () => {
  const r = report({
    summary: { end_value: 10_000 },
    final_positions: [
      { symbol: "GLD", shares: 5, value: 2_000, weight: 0.2 },
      { symbol: "SPY", shares: 7.5, value: 4_000, weight: 0.4 },
      { symbol: "IEF", shares: 30, value: 3_000, weight: 0.3 },
    ],
    final_cash: 1_000,
  });

  it("puts the largest first, cash last, each bar sized against the largest", () => {
    expect(holdingBars(r).map((h) => [h.symbol, h.weight, h.bar])).toEqual([
      ["SPY", 0.4, 1],
      ["IEF", 0.3, 0.75],
      ["GLD", 0.2, 0.5],
      ["Cash", 0.1, 0.25],
    ]);
  });

  it("keeps each holding's shares and value, and cash has no shares", () => {
    expect(holdingBars(r)[0]).toMatchObject({ shares: 7.5, value: 4_000 });
    expect(holdingBars(r)[3]).toMatchObject({ shares: null, value: 1_000 });
  });

  it("leaves cash out of the bars when the run ends fully invested", () => {
    const invested = report({
      summary: { end_value: 100 },
      final_positions: [{ symbol: "SPY", shares: 1, value: 100, weight: 1 }],
      final_cash: 0,
    });
    expect(holdingBars(invested).map((h) => h.symbol)).toEqual(["SPY"]);
  });

  it("leaves out cash under a cent, which is rounding", () => {
    const crumbs = report({
      summary: { end_value: 100 },
      final_positions: [{ symbol: "SPY", shares: 1, value: 100, weight: 1 }],
      final_cash: 0.004,
    });
    expect(holdingBars(crumbs).map((h) => h.symbol)).toEqual(["SPY"]);
  });

  it("is only cash when the run ends with nothing held", () => {
    const allCash = report({ summary: { end_value: 500 }, final_cash: 500 });
    expect(holdingBars(allCash)).toEqual([
      { symbol: "Cash", shares: null, value: 500, weight: 1, bar: 1 },
    ]);
  });
});

describe("the year-by-year tables behind the drawdown and exposure charts", () => {
  const r = report({
    series: {
      dates: ["2020-03-02", "2020-06-30", "2020-12-31", "2021-01-04", "2021-12-31"],
      equity: [],
      benchmark: [],
      drawdown: [0, -0.12, -0.03, -0.05, 0],
      benchmark_drawdown: [null, -0.3, -0.1, -0.02, -0.04],
      exposure: [1, 0.5, 0.75, 0.2, 0.4],
    },
  });

  it("gives each year's worst drawdown for both, and its average exposure", () => {
    expect(yearlyRows(r)).toEqual([
      { year: "2020", drawdown: -0.12, benchmarkDrawdown: -0.3, exposure: 0.75 },
      { year: "2021", drawdown: -0.05, benchmarkDrawdown: -0.04, exposure: expect.closeTo(0.3) },
    ]);
  });

  it("has no rows for a report with no dates", () => {
    expect(yearlyRows(report())).toEqual([]);
  });

  it("has no exposure for a report saved without its exposure series", () => {
    const old = report({ series: { ...r.series, exposure: [] } as Report["series"] });
    expect(yearlyRows(old).map((y) => y.exposure)).toEqual([null, null]);
  });
});

describe("the phone's headline tiles", () => {
  const r = report({
    summary: { sharpe: 0.84, cagr: 0.057, volatility: 0.068, max_drawdown: -0.133, beta: 0.38,
      average_exposure: 0.71 },
    benchmark: {
      symbol: "SPY",
      summary: { sharpe: 0.56, cagr: 0.078, volatility: 0.138, max_drawdown: -0.34 },
    },
  });

  it("compares each with the benchmark in a word", () => {
    expect(kpiTiles(r)).toEqual([
      { label: "Sharpe", value: "0.84", benchmark: "0.56", word: "Better", tone: "better" },
      { label: "CAGR", value: "5.7%", benchmark: "7.8%", word: "Lower", tone: "worse" },
      { label: "Volatility", value: "6.8%", benchmark: "13.8%", word: "Calmer", tone: "better" },
      { label: "Max drawdown", value: "-13.3%", benchmark: "-34.0%", word: "Shallower",
        tone: "better" },
      { label: "Beta", value: "0.38", benchmark: "1.00", word: "Lower", tone: "neutral" },
      { label: "Exposure", value: "71%", benchmark: "100%", word: "Less in", tone: "neutral" },
    ]);
  });

  it("words the other side of each comparison", () => {
    const flipped = report({
      summary: { sharpe: 0.4, cagr: 0.09, volatility: 0.2, max_drawdown: -0.5, beta: 1.2,
        average_exposure: 1 },
      benchmark: r.benchmark,
    });
    expect(kpiTiles(flipped).map((k) => [k.word, k.tone])).toEqual([
      ["Worse", "worse"],
      ["Higher", "better"],
      ["Choppier", "worse"],
      ["Deeper", "worse"],
      ["Higher", "neutral"],
      ["Fully in", "neutral"],
    ]);
  });

  it("counts an exposure that rounds to 100% as fully in", () => {
    const r = report({ summary: { average_exposure: 0.997 } });
    expect(kpiTiles(r).find((k) => k.label === "Exposure")).toMatchObject({
      value: "100%",
      word: "Fully in",
    });
  });

  it("has no word where an older report lacks the figure", () => {
    expect(kpiTiles(report()).every((k) => k.word === "" && k.tone === "neutral")).toBe(true);
  });
});

describe("the settings pills under a result's title", () => {
  const catalog = {
    strategies: [
      {
        key: "sma_trend",
        label: "Trend following (moving average)",
        params_schema: { properties: { sma_days: { type: "integer", title: "Sma Days" } } },
      },
    ],
    universes: [{ key: "multi_asset", label: "Multi-asset" }],
  } as unknown as Catalog;
  const config = (over: Partial<Report["config"]>): Report =>
    report({
      holdout: section(true, "2024-11-27", "2026-11-27"),
      config: {
        strategy: "sma_trend",
        params: { sma_days: 200 },
        universe: { preset: "multi_asset" },
        symbols: ["SPY", "QQQ", "GLD"],
        rebalance: "monthly",
        risk_level: 5,
        costs: { fee_bps: 2, slippage_bps: 3 },
        benchmark: "SPY",
        holdout_years: 2,
        ...over,
      } as Report["config"],
    });

  it("names the strategy, its settings, the universe, rebalancing, risk, costs and holdout", () => {
    expect(configPills(config({}), catalog)).toEqual([
      "Trend following (moving average)",
      "Sma Days 200",
      "Multi-asset · 3",
      "Monthly",
      "Risk 5",
      "Costs 5 bps",
      "Holdout 2y",
    ]);
  });

  it("names a custom list, the old risk scale, no rebalancing and another benchmark", () => {
    const pills = configPills(
      config({
        universe: { symbols: ["AAPL", "MSFT"] },
        symbols: ["AAPL", "MSFT"],
        rebalance: "never",
        legacy_risk_level: 3,
        benchmark: "QQQ",
        holdout_years: null,
      }),
      catalog,
    );
    expect(pills).toEqual([
      "Trend following (moving average)",
      "Sma Days 200",
      "Custom: AAPL MSFT",
      "No rebalancing",
      "Risk 3 (old 1–5 scale)",
      "Costs 5 bps",
      "Against QQQ",
    ]);
  });

  it("shows a holdout only where the report has a holdout section", () => {
    const noSection = { ...config({}), holdout: undefined };
    expect(configPills(noSection, catalog)).not.toContain("Holdout 2y");
  });

  it("shortens a long custom list to its first symbols and a count", () => {
    const symbols = ["AAPL", "MSFT", "NVDA", "AMZN", "META", "GOOGL", "TSLA"];
    const pills = configPills(config({ universe: { symbols }, symbols }), catalog);
    expect(pills).toContain("Custom: AAPL MSFT NVDA AMZN +3");
  });

  it("shows a custom list of five in full", () => {
    const symbols = ["AAPL", "MSFT", "NVDA", "AMZN", "META"];
    const pills = configPills(config({ universe: { symbols }, symbols }), catalog);
    expect(pills).toContain("Custom: AAPL MSFT NVDA AMZN META");
  });

  it("names the always held core on the result", () => {
    const pills = configPills(config({ params: { core: ["GLD", "SPY"] } }), catalog);
    expect(pills).toContain("Core: GLD, SPY");
  });

  it("names a setting that is on or off", () => {
    const pills = configPills(config({ params: { sma_days: 200, long_only: false } }), catalog);
    expect(pills.slice(1, 3)).toEqual(["Sma Days 200", "long_only off"]);
  });

  it("falls back to the saved keys before the catalogue loads, and skips a weights table", () => {
    const pills = configPills(
      config({ strategy: "fixed_weights", params: { weights: { SPY: 0.6, TLT: 0.4 } } }),
      undefined,
    );
    expect(pills.slice(0, 3)).toEqual(["fixed_weights", "multi_asset · 3", "Monthly"]);
  });
});

describe("the growth chart's log-scale axis", () => {
  it("steps 1-2-5 across a wide range, from below the lowest value to above the highest", () => {
    expect(logAxis([3_500, 9_000, 17_500])).toEqual({
      domain: [2_000, 20_000],
      ticks: [2_000, 5_000, 10_000, 20_000],
    });
  });

  it("steps more finely across a narrow range", () => {
    expect(logAxis([8_100, 11_200])).toEqual({
      domain: [8_000, 12_000],
      ticks: [8_000, 10_000, 12_000],
    });
  });

  it("switches to the 1-2-5 steps where the highest value is three times the lowest", () => {
    expect(logAxis([1_000, 2_900])).toEqual({
      domain: [1_000, 3_000],
      ticks: [1_000, 1_200, 1_500, 2_000, 2_500, 3_000],
    });
    expect(logAxis([1_000, 3_000])).toEqual({ domain: [1_000, 5_000], ticks: [1_000, 2_000, 5_000] });
  });

  it("ends the axis on a value that is itself a tick", () => {
    expect(logAxis([2_000, 20_000])?.domain).toEqual([2_000, 20_000]);
  });

  it("ignores missing values, and has no axis without a positive one", () => {
    expect(logAxis([null, 9_000, 11_000])?.domain).toEqual([8_000, 12_000]);
    expect(logAxis([null, 0])).toBeNull();
  });
});
