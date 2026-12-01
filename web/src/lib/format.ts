import type { Verdict } from "./types";

const money0 = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});
const money2 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export const money = (v: number | null | undefined, cents = false) =>
  v == null ? "–" : (cents ? money2 : money0).format(v);

export const pct = (v: number | null | undefined, digits = 1) =>
  v == null ? "–" : `${(v * 100).toFixed(digits)}%`;

export const signedPct = (v: number | null | undefined, digits = 1) =>
  v == null ? "–" : `${v > 0 ? "+" : ""}${(v * 100).toFixed(digits)}%`;

export const num = (v: number | null | undefined, digits = 2) =>
  v == null ? "–" : v.toFixed(digits);

export const signedNum = (v: number | null | undefined, digits = 2) =>
  v == null ? "–" : `${v > 0 ? "+" : ""}${v.toFixed(digits)}`;

/** How long ago `iso` was, as History's Run column shows it: "2h ago", "3d ago", "5w ago". */
export function ago(iso: string, now = Date.now()): string {
  const minutes = (now - new Date(iso).getTime()) / 60_000;
  if (minutes < 1) return "just now"; // a time a little ahead of this clock reads so too
  if (minutes < 60) return `${Math.floor(minutes)}m ago`;
  const hours = minutes / 60;
  if (hours < 24) return `${Math.floor(hours)}h ago`;
  const days = hours / 24;
  if (days < 7) return `${Math.floor(days)}d ago`;
  if (days < 7 * 9) return `${Math.floor(days / 7)}w ago`;
  return date(iso);
}

export const date = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString("en-US", { dateStyle: "medium" }) : "–";

export const dateTime = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }) : "–";

/** A backtest's risk level, naming the old five-level dial for backtests saved on it. */
export const riskLevelLabel = (level: number, legacyLevel?: number | null) =>
  legacyLevel != null ? `${legacyLevel} (old 1–5 scale)` : `${level}`;

/** How the API's verdict judged a strategy against its benchmark, in words. */
export const riskAdjustedLabel = (v: Verdict) =>
  !v.comparable
    ? "no risk-adjusted comparison possible"
    : v.better_risk_adjusted
      ? "better risk-adjusted"
      : "worse risk-adjusted";
