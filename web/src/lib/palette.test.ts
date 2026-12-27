import { describe, expect, it } from "vitest";
import { type PaletteContext, type PaletteRun, searchPalette } from "./palette";

const RUN_A = "0b6f2a8e-1c3d-4e5f-8a9b-0c1d2e3f4a5b";
const RUN_B = "1c7a3b9f-2d4e-4f6a-9b0c-1d2e3f4a5b6c";

const context = (over: Partial<PaletteContext> = {}): PaletteContext => ({
  isAdmin: false,
  ticked: [],
  runs: [],
  ...over,
});

const labels = (query: string, ctx: PaletteContext) => searchPalette(query, ctx).map((e) => e.label);

/** A run as the run search returns it, named `name`. */
const run = (id: string, name: string | null, over: Partial<PaletteRun> = {}): PaletteRun => ({
  id,
  name,
  strategyLabel: "Momentum rotation",
  universeLabel: "US sectors",
  startDate: "2016-01-04",
  endDate: "2026-11-27",
  labels: null,
  ...over,
});
const RUN_C = "2d8b4c0a-3e5f-4a7b-8c1d-2e3f4a5b6c7d";

describe("searchPalette", () => {
  it("ranks an exact match first, then a prefix, then a match inside the name", () => {
    // Offered worst first, so only the ranking can put them in order.
    const ctx = context({
      runs: [run(RUN_A, "Sector tech"), run(RUN_B, "Tech tilt"), run(RUN_C, "Tech")],
    });
    expect(labels("tech", ctx)).toEqual(["Tech", "Tech tilt", "Sector tech"]);
  });

  it("lists at most eight runs, the best matches, however many the search returned", () => {
    const partial = Array.from({ length: 11 }, (_, i) =>
      run(RUN_A.replace(/^../, `${i}`.padStart(2, "0")), `Sector tech ${i}`));
    const ctx = context({ runs: [...partial, run(RUN_B, "Tech tilt"), run(RUN_C, "Tech")] });
    expect(labels("tech", ctx)).toEqual([
      "Tech",
      "Tech tilt",
      ...partial.slice(0, 6).map((r) => r.name),
    ]);
  });

  it("offers Admin to an admin alone", () => {
    expect(labels("admin", context({ isAdmin: false }))).toEqual([]);
    expect(labels("admin", context({ isAdmin: true }))).toEqual(["Admin"]);
    expect(labels("", context({ isAdmin: false }))).not.toContain("Admin");
  });

  it("lists everything for an empty query: actions, then pages, then the runs as given", () => {
    const ctx = context({
      runs: [run(RUN_A, "Newest run"), run(RUN_B, "Older run")],
    });
    expect(labels("   ", ctx)).toEqual([
      "New backtest",
      "Overview",
      "Research",
      "Lab",
      "History",
      "Compare",
      "Portfolios",
      "How it works",
      "Account",
      "Newest run",
      "Older run",
    ]);
  });

  it("compares the runs ticked in History, in the order ticked", () => {
    const found = searchPalette("compare", context({ ticked: [RUN_B, RUN_A] }));
    expect(found.map((e) => e.label)).toEqual(["Compare", "Compare the 2 ticked runs"]);
    expect(found[1]).toEqual({
      kind: "action",
      label: "Compare the 2 ticked runs",
      to: `/compare?ids=${RUN_B},${RUN_A}`,
    });
  });

  it("compares as many as four ticked runs, the most Compare takes", () => {
    const four = ["a", "b", "c", "d"].map((c) => RUN_A.replace(/^./, c));
    expect(labels("compare", context({ ticked: four }))).toEqual([
      "Compare",
      "Compare the 4 ticked runs",
    ]);
  });

  it("offers no comparison for one ticked run, or more than Compare takes", () => {
    const five = ["a", "b", "c", "d", "e"].map((c) => RUN_A.replace(/^./, c));
    for (const ticked of [[RUN_A], five])
      expect(labels("compare", context({ ticked }))).toEqual(["Compare"]);
  });

  it("opens a run by its name, or an unnamed run by its strategy, whatever the case typed", () => {
    const ctx = context({
      runs: [
        run(RUN_A, null, { strategyLabel: "Dual momentum" }),
        run(RUN_B, "Tech tilt", { strategyLabel: "Trend following", universeLabel: "SPY QQQ",
          startDate: "2018-03-01", endDate: "2024-12-31", labels: "Old scoring" }),
      ],
    });
    // An unnamed run's strategy is already its name, so its second line leaves it out.
    expect(searchPalette("DUAL", ctx)).toEqual([
      { kind: "run", label: "Dual momentum", to: `/backtests/${RUN_A}`,
        detail: "US sectors · 2016–2026" },
    ]);
    expect(searchPalette("tech TILT", ctx)).toEqual([
      { kind: "run", label: "Tech tilt", to: `/backtests/${RUN_B}`,
        detail: "Trend following · SPY QQQ · 2018–2024 · Old scoring" },
    ]);
  });

  it("starts a new backtest in the Lab", () => {
    expect(searchPalette("new back", context())).toEqual([
      { kind: "action", label: "New backtest", to: "/lab" },
    ]);
  });
});
