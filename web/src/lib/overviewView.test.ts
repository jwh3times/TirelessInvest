import { describe, expect, it } from "vitest";
import { prefillFromQuery } from "./labPrefill";
import {
  activity,
  comparedGrowth,
  dialNote,
  leaderboard,
  mapStartColumn,
  oneRunGrowth,
  researchMap,
  riskBars,
  roadToPaperTrading,
  topRuns,
} from "./overviewView";
import type {
  Catalog,
  ComparedRun,
  Comparison,
  RankedRun,
  ResearchSummary,
  RiskSettings,
  StrategyInfo,
  Verdict,
} from "./types";

const risk = (max: number, vol: number | null, cash = 0): RiskSettings => ({
  max_position_weight: max,
  target_volatility: vol,
  vol_lookback_days: 63,
  cash_buffer: cash,
});

const strategy = (key: string, label: string, available = true): StrategyInfo => ({
  key,
  label,
  description: "",
  default_rebalance: "monthly",
  params_schema: {},
  available,
});

const universe = (key: string, label: string, survivorship_biased = false) => ({
  key,
  label,
  description: "",
  symbols: ["SPY"],
  survivorship_biased,
  first_dates: {},
});

// The catalogue as the API serves it, trimmed to what Overview reads.
const catalog: Catalog = {
  strategies: [
    strategy("fixed_weights", "Fixed allocation"),
    strategy("momentum", "Momentum rotation"),
    strategy("mean_reversion", "Mean reversion", false),
  ],
  universes: [
    universe("sp500", "S&P 500"),
    universe("multi_asset", "Multi-asset"),
    universe("mega_caps", "Mega caps", true),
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

const noRuns: ResearchSummary = {
  ranking: [],
  biased: [],
  old_scoring: [],
  strategies: {},
  grid: [],
  feed: [],
  top_runs: [],
  road: null,
};

const everything = { canRun: true, canUseCustomUniverse: true };

describe("the research map", () => {
  it("shows one Mixes column and only links eligible strategies to the mix form", () => {
    const capable = { ...catalog, strategies: [
      { ...catalog.strategies[0], supports_mix: true }, catalog.strategies[1],
    ] };
    const map = researchMap(noRuns, capable, { ...everything, canUseCustomUniverse: false }, false);
    expect(map.columns.filter((c) => c.key === "mix").map((c) => c.label)).toEqual(["Mixes"]);
    expect(cellAt(map, "momentum", "mix")).toEqual({ kind: "untried" });
    expect(cellAt(map, "fixed_weights", "mix")).toEqual({
      kind: "untriedRunnable", link: "/lab?strategy=fixed_weights&universe=mix",
    });
    const mix = run("a", 0.2, { strategy: "fixed_weights", universe: "mix", mix_label: "QQQ 60 / GLD 40" });
    const summary = { ...noRuns, ranking: [mix], grid: [
      { strategy: mix.strategy, universe: "mix", biased: false, runs: 2, old_scoring: 0, best_sharpe_edge: 0.2 },
    ] };
    const tried = researchMap(summary, capable, everything, false);
    expect(tried.columns.filter((c) => c.key === "mix")).toHaveLength(1);
    expect(cellAt(tried, "fixed_weights", "mix")).toMatchObject({ kind: "tried", runs: "2 runs" });
    expect(leaderboard(summary, capable, false).rows[0].note).toContain("QQQ 60 / GLD 40");
  });

  it("offers + Run on an empty cell, opening New backtest with its strategy and universe", () => {
    const map = researchMap(noRuns, catalog, everything, false);
    const momentum = map.rows.find((r) => r.strategy === "momentum")!;
    const col = map.columns.findIndex((c) => c.key === "sp500");
    const cell = momentum.cells[col];
    expect(cell.kind).toBe("untriedRunnable");
    const link = cell.kind === "untriedRunnable" ? cell.link : "";
    expect(link.startsWith("/lab?")).toBe(true);
    const ctx = { catalog, canUseCustomUniverse: true, today: "2026-12-02" };
    const { form, notes } = prefillFromQuery(new URLSearchParams(link.slice(5)), ctx);
    expect(notes).toEqual([]);
    // Neither is what the form starts on by default: fixed_weights on multi_asset.
    expect(form.strategy).toBe("momentum");
    expect(form.preset).toBe("sp500");
  });

  const tried: ResearchSummary = {
    ...noRuns,
    grid: [
      { strategy: "momentum", universe: "sp500", biased: false, runs: 3, old_scoring: 0, best_sharpe_edge: 0.11 },
      { strategy: "momentum", universe: "multi_asset", biased: false, runs: 1, old_scoring: 0, best_sharpe_edge: -0.3 },
      { strategy: "momentum", universe: "mega_caps", biased: true, runs: 2, old_scoring: 0, best_sharpe_edge: 0.36 },
      { strategy: "fixed_weights", universe: "sp500", biased: false, runs: 2, old_scoring: 0, best_sharpe_edge: null },
    ],
  };
  const cellAt = (map: ReturnType<typeof researchMap>, strategy: string, universe: string) =>
    map.rows.find((r) => r.strategy === strategy)!.cells[
      map.columns.findIndex((c) => c.key === universe)
    ];

  it("shows a tried cell's best Sharpe edge, signed, and its run count", () => {
    const map = researchMap(tried, catalog, everything, false);
    expect(cellAt(map, "momentum", "sp500")).toMatchObject({
      kind: "tried",
      edge: "+0.11",
      runs: "3 runs",
      tone: "better",
    });
    expect(cellAt(map, "momentum", "multi_asset")).toMatchObject({
      kind: "tried",
      edge: "-0.30",
      runs: "1 run",
      tone: "worse",
    });
  });

  it("shows a dash for a tried cell none of whose runs could be compared", () => {
    const map = researchMap(tried, catalog, everything, false);
    expect(cellAt(map, "fixed_weights", "sp500")).toMatchObject({
      kind: "tried",
      edge: "–",
      runs: "2 runs",
      tone: "neutral",
    });
  });

  it("shades a cell more strongly the further its edge is from zero, full at 0.4", () => {
    const map = researchMap(tried, catalog, everything, false);
    const strength = (u: string) => {
      const cell = cellAt(map, "momentum", u);
      return cell.kind === "tried" ? cell.strength : NaN;
    };
    expect(strength("sp500")).toBeCloseTo(0.275);
    expect(strength("multi_asset")).toBeCloseTo(0.75);
    const huge = researchMap(
      { ...noRuns, grid: [{ ...tried.grid[0], best_sharpe_edge: 1.2 }] },
      catalog,
      everything,
      false,
    );
    const cell = cellAt(huge, "momentum", "sp500");
    expect(cell.kind === "tried" && cell.strength).toBe(1);
  });

  it("hides a biased cell's edge behind Not ranked until biased universes are included", () => {
    const hidden = cellAt(researchMap(tried, catalog, everything, false), "momentum", "mega_caps");
    expect(hidden).toMatchObject({ kind: "notRanked", runs: "2 runs · biased" });
    expect(JSON.stringify(hidden)).not.toContain("0.36");
    const shown = cellAt(researchMap(tried, catalog, everything, true), "momentum", "mega_caps");
    expect(shown).toMatchObject({ kind: "tried", edge: "+0.36", runs: "2 runs · biased", biased: true });
  });

  it("says when some or all of a cell's runs have old scoring, which its edge leaves out", () => {
    const grid = (old_scoring: number, edge: number | null, biased = false): ResearchSummary => ({
      ...noRuns,
      grid: [
        {
          strategy: "momentum",
          universe: biased ? "mega_caps" : "sp500",
          biased,
          runs: 3,
          old_scoring,
          best_sharpe_edge: edge,
        },
      ],
    });
    const cell = (summary: ResearchSummary, universe = "sp500") =>
      cellAt(researchMap(summary, catalog, everything, true), "momentum", universe);
    expect(cell(grid(1, 0.2))).toMatchObject({
      kind: "tried",
      edge: "+0.20",
      runs: "3 runs · 1 old scoring",
    });
    expect(cell(grid(3, null))).toEqual({ kind: "notRanked", runs: "3 runs · old scoring" });
    expect(cell(grid(3, null, true), "mega_caps")).toEqual({
      kind: "notRanked",
      runs: "3 runs · old scoring · biased",
    });
  });

  it("never colours a biased cell as a win or a loss, even with biased universes included", () => {
    const shown = cellAt(researchMap(tried, catalog, everything, true), "momentum", "mega_caps");
    expect(shown).toMatchObject({ tone: "neutral", strength: 0 });
  });

  it("marks a biased universe's column", () => {
    const map = researchMap(noRuns, catalog, everything, false);
    expect(map.columns.find((c) => c.key === "mega_caps")).toMatchObject({
      label: "Mega caps · biased",
      biased: true,
    });
    expect(map.columns.find((c) => c.key === "sp500")).toMatchObject({ label: "S&P 500", biased: false });
  });

  it("ends with a Custom column, holding custom-list runs and offering + Run on custom lists", () => {
    const custom: ResearchSummary = {
      ...noRuns,
      grid: [{ strategy: "momentum", universe: "custom", biased: false, runs: 4, old_scoring: 0, best_sharpe_edge: 0.2 }],
    };
    const map = researchMap(custom, catalog, everything, false);
    expect(map.columns.map((c) => c.key)).toEqual(["sp500", "multi_asset", "mega_caps", "custom"]);
    expect(map.columns.at(-1)).toMatchObject({ label: "Custom", biased: false });
    expect(cellAt(map, "momentum", "custom")).toMatchObject({ kind: "tried", edge: "+0.20" });
    const empty = cellAt(map, "fixed_weights", "custom");
    expect(empty.kind).toBe("untriedRunnable");
    const ctx = { catalog, canUseCustomUniverse: true, today: "2026-12-02" };
    const link = empty.kind === "untriedRunnable" ? empty.link : "";
    const { form } = prefillFromQuery(new URLSearchParams(link.slice(5)), ctx);
    expect(form.universeMode).toBe("custom");
  });

  it("offers no + Run on custom lists to a user who can't use them", () => {
    const map = researchMap(noRuns, catalog, { canRun: true, canUseCustomUniverse: false }, false);
    expect(cellAt(map, "momentum", "custom")).toEqual({ kind: "untried" });
    expect(cellAt(map, "momentum", "sp500").kind).toBe("untriedRunnable");
  });

  it("lists a strategy the user can't run only when they already have runs with it", () => {
    const without = researchMap(noRuns, catalog, everything, false);
    expect(without.rows.map((r) => r.strategy)).toEqual(["fixed_weights", "momentum"]);
    const withRuns: ResearchSummary = {
      ...noRuns,
      grid: [{ strategy: "mean_reversion", universe: "sp500", biased: false, runs: 1, old_scoring: 0, best_sharpe_edge: -0.25 }],
    };
    const map = researchMap(withRuns, catalog, everything, false);
    expect(map.rows.map((r) => r.strategy)).toEqual(["fixed_weights", "momentum", "mean_reversion"]);
    expect(cellAt(map, "mean_reversion", "sp500")).toMatchObject({ kind: "tried", edge: "-0.25" });
    // Its other cells offer nothing to run.
    expect(cellAt(map, "mean_reversion", "multi_asset")).toEqual({ kind: "untried" });
  });

  it("offers no + Run anywhere to a user who can't run backtests", () => {
    const withRuns: ResearchSummary = {
      ...noRuns,
      grid: [{ strategy: "momentum", universe: "sp500", biased: false, runs: 1, old_scoring: 0, best_sharpe_edge: 0.1 }],
    };
    const map = researchMap(withRuns, catalog, { canRun: false, canUseCustomUniverse: true }, false);
    expect(map.rows.map((r) => r.strategy)).toEqual(["momentum"]);
    expect(map.rows[0].cells.filter((c) => c.kind === "untriedRunnable")).toEqual([]);
  });

  it("keeps runs on a strategy or universe the catalogue no longer lists, by their keys", () => {
    const retired: ResearchSummary = {
      ...noRuns,
      grid: [{ strategy: "old_strategy", universe: "old_preset", biased: false, runs: 2, old_scoring: 0, best_sharpe_edge: 0.05 }],
    };
    const map = researchMap(retired, catalog, everything, false);
    expect(map.columns.map((c) => c.key)).toEqual([
      "sp500",
      "multi_asset",
      "mega_caps",
      "old_preset",
      "custom",
    ]);
    expect(map.rows.at(-1)).toMatchObject({ strategy: "old_strategy", label: "old_strategy" });
    expect(cellAt(map, "old_strategy", "old_preset")).toMatchObject({ kind: "tried", edge: "+0.05" });
    expect(cellAt(map, "old_strategy", "sp500")).toEqual({ kind: "untried" });
    expect(cellAt(map, "momentum", "old_preset")).toEqual({ kind: "untried" });
  });

  it("gives a retired universe one column, however many strategies tried it", () => {
    const retired: ResearchSummary = {
      ...noRuns,
      grid: [
        { strategy: "momentum", universe: "old_preset", biased: false, runs: 1, old_scoring: 0, best_sharpe_edge: 0.1 },
        { strategy: "fixed_weights", universe: "old_preset", biased: false, runs: 1, old_scoring: 0, best_sharpe_edge: 0.2 },
      ],
    };
    const map = researchMap(retired, catalog, everything, false);
    expect(map.columns.filter((c) => c.key === "old_preset")).toHaveLength(1);
    expect(cellAt(map, "fixed_weights", "old_preset")).toMatchObject({ edge: "+0.20" });
  });

  it("opens on a phone at the universe the user has tried most strategies on", () => {
    const map = researchMap(tried, catalog, everything, false);
    // sp500 holds two tried strategies; multi_asset and mega_caps one each.
    expect(map.columns[mapStartColumn(map)].key).toBe("sp500");
    const onMulti: ResearchSummary = {
      ...noRuns,
      grid: [
        { strategy: "momentum", universe: "multi_asset", biased: false, runs: 1, old_scoring: 0, best_sharpe_edge: 0.1 },
        { strategy: "fixed_weights", universe: "multi_asset", biased: false, runs: 1, old_scoring: 0, best_sharpe_edge: 0 },
        { strategy: "momentum", universe: "sp500", biased: false, runs: 5, old_scoring: 0, best_sharpe_edge: 0.2 },
      ],
    };
    const multi = researchMap(onMulti, catalog, everything, false);
    expect(multi.columns[mapStartColumn(multi)].key).toBe("multi_asset");
    // A zero edge didn't beat SPY.
    expect(cellAt(multi, "fixed_weights", "multi_asset")).toMatchObject({ edge: "0.00", tone: "worse" });
  });

  it("opens on a phone at the first of two universes tried equally", () => {
    const even: ResearchSummary = {
      ...noRuns,
      grid: [
        { strategy: "momentum", universe: "multi_asset", biased: false, runs: 1, old_scoring: 0, best_sharpe_edge: 0.1 },
        { strategy: "fixed_weights", universe: "sp500", biased: false, runs: 1, old_scoring: 0, best_sharpe_edge: 0.1 },
      ],
    };
    const map = researchMap(even, catalog, everything, false);
    expect(map.columns[mapStartColumn(map)].key).toBe("sp500");
  });

  it("counts a biased universe's hidden cells when choosing where the phone opens", () => {
    const onBiased: ResearchSummary = {
      ...noRuns,
      grid: [
        { strategy: "momentum", universe: "mega_caps", biased: true, runs: 1, old_scoring: 0, best_sharpe_edge: 0.3 },
        { strategy: "fixed_weights", universe: "mega_caps", biased: true, runs: 1, old_scoring: 0, best_sharpe_edge: 0.2 },
        { strategy: "momentum", universe: "sp500", biased: false, runs: 4, old_scoring: 0, best_sharpe_edge: 0.1 },
      ],
    };
    const map = researchMap(onBiased, catalog, everything, false);
    expect(map.columns[mapStartColumn(map)].key).toBe("mega_caps");
  });

  it("opens on a phone at the first universe when nothing has been tried", () => {
    expect(mapStartColumn(researchMap(noRuns, catalog, everything, false))).toBe(0);
  });
});

const run = (id: string, edge: number | null, more: Partial<RankedRun> = {}): RankedRun => ({
  id,
  name: `Run ${id}`,
  strategy: "momentum",
  universe: "sp500",
  biased: false,
  custom: false,
  old_scoring: false,
  holdout_years: null,
  sharpe_edge: edge,
  created_at: "2026-12-01T12:00:00Z",
  ...more,
});

describe("the leaderboard", () => {
  it("keeps Leveraged visible in the ranked note, top runs and road", () => {
    const first = run("a", 0.28, { leveraged: true, universe: "custom", custom: true });
    const summary = {
      ...noRuns,
      ranking: [first],
      top_runs: [first],
      road: { run: first, sharpe_edge: 0.28, holdout_years: null, holdout_verdict: null },
    };
    expect(leaderboard(summary, catalog, false).rows[0].note).toBe(
      "Momentum rotation · Custom universe · Leveraged",
    );
    expect(topRuns(summary, catalog)?.runs[0].name).toBe("Run a · Leveraged");
    expect(roadToPaperTrading(summary).steps[0].detail).toContain("Leveraged");
  });

  const ranked: ResearchSummary = {
    ...noRuns,
    ranking: [
      run("a", 0.28),
      run("b", 0.05, { name: null, strategy: "fixed_weights", universe: "multi_asset" }),
      run("c", -0.04, { universe: "custom", custom: true }),
    ],
    biased: [run("m", 0.36, { universe: "mega_caps", biased: true })],
  };

  it("lists ranked runs in the summary's order, numbered, with their edges signed", () => {
    const board = leaderboard(ranked, catalog, false);
    expect(board.rows.map((r) => [r.rank, r.id, r.edge, r.tone])).toEqual([
      ["01", "a", "+0.28", "better"],
      ["02", "b", "+0.05", "better"],
      ["03", "c", "-0.04", "worse"],
    ]);
  });

  it("names each run, an unnamed one by its strategy, with its strategy and universe", () => {
    const [a, b, c] = leaderboard(ranked, catalog, false).rows;
    expect([a.name, a.note]).toEqual(["Run a", "Momentum rotation · S&P 500"]);
    expect([b.name, b.note]).toEqual(["Fixed allocation", "Fixed allocation · Multi-asset"]);
    expect(c.note).toBe("Momentum rotation · Custom universe");
  });

  it("names a strategy or universe the catalogue no longer lists by its key", () => {
    const gone = run("r", 0.1, { name: null, strategy: "old_strategy", universe: "old_preset" });
    const retired = { ...noRuns, ranking: [gone] };
    expect(leaderboard(retired, catalog, false).rows[0]).toMatchObject({
      name: "old_strategy",
      note: "old_strategy · old_preset",
    });
  });

  it("leaves biased runs out, and says how many there are", () => {
    const board = leaderboard(ranked, catalog, false);
    expect(board.rows.map((r) => r.id)).not.toContain("m");
    expect(board.unrankedNote).toBe("1 run on a survivorship-biased universe is not ranked.");
    const two = leaderboard(
      { ...ranked, biased: [...ranked.biased, run("n", 0.1, { biased: true })] },
      catalog,
      false,
    );
    expect(two.unrankedNote).toBe("2 runs on survivorship-biased universes are not ranked.");
  });

  it("shows biased runs after the ranking when asked, labelled and never numbered", () => {
    const board = leaderboard(ranked, catalog, true);
    expect(board.rows.map((r) => r.id)).toEqual(["a", "b", "c", "m"]);
    const m = board.rows[3];
    expect(m).toMatchObject({
      rank: "—",
      edge: "+0.36",
      tone: "neutral",
      unranked: true,
      // The label every list gives a biased run.
      note: "Biased · not ranked",
    });
    expect(board.rows.filter((r) => r.unranked).map((r) => r.rank)).toEqual(["—"]);
    expect(board.unrankedNote).toBe("Biased runs shown beside the ranking, never ranked.");
  });

  it("lists old-scoring runs last when asked, labelled, unnumbered and never a win", () => {
    const old: ResearchSummary = {
      ...ranked,
      old_scoring: [
        run("o", 0.9, { old_scoring: true }),
        run("p", 0.5, { old_scoring: true, biased: true }),
      ],
    };
    const hidden = leaderboard(old, catalog, false);
    expect(hidden.rows.map((r) => r.id)).toEqual(["a", "b", "c"]);
    expect(hidden.unrankedNote).toBe(
      "2 runs with old scoring are not ranked. 1 run on a survivorship-biased universe is not ranked.",
    );
    const shown = leaderboard(old, catalog, true);
    expect(shown.rows.map((r) => r.id)).toEqual(["a", "b", "c", "m", "o", "p"]);
    expect(shown.rows[4]).toMatchObject({
      rank: "—",
      edge: "+0.90",
      tone: "neutral",
      unranked: true,
      note: "Old scoring",
    });
    expect(shown.rows[5].note).toBe("Old scoring · Biased · not ranked");
    expect(shown.unrankedNote).toBe("Unranked runs shown beside the ranking, never ranked.");
  });

  it("counts one old-scoring run as one", () => {
    const one = { ...noRuns, old_scoring: [run("o", 0.9, { old_scoring: true })] };
    expect(leaderboard(one, catalog, false).unrankedNote).toBe(
      "1 run with old scoring is not ranked.",
    );
  });

  it("has no bias note when no run is biased", () => {
    expect(leaderboard({ ...ranked, biased: [] }, catalog, false).unrankedNote).toBeNull();
  });

  it("shows the top five ranked runs and says how many are ranked in all", () => {
    const many = { ...noRuns, ranking: ["1", "2", "3", "4", "5", "6", "7"].map((id) => run(id, 0.1)) };
    const board = leaderboard(many, catalog, false);
    expect(board.rows.map((r) => r.rank)).toEqual(["01", "02", "03", "04", "05"]);
    for (const n of [1, 3, 5, 7]) {
      const summary = { ...many, ranking: many.ranking.slice(0, n) };
      const note = leaderboard(summary, catalog, false).countNote;
      expect(note).toContain(n === 1 ? "1 ranked run." : `${n} ranked runs.`);
      expect(note).toContain("luck");
    }
    expect(leaderboard(noRuns, catalog, false).countNote).toBeNull();
  });

  it("colours a ranked run with a zero edge as worse, as it didn't beat SPY", () => {
    const zero = { ...noRuns, ranking: [run("z", 0)] };
    expect(leaderboard(zero, catalog, false).rows[0]).toMatchObject({ edge: "0.00", tone: "worse" });
  });

  it("shows every biased run when asked, however many", () => {
    const biased = ["1", "2", "3", "4", "5", "6"].map((id) => run(`m${id}`, 0.2, { biased: true }));
    const board = leaderboard({ ...ranked, biased }, catalog, true);
    expect(board.rows.filter((r) => r.unranked)).toHaveLength(6);
  });
});

const verdict = (better: boolean | null): Verdict => ({
  comparable: better != null,
  better_risk_adjusted: better,
  sharpe: better == null ? null : 1,
  benchmark_sharpe: better == null ? null : 0.8,
  cagr_difference: 0.01,
});

describe("the road to paper trading", () => {
  const road = (sharpe_edge: number, holdout_years: number | null, holdout: Verdict | null) => ({
    ...noRuns,
    road: { run: { id: "a", name: "Trend 200d", }, sharpe_edge, holdout_years, holdout_verdict: holdout },
  });
  const done = (summary: ResearchSummary) => roadToPaperTrading(summary).steps.map((s) => s.done);

  it("has four steps, every one pending with no ranked run", () => {
    const { steps, done: count, next } = roadToPaperTrading(noRuns);
    expect(steps.map((s) => s.title)).toEqual([
      "Backtest beats SPY risk-adjusted",
      "Holdout agrees",
      "Survive 2000–02 and 2008–09",
      "Run unattended as a paper portfolio",
    ]);
    expect(steps.map((s) => s.done)).toEqual([false, false, false, false]);
    expect(count).toBe(0);
    expect(next).toBe(steps[0]);
    expect(steps[0].detail).toBe("No ranked run yet");
  });

  it("passes the first step when the top-ranked run beats SPY, naming it", () => {
    const { steps } = roadToPaperTrading(road(0.28, null, null));
    expect(steps.map((s) => s.done)).toEqual([true, false, false, false]);
    expect(steps[0].detail).toBe("Trend 200d · Sharpe edge +0.28");
    expect(steps[1].detail).toBe("Rerun it with a holdout to test it on years it never saw");
  });

  it("passes the holdout step only when the holdout was also better risk-adjusted", () => {
    const agrees = roadToPaperTrading(road(0.28, 2, verdict(true)));
    expect(agrees.steps.map((s) => s.done)).toEqual([true, true, false, false]);
    expect(agrees.done).toBe(2);
    expect(agrees.steps[1].detail).toBe("Last 2 years, never tuned on");
    expect(agrees.next).toBe(agrees.steps[2]);
    expect(roadToPaperTrading(road(0.28, 1, verdict(true))).steps[1].detail).toBe(
      "Last year, never tuned on",
    );

    const disagrees = roadToPaperTrading(road(0.28, 1, verdict(false)));
    expect(disagrees.steps.map((s) => s.done)).toEqual([true, false, false, false]);
    expect(disagrees.steps[1].detail).toBe("The last year, held out, was worse risk-adjusted");

    expect(done(road(0.28, 3, verdict(null)))).toEqual([true, false, false, false]);
  });

  it("passes nothing when even the top-ranked run trails SPY, whatever its holdout", () => {
    const behind = roadToPaperTrading(road(-0.04, 2, verdict(true)));
    expect(behind.steps.map((s) => s.done)).toEqual([false, false, false, false]);
    expect(behind.steps[0].detail).toBe("Your top-ranked run, Trend 200d, trails SPY (-0.04)");
    // A zero edge is not a win either.
    expect(done(road(0, 2, verdict(true)))).toEqual([false, false, false, false]);
  });

  it("names an unnamed top run as your top-ranked run", () => {
    const unnamed = { ...noRuns, road: { ...road(0.1, null, null).road, run: { id: "a", name: null } } };
    expect(roadToPaperTrading(unnamed).steps[0].detail).toBe("Your top-ranked run · Sharpe edge +0.10");
  });
});

describe("the activity feed", () => {
  const now = Date.parse("2026-12-02T12:00:00Z");
  const item = (id: string, v: Verdict, more: Partial<RankedRun> = {}, holdout: Verdict | null = null) => ({
    ...run(id, null, more),
    verdict: v,
    holdout_verdict: holdout,
  });

  it("lists each recent run with its verdict, how long ago, and its holdout's verdict", () => {
    const summary = {
      ...noRuns,
      feed: [
        item("a", verdict(true), { holdout_years: 2, created_at: "2026-12-02T10:00:00Z" }, verdict(false)),
        item("b", verdict(false), { name: null, created_at: "2026-11-29T12:00:00Z" }),
      ],
    };
    expect(activity(summary, catalog, now)).toEqual([
      {
        id: "a",
        name: "Run a",
        badges: [{ kind: "better", text: "Better risk-adjusted" }],
        holdout: "2-year holdout: worse risk-adjusted",
        when: "2h ago",
      },
      {
        id: "b",
        name: "Momentum rotation",
        badges: [{ kind: "worse", text: "Worse risk-adjusted" }],
        holdout: null,
        when: "3d ago",
      },
    ]);
  });

  it("never badges a biased run better or worse, nor its holdout", () => {
    const summary = {
      ...noRuns,
      feed: [item("m", verdict(true), { biased: true, holdout_years: 1 }, verdict(true))],
    };
    const [m] = activity(summary, catalog, now);
    expect(m.badges).toEqual([{ kind: "biased", text: "Biased · not ranked" }]);
    expect(m.holdout).toBe("1-year holdout");
  });

  it("never badges a run with old scoring better or worse, nor its holdout", () => {
    const summary = {
      ...noRuns,
      feed: [item("o", verdict(true), { old_scoring: true, holdout_years: 2 }, verdict(false))],
    };
    const [o] = activity(summary, catalog, now);
    expect(o.badges).toEqual([{ kind: "old_scoring", text: "Old scoring" }]);
    expect(o.holdout).toBe("2-year holdout");
  });

  it("says when a run or its holdout couldn't be compared", () => {
    const summary = {
      ...noRuns,
      feed: [item("n", verdict(null), { holdout_years: 3 }, verdict(null))],
    };
    const [n] = activity(summary, catalog, now);
    expect(n.badges.map((b) => b.kind)).toEqual(["not_comparable"]);
    expect(n.holdout).toBe("3-year holdout: not comparable");
  });

  it("gives a holdout with no verdict yet no verdict", () => {
    const summary = { ...noRuns, feed: [item("h", verdict(true), { holdout_years: 2 }, null)] };
    expect(activity(summary, catalog, now)[0].holdout).toBe("2-year holdout");
  });
});

describe("the risk dial's bars", () => {
  it("draw each level's volatility target against the highest, marking the default", () => {
    const bars = riskBars(catalog);
    expect(bars[0].height).toBeCloseTo(1 / 3);
    expect(bars).toEqual([
      { level: 1, height: bars[0].height, isDefault: false, noTarget: false, label: "Level 1: 4% a year" },
      { level: 5, height: 1, isDefault: true, noTarget: false, label: "Level 5 (default): 12% a year" },
      { level: 10, height: 1, isDefault: false, noTarget: true, label: "Level 10: no volatility target" },
    ]);
  });

  it("stay drawable when no level has a volatility target above zero", () => {
    const flat = {
      ...catalog,
      risk_levels: [
        { level: 1, label: "Zero", settings: risk(0.2, 0) },
        { level: 2, label: "None", settings: risk(1, null) },
      ],
    };
    expect(riskBars(flat).map((b) => b.height)).toEqual([0, 1]);
  });

  it("mark the default the catalogue names", () => {
    const bars = riskBars({ ...catalog, default_risk_level: 1 });
    expect(bars.filter((b) => b.isDefault).map((b) => b.level)).toEqual([1]);
  });

  it("are explained by what the default level caps and aims for", () => {
    expect(dialNote(catalog)).toBe(
      "Bar height is the volatility target. Level 5 (marked) is the default: it caps each " +
        "symbol at 40% and aims for 12% a year. It limits exposure; it is not a loss limit.",
    );
    expect(dialNote({ ...catalog, default_risk_level: 10 })).toBe(
      "Bar height is the volatility target. Level 10 (marked) is the default: it caps each " +
        "symbol at 100%, with no volatility target. It limits exposure; it is not a loss limit.",
    );
  });
});

describe("top runs", () => {
  // Compare's address keeps run IDs only, so these are real UUIDs.
  const ID1 = "11111111-1111-4111-8111-111111111111";
  const ID2 = "22222222-2222-4222-8222-222222222222";
  const withRanking = (ranking: RankedRun[]): ResearchSummary => ({
    ...noRuns,
    ranking,
    top_runs: ranking.slice(0, 2).map(({ id, name }) => ({ id, name })),
    feed: [],
  });

  it("are hidden with no ranked run", () => {
    expect(topRuns(withRanking([]), catalog)).toBeNull();
  });

  it("are the two highest-ranked runs, best first, and open in Compare together", () => {
    const top = topRuns(
      withRanking([
        run(ID1, 0.31, { name: "Trend on multi-asset" }),
        run(ID2, 0.12, { name: null, strategy: "fixed_weights" }),
        run("33333333-3333-4333-8333-333333333333", 0.05),
      ]),
      catalog,
    );
    expect(top).toEqual({
      runs: [
        { id: ID1, name: "Trend on multi-asset" },
        { id: ID2, name: "Fixed allocation" },
      ],
      compareLink: `/compare?ids=${ID1},${ID2}`,
    });
  });

  // Built inside each test, so a failure fails that test rather than the file's collection.
  describe("with one ranked run", () => {
    const one = () => topRuns(withRanking([run(ID1, 0.2, { name: "Trend" })]), catalog)!;

    it("put it alone against the benchmark, and still open it in Compare", () => {
      expect(one()).toEqual({ runs: [{ id: ID1, name: "Trend" }], compareLink: `/compare?ids=${ID1}` });
    });

    // Compare's calculation on one run: the dates it and its benchmark both have, rescaled to
    // $10,000 at the first and rounded to the cent.
    it("draw its growth of $10,000 over the dates its benchmark has values for too", () => {
      const series = {
        dates: ["2020-01-02", "2020-01-03", "2020-01-06", "2020-01-07"],
        equity: [29000, 30000, 31000, 33000],
        benchmark: [null, 300, 330, 315],
      };
      expect(oneRunGrowth(one().runs[0], { benchmark: { symbol: "SPY" }, series })).toEqual({
        dates: ["2020-01-03", "2020-01-06", "2020-01-07"],
        runs: [{ id: ID1, name: "Trend", growth: [10000, 10333.33, 11000] }],
        benchmark: { symbol: "SPY", growth: [10000, 11000, 10500] },
      });
    });

    it("draw nothing when fewer than two dates have both values", () => {
      const series = { dates: ["2020-01-02", "2020-01-03"], equity: [1, 2], benchmark: [null, 3] };
      expect(oneRunGrowth(one().runs[0], { benchmark: { symbol: "SPY" }, series })).toBeNull();
    });

    it("draw two dates, the fewest a line needs", () => {
      const series = { dates: ["2020-01-02", "2020-01-03"], equity: [1, 2], benchmark: [4, 3] };
      expect(oneRunGrowth(one().runs[0], { benchmark: { symbol: "SPY" }, series })?.dates).toEqual([
        "2020-01-02",
        "2020-01-03",
      ]);
    });
  });

  describe("with two ranked runs", () => {
    const two = () =>
      topRuns(
        withRanking([run(ID1, 0.31, { name: "Trend" }), run(ID2, 0.12, { name: "Momentum" })]),
        catalog,
      )!;
    const compared = (id: string, growth: number[]) =>
      ({ id, name: "As saved", growth }) as unknown as ComparedRun;
    // Compare orders runs by their Sharpe edge over the shared dates, which can put the second
    // first.
    const comparison: Comparison = {
      shared_window: { first_date: "2020-01-03", last_date: "2020-01-06", notice: null },
      dates: ["2020-01-03", "2020-01-06"],
      benchmark: { symbol: "SPY", summary: {}, growth: [10000, 10100], drawdown: [0, 0] },
      runs: [compared(ID2, [10000, 10400]), compared(ID1, [10000, 10200])],
    };

    // Each run's line style follows its place, so keeping Compare's order keeps its style there.
    it("draw Compare's growth of each over their shared dates, in Compare's order", () => {
      expect(comparedGrowth(two(), comparison)).toEqual({
        dates: ["2020-01-03", "2020-01-06"],
        runs: [
          { id: ID2, name: "Momentum", growth: [10000, 10400] },
          { id: ID1, name: "Trend", growth: [10000, 10200] },
        ],
        benchmark: { symbol: "SPY", growth: [10000, 10100] },
      });
    });

    it("draw nothing when the two share no dates", () => {
      const none: Comparison = { shared_window: null, dates: [], benchmark: null, runs: [] };
      expect(comparedGrowth(two(), none)).toBeNull();
    });
  });
});
