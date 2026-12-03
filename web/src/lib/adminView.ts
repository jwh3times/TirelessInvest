import type { AdminUser, AuditEntry } from "./types";

export interface AdminSummary {
  users: number;
  activeThisWeek: number;
  backtestsSaved: number;
  suspended: number;
}

/** A suspended user, per GLOSSARY.md: an invited user who holds no permissions. The admin holds
 * every permission without any being granted, so is never one. */
export const isSuspended = (u: AdminUser) => !u.is_admin && u.permissions.length === 0;

/** The calendar day `iso` falls on, as `YYYY-MM-DD`, in `timeZone` (the browser's by default). */
export function isoDay(iso: string, timeZone?: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" })
    .format(new Date(iso));
}

/** How many calendar days before `now` the day of `iso` is: 0 today, 1 yesterday. A time a
 * little ahead of this clock counts as today. */
function daysAgo(iso: string, now: number, timeZone?: string): number {
  const days = (Date.parse(isoDay(new Date(now).toISOString(), timeZone)) - Date.parse(isoDay(iso, timeZone)))
    / 86_400_000;
  return Math.max(0, Math.round(days));
}

/** When a user last signed in, as the Admin board words it: "today", "yesterday", "3 days ago",
 * then the date from a week on, or "never". */
export function lastSignIn(iso: string | null, now = Date.now(), timeZone?: string): string {
  if (iso == null) return "never";
  const days = daysAgo(iso, now, timeZone);
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  return isoDay(iso, timeZone);
}

/** The Admin page's summary tiles, from /admin/users. "Active this week" is a sign-in within the
 * last 7 calendar days, today included: the days the Last sign-in column words, not a date. */
export function adminSummary(users: AdminUser[], now = Date.now(), timeZone?: string): AdminSummary {
  return {
    users: users.length,
    activeThisWeek: users.filter(
      (u) => u.last_sign_in_at != null && daysAgo(u.last_sign_in_at, now, timeZone) < 7,
    ).length,
    backtestsSaved: users.reduce((sum, u) => sum + u.backtest_count, 0),
    suspended: users.filter(isSuspended).length,
  };
}

/** Each user's email by id, for naming the users the audit log records by id. */
export const emailsById = (users: AdminUser[]): Map<string, string> =>
  new Map(users.map((u) => [u.id, u.email]));

/** One audit entry's target and details as plain text, in place of raw JSON. A user named by
 * id, as permissions.set's target or a flag override's user_id, reads as their email; the
 * placeholder account deletion leaves ("deleted user") and an id the list lacks read as they are. */
export function auditText(
  entry: AuditEntry,
  emails: Map<string, string>,
): { target: string; detail: string } {
  const who = (id: unknown) => emails.get(String(id)) ?? String(id);
  const { detail } = entry;
  switch (entry.action) {
    case "permissions.set":
      return { target: who(entry.target), detail: `permissions: ${words(detail.permissions)}` };
    case "flag.create": // the target already names the flag, so its key is left out
      return {
        target: entry.target,
        detail: `enabled: ${detail.enabled} · description: ${detail.description}`,
      };
    case "flag.override.set":
      return { target: entry.target, detail: `${who(detail.user_id)} · enabled: ${detail.enabled}` };
    case "flag.override.delete":
      return { target: entry.target, detail: `user: ${who(detail.user_id)}` };
    default: // flag.update, flag.delete, and any action added later
      return { target: entry.target, detail: pairs(detail) };
  }
}

function words(v: unknown): string {
  if (Array.isArray(v)) return v.length ? v.map(words).join(", ") : "none";
  if (v !== null && typeof v === "object") return pairs(v as Record<string, unknown>);
  return String(v);
}

function pairs(detail: Record<string, unknown>): string {
  const entries = Object.entries(detail);
  return entries.length ? entries.map(([k, v]) => `${k}: ${words(v)}`).join(" · ") : "–";
}
