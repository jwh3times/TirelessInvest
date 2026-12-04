import { describe, expect, it } from "vitest";
import { labelRun, sharpeEdge } from "./runLabel";
import type { Verdict } from "./types";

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

const run = (verdict: Verdict | null, flags: { biased?: boolean; custom?: boolean } = {}) => ({
  verdict,
  biased: flags.biased ?? false,
  custom: flags.custom ?? false,
});

describe("a run's badge", () => {
  it.each([
    ["better", better, "Better risk-adjusted"],
    ["worse", worse, "Worse risk-adjusted"],
    ["not_comparable", noSharpe, "Not comparable"],
  ] as const)("is %s from its verdict", (kind, verdict, text) => {
    expect(labelRun(run(verdict)).badge).toEqual({ kind, text });
  });

  it.each([
    ["better", better],
    ["worse", worse],
    ["not comparable", noSharpe],
  ])("is Biased · not ranked on a biased universe, whatever its verdict (%s)", (_, verdict) => {
    expect(labelRun(run(verdict, { biased: true })).badge).toEqual({
      kind: "biased",
      text: "Biased · not ranked",
    });
  });

  it("keeps its verdict on a custom symbol list, which is ranked", () => {
    expect(labelRun(run(better, { custom: true })).badge.kind).toBe("better");
  });

  // Compare sends no verdict for runs that share fewer than two dates (#195).
  it("is Not comparable when the run has no verdict", () => {
    expect(labelRun(run(null)).badge).toEqual({ kind: "not_comparable", text: "Not comparable" });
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
