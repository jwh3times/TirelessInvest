import { describe, expect, it } from "vitest";
import { defaultForm, type LabForm } from "./labPrefill";
import { preRunCheck } from "./preRunCheck";
import type { Catalog, UniverseInfo } from "./types";

const universe = (
  key: string,
  first_dates: Record<string, string | null>,
  survivorship_biased = false,
): UniverseInfo => ({
  key,
  label: key,
  description: "",
  symbols: Object.keys(first_dates),
  survivorship_biased,
  first_dates,
});

// The catalogue as the API serves it from stored prices, trimmed to what the check reads.
const catalog: Catalog = {
  strategies: [
    {
      key: "momentum",
      label: "Momentum rotation",
      description: "",
      default_rebalance: "monthly",
      params_schema: {},
      available: true,
    },
  ],
  universes: [
    universe("multi_asset", { SPY: "2016-01-04", TLT: "2016-01-04" }),
    universe("us_sectors", { XLK: "2016-01-04", XLRE: "2016-01-04", XLC: "2018-06-19" }),
    universe("mega_caps_today", { AAPL: "2016-01-04" }, true),
    // As under synthetic prices: no symbol's first day is known.
    universe("unknown", { SPY: null, TLT: null }),
  ],
  risk_levels: [
    {
      level: 5,
      label: "Moderate",
      settings: { max_position_weight: 0.4, target_volatility: 0.12, vol_lookback_days: 63, cash_buffer: 0 },
    },
  ],
  default_risk_level: 5,
  default_costs: { fee_bps: 0, slippage_bps: 5 },
  templates: [],
  long_bear_markets: [
    { peak: "2000-03", trough: "2002-10" },
    { peak: "2007-10", trough: "2009-03" },
  ],
};

const TODAY = "2026-12-02";

it("checks mix start dates from presets and the custom lookup without using the previous preset", () => {
  const mixRows = [{ symbol: "XLC", percent: "50" }, { symbol: "NEWCO", percent: "35" }];
  const warnings = texts({ universeMode: "mix", mixRows, startDate: "2017-01-01" }, { NEWCO: "2020-01-02" });
  expect(warnings.join(" ")).toContain("XLC (2018-06-19), NEWCO (2020-01-02)");
});
const form = (patch: Partial<LabForm>): LabForm => ({
  ...defaultForm({ catalog, canUseCustomUniverse: true, today: TODAY }),
  ...patch,
});
const check = (patch: Partial<LabForm>, lookup: Record<string, string | null> = {}) =>
  preRunCheck(form(patch), catalog, TODAY, lookup);
const texts = (patch: Partial<LabForm>, lookup?: Record<string, string | null>) =>
  check(patch, lookup).map((c) => c.text);

// The run's own warning for the same choice (api/tests/test_api.py).
const XLC_LATE = "Some symbols have no data at the start date and join later: XLC (2018-06-19).";

describe("the pre-run check", () => {
  it("lists the board's sample: holdout and costs fine, no bear market, a late symbol", () => {
    expect(check({ preset: "us_sectors", holdoutYears: 2 })).toEqual([
      { ok: true, text: "Last 2 years held out and reported separately" },
      { ok: true, text: "Costs on: 0 bps fee and 5 bps slippage per trade" },
      { ok: false, text: "No long bear market between 2016 and today" },
      { ok: false, text: XLC_LATE },
    ]);
  });

  it("says when nothing is held out, and names a one-year holdout", () => {
    expect(check({ holdoutYears: null })[0]).toEqual({
      ok: false,
      text: "Nothing held out: every year is in-sample",
    });
    expect(check({ holdoutYears: 1 })[0].text).toBe("Last year held out and reported separately");
  });

  it("warns when costs are off, reading blank inputs as zero", () => {
    const off = { ok: false, text: "Costs off: no fees or slippage, so results flatter the strategy" };
    expect(check({ feeBps: "0", slipBps: "0" })).toContainEqual(off);
    expect(check({ feeBps: "", slipBps: "" })).toContainEqual(off);
    expect(texts({ feeBps: "1.5", slipBps: "" })).toContain(
      "Costs on: 1.5 bps fee and 0 bps slippage per trade",
    );
  });

  it("warns about a survivorship-biased universe", () => {
    expect(texts({ preset: "mega_caps_today" })).toContain(
      "Today's winners, picked with hindsight: results will be labelled and never ranked",
    );
    expect(texts({ preset: "multi_asset" }).join()).not.toContain("winners");
  });

  it("leaves the bias warning to presets: custom symbols are ranked", () => {
    const custom = { universeMode: "custom" as const, preset: "mega_caps_today", customSymbols: "SPY" };
    expect(texts(custom).join()).not.toContain("winners");
  });

  describe("a symbol that starts after the start date", () => {
    it("gets the warning the run gives, more than a week after the start", () => {
      expect(texts({ preset: "us_sectors", startDate: "2018-06-11" })).toContain(XLC_LATE);
      expect(texts({ preset: "us_sectors", startDate: "2018-06-12" }).join()).not.toContain("join later");
    });

    it("lists every late symbol, in the universe's order", () => {
      expect(texts({ preset: "us_sectors", startDate: "2010-01-04" })).toContain(
        "Some symbols have no data at the start date and join later: " +
          "XLK (2016-01-04), XLRE (2016-01-04), XLC (2018-06-19).",
      );
    });

    it("is never flagged when its first day isn't known", () => {
      expect(texts({ preset: "unknown", startDate: "2010-01-04" }).join()).not.toContain("join later");
    });

    it("comes from the lookup for custom symbols, upper-cased and once each", () => {
      const custom = { universeMode: "custom" as const, customSymbols: "spy, xlc xlc" };
      expect(texts(custom, { SPY: "2016-01-04", XLC: "2018-06-19" })).toContain(XLC_LATE);
      expect(texts(custom).join()).not.toContain("join later");
    });
  });

  describe("the long bear markets", () => {
    it("are missed by a window that starts after both, ending today or on a date", () => {
      expect(texts({ startDate: "2016-06-01", endDate: "2020-12-31" })).toContain(
        "No long bear market between 2016 and 2020",
      );
    });

    it("are not missed by a window that spans 2008–09", () => {
      expect(texts({ preset: "unknown", startDate: "2007-01-02" }).join()).not.toContain("bear");
    });

    // The run's rule (engine/backtest.py data_window), to the month: start <= peak, trough <= end.
    it("are spanned by a window starting in the peak month", () => {
      expect(texts({ preset: "unknown", startDate: "2007-10-01" }).join()).not.toContain("bear");
    });

    it("are missed by a window that ends before the trough", () => {
      expect(texts({ preset: "unknown", startDate: "2007-01-02", endDate: "2008-12-31" })).toContain(
        "No long bear market between 2007 and 2008",
      );
    });

    it("go by the start when one symbol's first day isn't known, since it may have older data", () => {
      const custom = { universeMode: "custom" as const, customSymbols: "SPY, NEWCO", startDate: "2007-01-02" };
      expect(texts(custom, { SPY: "2016-01-04", NEWCO: null }).join()).not.toContain("bear");
    });

    it("are missed when the universe's data begins after both, whatever the start", () => {
      expect(texts({ preset: "multi_asset", startDate: "2007-01-02" })).toContain(
        "No long bear market between 2016 and today",
      );
    });
  });
});
