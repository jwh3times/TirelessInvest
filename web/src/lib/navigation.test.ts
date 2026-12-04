import { describe, expect, it } from "vitest";
import { adminAccess, owns, pageTitle } from "./navigation";
import type { Me } from "./types";

describe("pageTitle", () => {
  it("names each page in the phone's top bar", () => {
    expect(pageTitle("/")).toBe("Overview");
    expect(pageTitle("/lab")).toBe("New backtest");
    expect(pageTitle("/lab/history")).toBe("History");
    expect(pageTitle("/backtests/3f2a")).toBe("Backtest");
    expect(pageTitle("/admin")).toBe("Admin");
  });

  it("names the Portfolios and How it works pages", () => {
    expect(pageTitle("/portfolios")).toBe("Paper portfolios");
    expect(pageTitle("/how-it-works")).toBe("How it works");
  });

  it("falls back to the app's name for a path it doesn't know", () => {
    expect(pageTitle("/nowhere")).toBe("TirelessInvest");
  });
});

describe("owns", () => {
  it("marks the desktop Portfolios tab current on its page alone", () => {
    expect(owns("portfolios", "/portfolios")).toBe(true);
    expect(owns("portfolios", "/")).toBe(false);
    expect(owns("overview", "/portfolios")).toBe(false);
  });

  it("puts Portfolios and How it works under the phone's More tab", () => {
    expect(owns("more", "/portfolios")).toBe(true);
    expect(owns("more", "/how-it-works")).toBe(true);
    expect(owns("more", "/account")).toBe(true);
    expect(owns("more", "/admin")).toBe(true);
    expect(owns("more", "/lab")).toBe(false);
  });

  it("gives How it works no desktop tab", () => {
    for (const area of ["overview", "research", "lab", "compare", "portfolios", "admin"] as const)
      expect(owns(area, "/how-it-works")).toBe(false);
  });

  it("keeps a backtest's page under the Lab", () => {
    expect(owns("lab", "/backtests/3f2a")).toBe(true);
    expect(owns("lab", "/lab/history")).toBe(true);
  });
});

describe("adminAccess", () => {
  const me = (is_admin: boolean) => ({ is_admin }) as Me;

  // A hard load of /admin renders before /me answers (#158): that is not a "no".
  it("waits while /me hasn't answered", () => {
    expect(adminAccess(undefined)).toBe("wait");
  });

  it("lets the admin in", () => {
    expect(adminAccess(me(true))).toBe("allow");
  });

  it("redirects anyone else", () => {
    expect(adminAccess(me(false))).toBe("redirect");
  });
});
