// The shell's map of the app (#134), moved out of Layout.tsx when Portfolios and How it works
// joined it (#150): which tab each page belongs to, and the title the phone's top bar shows for
// it. Pure, so it is tested without rendering the shell.
import type { Me } from "./types";

/** A tab: the desktop header's areas, plus More, which only the phone's bottom bar has. */
export type AreaKey = "overview" | "research" | "lab" | "compare" | "portfolios" | "admin" | "more";

const OWNS: Record<AreaKey, (path: string) => boolean> = {
  overview: (p) => p === "/",
  research: (p) => p.startsWith("/research"),
  lab: (p) => p.startsWith("/lab") || p.startsWith("/backtests"),
  compare: (p) => p.startsWith("/compare"),
  portfolios: (p) => p.startsWith("/portfolios"),
  admin: (p) => p.startsWith("/admin"),
  // On a phone, Portfolios, How it works, Account and Admin are reached through More. How it
  // works has no desktop tab: the footer links to it.
  more: (p) =>
    p === "/more" ||
    p === "/account" ||
    p === "/how-it-works" ||
    p.startsWith("/portfolios") ||
    p.startsWith("/admin"),
};

/** Whether the page at `path` belongs to `area`, so its tab shows as current there. */
export function owns(area: AreaKey, path: string): boolean {
  return OWNS[area](path);
}

/** The phone top bar's title for the page at `path`. */
export function pageTitle(path: string): string {
  if (path === "/") return "Overview";
  if (path === "/research") return "Research";
  if (path === "/lab") return "New backtest";
  if (path === "/lab/history") return "History";
  if (path.startsWith("/backtests/")) return "Backtest";
  if (path === "/compare") return "Compare";
  if (path === "/portfolios") return "Paper portfolios";
  if (path === "/how-it-works") return "How it works";
  if (path === "/account") return "Account";
  if (path.startsWith("/admin")) return "Admin";
  if (path === "/more") return "More";
  return "TirelessInvest";
}

/** What the admin route does for the signed-in user's `/me`. `undefined` means it hasn't answered
 *  yet, as on a hard load of `/admin`: that is not a "no", so the route waits rather than sending
 *  the admin away (#158). The API checks the admin role on every `/admin` call regardless. */
export function adminAccess(me: Me | undefined): "wait" | "allow" | "redirect" {
  if (me === undefined) return "wait";
  return me.is_admin ? "allow" : "redirect";
}
