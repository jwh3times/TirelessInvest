import { describe, expect, it } from "vitest";
import { ago, signedNum } from "./format";

describe("how long ago a run was", () => {
  const now = Date.parse("2026-11-30T12:00:00Z");
  const before = (ms: number) => new Date(now - ms).toISOString();
  const MIN = 60_000;
  const HOUR = 60 * MIN;
  const DAY = 24 * HOUR;

  it.each([
    ["just now", 30_000],
    ["1m ago", MIN],
    ["1m ago", 90_000],
    ["5m ago", 5 * MIN],
    ["1h ago", HOUR],
    ["2h ago", 2 * HOUR + 59 * MIN],
    ["1d ago", DAY],
    ["6d ago", 6 * DAY + 23 * HOUR],
    ["1w ago", 7 * DAY],
    ["8w ago", 62 * DAY],
  ])("reads %s", (shown, elapsed) => {
    expect(ago(before(elapsed), now)).toBe(shown);
  });

  it("gives the date from nine weeks back", () => {
    expect(ago(before(63 * DAY), now)).toBe("Sep 28, 2026");
    expect(ago("2026-08-01T12:00:00Z", now)).toBe("Aug 1, 2026");
  });

  it("reads a clock a little ahead of the server's as just now", () => {
    expect(ago(new Date(now + 5_000).toISOString(), now)).toBe("just now");
  });
});

describe("a signed number", () => {
  it.each([
    [0.24, "+0.24"],
    [-0.3, "-0.30"],
    [0, "0.00"],
    [null, "–"],
  ])("shows %s as %s", (value, shown) => {
    expect(signedNum(value)).toBe(shown);
  });
});
