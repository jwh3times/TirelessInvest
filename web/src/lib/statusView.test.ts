import { describe, expect, it } from "vitest";
import { statusStrip } from "./statusView";
import type { PriceStatus } from "./types";

const universes = [
  { symbols: ["SPY", "TLT", "GLD"] },
  { symbols: ["SPY", "QQQ"] },
];
const window = {
  first_date: "2016-06-01",
  last_date: "2026-11-27",
  notice: "Tested only from 2016-06-01 to 2026-11-27: this period has no long bear market.",
};
const synced = (at: string | null): PriceStatus => ({ last_synced_at: at, data_window: window });
// The price sync runs at 22:30 UTC on weekdays. 2026-12-02 is a Wednesday.
const at = (iso: string) => new Date(iso);

describe("the status strip's sync", () => {
  it("is OK, at the time it ran, once it has run since the last weekday sync", () => {
    expect(statusStrip(synced("2026-12-02T22:31:05Z"), universes, at("2026-12-02T23:45:00Z")).sync)
      .toEqual({ tone: "ok", text: "Nightly sync OK · 22:31 UTC", short: "Sync OK" });
  });

  it("counts a sync stamped at the scheduled minute itself", () => {
    const strip = statusStrip(synced("2026-12-02T22:30:00Z"), universes, at("2026-12-02T23:45:00Z"));
    expect(strip.sync.tone).toBe("ok");
  });

  it("gives the time in UTC whatever offset the API writes", () => {
    const strip = statusStrip(synced("2026-12-02T17:31:05-05:00"), universes, at("2026-12-02T23:45:00Z"));
    expect(strip.sync.text).toBe("Nightly sync OK · 22:31 UTC");
  });

  it("gives tonight's sync an hour to finish before it counts as missed", () => {
    const strip = statusStrip(synced("2026-12-01T22:31:05Z"), universes, at("2026-12-02T23:29:00Z"));
    expect(strip.sync.tone).toBe("ok");
  });

  it("is stale, with when it last ran, once a weekday's sync is missed", () => {
    expect(statusStrip(synced("2026-12-01T22:31:05Z"), universes, at("2026-12-02T23:31:00Z")).sync)
      .toEqual({
        tone: "stale",
        text: "Nightly sync stale · last ran 2026-12-01 22:31 UTC",
        short: "Sync stale",
      });
  });

  it("stays OK over a weekend, when no sync runs", () => {
    const friday = synced("2026-11-27T22:34:00Z");
    expect(statusStrip(friday, universes, at("2026-11-29T12:00:00Z")).sync.tone).toBe("ok");
    expect(statusStrip(friday, universes, at("2026-11-30T23:00:00Z")).sync.tone).toBe("ok");
    expect(statusStrip(friday, universes, at("2026-11-30T23:30:00Z")).sync.tone).toBe("stale");
  });

  it("says so when prices have never synced", () => {
    expect(statusStrip(synced(null), universes, at("2026-12-02T12:00:00Z")).sync).toEqual({
      tone: "stale",
      text: "Prices not synced yet",
      short: "Not synced",
    });
  });
});

describe("the status strip's data", () => {
  const strip = statusStrip(synced("2026-12-02T22:31:05Z"), universes, at("2026-12-02T23:45:00Z"));

  it("gives the data window, by month on a phone", () => {
    expect(strip.window).toEqual({
      text: "Data window 2016-06-01 → 2026-11-27",
      short: "2016-06 → 2026-11",
    });
  });

  it("flags a window with no long bear market, keeping the API's notice in full", () => {
    expect(strip.notice).toEqual({
      text: "No long bear market in range",
      short: "No bear market",
      title: window.notice,
    });
  });

  it("counts the catalogue's universes, and each symbol once", () => {
    expect(strip.universes).toBe("2 universes · 4 symbols");
  });

  it("has no notice when the window spans a long bear market", () => {
    const spanning = { ...window, first_date: "2007-01-03", notice: null };
    const status = { last_synced_at: "2026-12-02T22:31:05Z", data_window: spanning };
    expect(statusStrip(status, universes, at("2026-12-02T23:45:00Z")).notice).toBeNull();
  });

  it("has no window or notice when no price is stored", () => {
    const none = { last_synced_at: null, data_window: null };
    const empty = statusStrip(none, universes, at("2026-12-02T12:00:00Z"));
    expect([empty.window, empty.notice]).toEqual([null, null]);
  });
});
