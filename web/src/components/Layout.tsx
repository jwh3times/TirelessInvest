// The Night Desk shell (#134). At desktop widths: header tabs, New backtest, the theme button and
// the account menu. Below the phone breakpoint in styles.css (760px), a top bar with the page's
// title and a bottom tab bar take their place; the More page holds what the account menu holds,
// with Portfolios and How it works. lib/navigation.ts says which tab owns each page. The ⌘K
// palette (#151) opens from the header's box, the phone's search button or the shortcut.
import { type ReactNode, useCallback, useState } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { type AreaKey, owns, pageTitle } from "../lib/navigation";
import { releaseLabel } from "../lib/release";
import { AccountMenu } from "./AccountMenu";
import { Brand, BrandMark } from "./Brand";
import { CommandPalette, PaletteBox, PaletteButton, usePaletteShortcut } from "./CommandPalette";
import { CompareIcon, LabIcon, MoreIcon, OverviewIcon, PlusIcon, SearchIcon } from "./icons";
import { ThemeButton } from "./ThemeButton";

interface Area {
  key: AreaKey;
  to: string;
  label: string;
  /** Not built yet: the tab is greyed and carries this phase's pill (Portfolios, Phase 2). */
  phase?: string;
}

/** An area with a tab in the phone's bottom bar, which shows an icon above the label. */
interface BarArea extends Area {
  icon: ReactNode;
}

const OVERVIEW: BarArea = {
  key: "overview",
  to: "/",
  label: "Overview",
  icon: <OverviewIcon size={22} />,
};
const RESEARCH: BarArea = {
  key: "research",
  to: "/research",
  label: "Research",
  icon: <SearchIcon size={22} />,
};
const LAB: BarArea = { key: "lab", to: "/lab", label: "Lab", icon: <LabIcon size={22} /> };
const COMPARE: BarArea = {
  key: "compare",
  to: "/compare",
  label: "Compare",
  icon: <CompareIcon size={22} />,
};
const PORTFOLIOS: Area = {
  key: "portfolios",
  to: "/portfolios",
  label: "Portfolios",
  phase: "Phase 2",
};
const ADMIN: Area = { key: "admin", to: "/admin", label: "Admin" };
const MORE: BarArea = { key: "more", to: "/more", label: "More", icon: <MoreIcon size={22} /> };

export function Layout() {
  const { me } = useAuth();
  const { pathname } = useLocation();
  // Hiding the Admin tab is cosmetic; the API enforces admin on every /admin call.
  const tabs = me?.is_admin
    ? [OVERVIEW, RESEARCH, LAB, COMPARE, PORTFOLIOS, ADMIN]
    : [OVERVIEW, RESEARCH, LAB, COMPARE, PORTFOLIOS];
  const current = (area: Area) => (owns(area.key, pathname) ? "page" : undefined);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const openPalette = useCallback(() => setPaletteOpen(true), []);
  const closePalette = useCallback(() => setPaletteOpen(false), []);
  usePaletteShortcut(openPalette);

  return (
    <div className="app">
      <header className="topbar desktop-only">
        <Link to="/" className="brand" aria-label="TirelessInvest, home">
          <Brand />
        </Link>
        <nav aria-label="Main" className="tabs">
          {tabs.map((t) => (
            <Link key={t.to} to={t.to} aria-current={current(t)}
              className={t.phase ? "tab-later" : undefined}>
              {t.label}
              {t.phase && <span className="pill">{t.phase}</span>}
            </Link>
          ))}
        </nav>
        <div className="topbar-actions">
          <PaletteBox onOpen={openPalette} />
          <ThemeButton />
          <Link to="/lab" className="button-link">New backtest</Link>
          <AccountMenu />
        </div>
      </header>

      <header className="phone-bar phone-only">
        <BrandMark />
        <h1>{pageTitle(pathname)}</h1>
        <PaletteButton onOpen={openPalette} />
        <ThemeButton />
        <Link to="/lab" className="icon-button primary" aria-label="New backtest">
          <PlusIcon size={18} />
        </Link>
      </header>

      <main>
        <Outlet />
      </main>

      <footer>
        Simulated money only. Past performance in a backtest does not predict future results.{" "}
        <Link to="/how-it-works">How it works</Link>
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

      {paletteOpen && <CommandPalette onClose={closePalette} />}
    </div>
  );
}
