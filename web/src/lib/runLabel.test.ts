import { describe, expect, it } from "vitest";
import { labelRun, neverRanked, noteLabels, OLD_SCORING_HINT, runName, runTitle, sharpeEdge } from "./runLabel";
import type { Verdict } from "./types";

it("lists a saved mix by name once and an unsaved one by its weights", () => {
  const names = { strategy: () => "Fixed allocation" };
  for (const label of ["Balance", "QQQ 60 / GLD 40"]) {
    const run = { name: null, strategy: "fixed_weights", mix_label: label };
    expect(runName(run, names)).toBe(label);
    expect(runTitle(null, label, names.strategy())).toBe(label);
  }
  expect(runTitle("Five years", "Balance", names.strategy())).toBe("Five years · Balance");
  expect(runTitle("Balance", "Balance", names.strategy())).toBe("Balance");
});

const better: Verdict = {
  comparable: true,
  better_risk_adjusted: true,
  sharpe: 0.84,
  benchmark_sharpe: 0.6,
  cagr_difference: -0.02,
};
const worse: Verdict = { ...better, better_risk_adjusted: false, sharpe: 0.4 };
const noSharpe: Verdict = {
  comparable: false,
  better_risk_adjusted: null,
  sharpe: null,
  benchmark_sharpe: 0.6,
  cagr_difference: 0.01,
};

const run = (
  verdict: Verdict | null,
  flags: { biased?: boolean; custom?: boolean; old_scoring?: boolean } = {},
) => ({
  verdict,
  biased: flags.biased ?? false,
  custom: flags.custom ?? false,
  old_scoring: flags.old_scoring ?? false,
});

describe("a run's badge", () => {
  it("adds Leveraged alongside the verdict or exclusion and the custom label", () => {
    const ranked = { ...run(better, { custom: true }), leveraged: true };
    const old = { ...ranked, old_scoring: true };
    expect(neverRanked(ranked)).toBe(false);
    expect(labelRun(ranked).badges.map((b) => b.text)).toEqual(["Better risk-adjusted", "Leveraged"]);
    expect(labelRun(old).badges.map((b) => b.text)).toEqual(["Old scoring", "Leveraged"]);
    expect(noteLabels(old)).toBe("Old scoring · Custom universe · Leveraged");
  });

  it.each([
    ["better", better, "Better risk-adjusted"],
    ["worse", worse, "Worse risk-adjusted"],
    ["not_comparable", noSharpe, "Not comparable"],
  ] as const)("is %s from its verdict", (kind, verdict, text) => {
    expect(labelRun(run(verdict)).badges).toEqual([{ kind, text }]);
  });

  it.each([
    ["better", better],
    ["worse", worse],
    ["not comparable", noSharpe],
  ])("is Biased · not ranked on a biased universe, whatever its verdict (%s)", (_, verdict) => {
    expect(labelRun(run(verdict, { biased: true })).badges).toEqual([
      { kind: "biased", text: "Biased · not ranked" },
    ]);
  });

  it.each([
    ["better", better],
    ["worse", worse],
    ["not comparable", noSharpe],
  ])("is Old scoring when saved under the old rules, whatever its verdict (%s)", (_, verdict) => {
    expect(labelRun(run(verdict, { old_scoring: true })).badges).toEqual([
      { kind: "old_scoring", text: "Old scoring" },
    ]);
  });

  it("says both when a run is biased and has old scoring", () => {
    const { badges } = labelRun(run(better, { old_scoring: true, biased: true }));
    expect(badges.map((b) => b.kind)).toEqual(["old_scoring", "biased"]);
  });

  it("explains old scoring in the words agreed for it", () => {
    expect(OLD_SCORING_HINT).toBe(
      "Cash earned 0% and Sharpe ignored T-bills. Run it again to rank it.",
    );
  });

  it("keeps its verdict on a custom symbol list, which is ranked", () => {
    expect(labelRun(run(better, { custom: true })).badges.map((b) => b.kind)).toEqual(["better"]);
  });

  // Compare sends no verdict for runs that share fewer than two dates (#195).
  it("is Not comparable when the run has no verdict", () => {
    expect(labelRun(run(null)).badges).toEqual([{ kind: "not_comparable", text: "Not comparable" }]);
  });
});

describe("a run's custom-universe label", () => {
  it("names a custom symbol list", () => {
    expect(labelRun(run(better, { custom: true })).customLabel).toBe("Custom universe");
  });

  it("names a custom symbol list on a run with no verdict", () => {
    expect(labelRun(run(null, { custom: true })).customLabel).toBe("Custom universe");
  });

  it("is absent on a preset universe", () => {
    expect(labelRun(run(better)).customLabel).toBeNull();
    expect(labelRun(run(better, { biased: true })).customLabel).toBeNull();
  });
});

describe("a run's labels in one line", () => {
  it("gives every one that applies, and none for a plain ranked run", () => {
    expect(noteLabels(run(better))).toBeNull();
    expect(noteLabels(run(better, { custom: true }))).toBe("Custom universe");
    expect(noteLabels(run(better, { old_scoring: true, custom: true }))).toBe(
      "Old scoring · Custom universe",
    );
    expect(noteLabels(run(better, { old_scoring: true, biased: true }))).toBe(
      "Old scoring · Biased · not ranked",
    );
  });
});

describe("a run that is never ranked", () => {
  it("is on a biased universe or has old scoring", () => {
    expect(neverRanked(run(better))).toBe(false);
    expect(neverRanked(run(better, { custom: true }))).toBe(false);
    expect(neverRanked(run(better, { biased: true }))).toBe(true);
    expect(neverRanked(run(better, { old_scoring: true }))).toBe(true);
  });
});

describe("a run's Sharpe edge", () => {
  it("is its Sharpe less the benchmark's", () => {
    expect(sharpeEdge(better)).toBeCloseTo(0.24);
    expect(sharpeEdge(worse)).toBeCloseTo(-0.2);
  });

  it("is absent when either Sharpe is", () => {
    expect(sharpeEdge(noSharpe)).toBeNull();
    expect(sharpeEdge({ ...better, benchmark_sharpe: null, comparable: false })).toBeNull();
  });
});
