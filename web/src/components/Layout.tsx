// The Night Desk shell (#134). At desktop widths: header tabs, New backtest, the theme button and
// the account menu. Below the phone breakpoint in styles.css (760px), a top bar with the page's
// title and a bottom tab bar take their place; the More page holds what the account menu holds.
import type { ReactNode } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { releaseLabel } from "../lib/release";
import { AccountMenu } from "./AccountMenu";
import { Brand, BrandMark } from "./Brand";
import { CompareIcon, LabIcon, MoreIcon, OverviewIcon, PlusIcon, SearchIcon } from "./icons";
import { ThemeButton } from "./ThemeButton";

interface Area {
  to: string;
  label: string;
  /** Paths that belong to this area, so its tab shows as current there. */
  owns: (path: string) => boolean;
}

/** An area with a tab in the phone's bottom bar, which shows an icon above the label. */
interface BarArea extends Area {
  icon: ReactNode;
}

const OVERVIEW: BarArea = {
  to: "/",
  label: "Overview",
  icon: <OverviewIcon size={22} />,
  owns: (p) => p === "/",
};
const RESEARCH: BarArea = {
  to: "/research",
  label: "Research",
  icon: <SearchIcon size={22} />,
  owns: (p) => p.startsWith("/research"),
};
const LAB: BarArea = {
  to: "/lab",
  label: "Lab",
  icon: <LabIcon size={22} />,
  owns: (p) => p.startsWith("/lab") || p.startsWith("/backtests"),
};
const COMPARE: BarArea = {
  to: "/compare",
  label: "Compare",
  icon: <CompareIcon size={22} />,
  owns: (p) => p.startsWith("/compare"),
};
const ADMIN: Area = {
  to: "/admin",
  label: "Admin",
  owns: (p) => p.startsWith("/admin"),
};
/** On a phone, Account and Admin are reached through More. */
const MORE: BarArea = {
  to: "/more",
  label: "More",
  icon: <MoreIcon size={22} />,
  owns: (p) => p === "/more" || p === "/account" || p.startsWith("/admin"),
};

/** The phone top bar's title for the page at `path`. */
function pageTitle(path: string): string {
  if (path === "/") return "Overview";
  if (path === "/research") return "Research";
  if (path === "/lab") return "New backtest";
  if (path === "/lab/history") return "History";
  if (path.startsWith("/backtests/")) return "Backtest";
  if (path === "/compare") return "Compare";
  if (path === "/account") return "Account";
  if (path.startsWith("/admin")) return "Admin";
  if (path === "/more") return "More";
  return "TirelessInvest";
}

export function Layout() {
  const { me } = useAuth();
  const { pathname } = useLocation();
  // Hiding the Admin tab is cosmetic; the API enforces admin on every /admin call.
  const tabs = me?.is_admin
    ? [OVERVIEW, RESEARCH, LAB, COMPARE, ADMIN]
    : [OVERVIEW, RESEARCH, LAB, COMPARE];
  const current = (area: Area) => (area.owns(pathname) ? "page" : undefined);

  return (
    <div className="app">
      <header className="topbar desktop-only">
        <Link to="/" className="brand" aria-label="TirelessInvest, home">
          <Brand />
        </Link>
        <nav aria-label="Main" className="tabs">
          {tabs.map((t) => (
            <Link key={t.to} to={t.to} aria-current={current(t)}>{t.label}</Link>
          ))}
        </nav>
        <div className="topbar-actions">
          <ThemeButton />
          <Link to="/lab" className="button-link">New backtest</Link>
          <AccountMenu />
        </div>
      </header>

      <header className="phone-bar phone-only">
        <BrandMark />
        <h1>{pageTitle(pathname)}</h1>
        <ThemeButton />
        <Link to="/lab" className="icon-button primary" aria-label="New backtest">
          <PlusIcon size={18} />
        </Link>
      </header>

      <main>
        <Outlet />
      </main>

      <footer>
        Simulated money only. Past performance in a backtest does not predict future results.
        {/* The How it works link joins this footer with its page (#150). */}
        <div className="release">{releaseLabel}</div>
      </footer>

      <nav aria-label="Main" className="tab-bar phone-only">
        {[OVERVIEW, RESEARCH, LAB, COMPARE, MORE].map((t) => (
          <Link key={t.to} to={t.to} aria-current={current(t)}>
            {t.icon}
            {t.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
