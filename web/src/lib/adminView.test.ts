import { describe, expect, it } from "vitest";
import { adminSummary, auditText, emailsById, isSuspended, lastSignIn } from "./adminView";
import type { AdminUser, AuditEntry } from "./types";

const NOW = Date.parse("2026-12-02T12:00:00Z");

const user = (over: Partial<AdminUser>): AdminUser => ({
  id: "u",
  email: "u@example.com",
  created_at: "2026-11-01T00:00:00Z",
  last_sign_in_at: null,
  is_admin: false,
  permissions: ["backtest:run"],
  backtest_count: 0,
  ...over,
});

// The Admin board's sample instance: the owner, two invited users and one with no permissions.
const board: AdminUser[] = [
  user({ id: "owner", email: "owner@example.com", is_admin: true, permissions: [],
    last_sign_in_at: "2026-12-02T09:00:00Z", backtest_count: 24 }),
  user({ id: "alex", email: "alex@example.com", permissions: ["backtest:custom_universe", "backtest:run"],
    last_sign_in_at: "2026-12-01T18:00:00Z", backtest_count: 21 }),
  user({ id: "sam", email: "sam@example.com", last_sign_in_at: "2026-11-24T08:00:00Z",
    backtest_count: 16 }),
  user({ id: "kim", email: "kim@example.com", permissions: [], backtest_count: 0 }),
];

describe("the Admin summary tiles", () => {
  it("count users, active this week, backtests saved and suspended users", () => {
    expect(adminSummary(board, NOW, "UTC")).toEqual({
      users: 4,
      activeThisWeek: 2,
      backtestsSaved: 61,
      suspended: 1,
    });
  });

  it("count no one for an empty instance", () => {
    expect(adminSummary([], NOW)).toEqual({ users: 0, activeThisWeek: 0, backtestsSaved: 0, suspended: 0 });
  });

  // The same calendar days as the Last sign-in column: "6 days ago" is active, a date is not.
  it("count a sign-in 6 calendar days ago as active, and one 7 days ago as not", () => {
    const at = (iso: string) =>
      adminSummary([user({ last_sign_in_at: iso })], NOW, "UTC").activeThisWeek;
    expect(at("2026-11-26T00:00:00Z")).toBe(1);
    expect(at("2026-11-25T23:59:00Z")).toBe(0);
  });
});

describe("a suspended user", () => {
  it("is an invited user with no permissions", () => {
    expect(isSuspended(user({ permissions: [] }))).toBe(true);
  });

  it("stops being one when a permission is restored", () => {
    expect(isSuspended(user({ permissions: ["backtest:custom_universe"] }))).toBe(false);
  });

  it("is never the admin, who holds every permission without a grant", () => {
    expect(isSuspended(user({ is_admin: true, permissions: [] }))).toBe(false);
  });
});

describe("an audit entry as text", () => {
  const emails = emailsById(board);
  const entry = (action: string, target: string, detail: Record<string, unknown>): AuditEntry => ({
    id: 1, action, target, detail, created_at: "2026-12-01T00:00:00Z", actor_email: "owner@example.com",
  });
  const text = (e: AuditEntry) => auditText(e, emails);

  // Every action routes/admin.py writes, with the detail it writes.
  it.each([
    ["permissions.set", "kim", { permissions: [] }, "kim@example.com", "permissions: none"],
    ["permissions.set", "alex", { permissions: ["backtest:custom_universe", "backtest:run"] },
      "alex@example.com", "permissions: backtest:custom_universe, backtest:run"],
    ["flag.create", "strategy.x", { key: "strategy.x", description: "Gates x.", enabled: false },
      "strategy.x", "enabled: false · description: Gates x."],
    ["flag.update", "strategy.x", { enabled: true }, "strategy.x", "enabled: true"],
    ["flag.update", "strategy.x", { description: "New words" }, "strategy.x", "description: New words"],
    ["flag.delete", "strategy.x", {}, "strategy.x", "–"],
    ["flag.override.set", "strategy.x", { user_id: "alex", enabled: true }, "strategy.x",
      "alex@example.com · enabled: true"],
    ["flag.override.delete", "strategy.x", { user_id: "sam" }, "strategy.x", "user: sam@example.com"],
  ])("%s on %s reads as text", (action, target, detail, wantTarget, wantDetail) => {
    expect(text(entry(action, target, detail))).toEqual({ target: wantTarget, detail: wantDetail });
  });

  it("names a deleted user the way the API anonymised them", () => {
    expect(text(entry("permissions.set", "deleted user", { permissions: [] })).target).toBe("deleted user");
    expect(text(entry("flag.override.delete", "strategy.x", { user_id: "deleted user" })).detail)
      .toBe("user: deleted user");
  });

  it("falls back to a user's id when the users list doesn't hold them", () => {
    expect(text(entry("flag.override.set", "strategy.x", { user_id: "gone-id", enabled: false })).detail)
      .toBe("gone-id · enabled: false");
  });

  it("reads an action it doesn't know as key: value pairs, not JSON", () => {
    expect(text(entry("something.new", "t",
      { count: 3, tags: ["a", "b"], nested: { on: true }, empty: null })).detail)
      .toBe("count: 3 · tags: a, b · nested: on: true · empty: null");
  });
});

describe("a user's last sign-in", () => {
  it.each([
    [null, "never"],
    ["2026-12-02T01:00:00Z", "today"],
    ["2026-12-01T23:00:00Z", "yesterday"],
    ["2026-11-26T15:00:00Z", "6 days ago"],
  ])("%s reads %s", (iso, words) => {
    // Calendar days in UTC, so the test doesn't depend on the machine's time zone.
    expect(lastSignIn(iso, NOW, "UTC")).toBe(words);
  });

  it("reads a sign-in a little ahead of this clock, on the next day, as today", () => {
    expect(lastSignIn("2026-12-03T00:01:00Z", Date.parse("2026-12-02T23:59:00Z"), "UTC")).toBe("today");
  });

  it("gives the date once it is a week or more ago", () => {
    expect(lastSignIn("2026-11-25T15:00:00Z", NOW, "UTC")).toBe("2026-11-25");
  });
});
