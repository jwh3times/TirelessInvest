import { describe, expect, it } from "vitest";
import {
  addRun,
  compareApiPath,
  compareLink,
  historyCompareLink,
  MAX_COMPARED,
  parseCompareIds,
  removeRun,
} from "./compareUrl";

const A = "0b6f1c2e-6d3a-4c1e-9a51-1f2e3d4c5b6a";
const B = "1c7a2d3f-7e4b-4d2f-8b62-2a3f4e5d6c7b";
const C = "2d8b3e4a-8f5c-4e3a-9c73-3b4a5f6e7d8c";
const D = "3e9c4f5b-9a6d-4f4b-8d84-4c5b6a7f8e9d";
const E = "4fad5a6c-ab7e-4a5c-9e95-5d6c7b8a9fae";

describe("parseCompareIds", () => {
  it("reads the run IDs from the comma-separated list", () => {
    expect(parseCompareIds(`${A},${B},${C}`)).toEqual([A, B, C]);
  });

  it("reads nothing from a missing or empty list", () => {
    expect(parseCompareIds(null)).toEqual([]);
    expect(parseCompareIds("")).toEqual([]);
    expect(parseCompareIds(" , ,")).toEqual([]);
  });

  it("keeps the first four IDs of a longer list", () => {
    expect(MAX_COMPARED).toBe(4);
    expect(parseCompareIds([A, B, C, D, E].join(","))).toEqual([A, B, C, D]);
  });

  it("keeps each ID once, in the order first named", () => {
    expect(parseCompareIds(`${A},${B},${A.toUpperCase()},${B}`)).toEqual([A, B]);
  });

  it("lowercases an ID written in capitals", () => {
    expect(parseCompareIds(`${A.toUpperCase()},${B}`)).toEqual([A, B]);
  });

  it("drops what is not a run ID, and spaces around one", () => {
    expect(parseCompareIds(` ${A} ,not-an-id,${B}x,x${C},${B}`)).toEqual([A, B]);
  });
});

describe("compareLink", () => {
  it("puts the IDs in /compare's ids parameter, readable back", () => {
    const link = compareLink([A, B]);
    expect(link).toBe(`/compare?ids=${A},${B}`);
    expect(parseCompareIds(new URL(link, "https://x.test").searchParams.get("ids"))).toEqual([A, B]);
  });

  it("is the bare page with no IDs", () => {
    expect(compareLink([])).toBe("/compare");
  });

  it("names at most four runs, each once", () => {
    expect(compareLink([A, B, A, C, D, E])).toBe(`/compare?ids=${A},${B},${C},${D}`);
  });
});

describe("compareApiPath", () => {
  // FastAPI reads a list query parameter from repeats, not from one comma-separated value.
  it("asks the API for each run as its own ids parameter, in order", () => {
    expect(compareApiPath([B, A])).toBe(`/backtests/compare?ids=${B}&ids=${A}`);
  });

  it("encodes an ID so it can't break the query", () => {
    expect(compareApiPath(["a&b", A])).toBe(`/backtests/compare?ids=a%26b&ids=${A}`);
  });
});

describe("historyCompareLink", () => {
  it("returns to History with the runs ticked", () => {
    expect(historyCompareLink([A, B])).toBe(`/lab/history?compare=${A},${B}`);
    expect(historyCompareLink([])).toBe("/lab/history");
  });
});

describe("addRun", () => {
  it("adds a run at the end", () => {
    expect(addRun([A, B], C)).toEqual({ ids: [A, B, C], added: true });
  });

  it("adds a run written in capitals in lower case, as the URL holds it", () => {
    expect(addRun([A], B.toUpperCase())).toEqual({ ids: [A, B], added: true });
  });

  it("refuses a run already in the comparison", () => {
    expect(addRun([A, B], A)).toEqual({ ids: [A, B], added: false, reason: "duplicate" });
    expect(addRun([A, B], B.toUpperCase())).toEqual({ ids: [A, B], added: false, reason: "duplicate" });
  });

  it("refuses a fifth run", () => {
    expect(addRun([A, B, C, D], E)).toEqual({ ids: [A, B, C, D], added: false, reason: "full" });
  });
});

describe("removeRun", () => {
  it("removes the run and keeps the others in order", () => {
    expect(removeRun([A, B, C], B)).toEqual([A, C]);
  });

  it("removes the run whatever the case of its ID", () => {
    expect(removeRun([A, B], B.toUpperCase())).toEqual([A]);
  });

  it("leaves the list as it was for a run not in it", () => {
    expect(removeRun([A, B], C)).toEqual([A, B]);
  });
});
