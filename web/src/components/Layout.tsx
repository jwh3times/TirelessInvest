import { Link, NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { releaseLabel } from "../lib/release";
import { supabase } from "../lib/supabase";
import { Brand } from "./Brand";
import { ThemeButton } from "./ThemeButton";

export function Layout() {
  const { me } = useAuth();
  return (
    <div className="app">
      <header className="topbar">
        <Link to="/" className="brand" aria-label="TirelessInvest, the Lab">
          <Brand />
        </Link>
        <nav aria-label="Main">
          <NavLink to="/" end>
            Lab
          </NavLink>
          <NavLink to="/backtests">History</NavLink>
          {/* Hiding the link is cosmetic; the API enforces admin on every /admin call. */}
          {me?.is_admin && <NavLink to="/admin">Admin</NavLink>}
        </nav>
        <div className="topbar-user">
          <ThemeButton />
          <NavLink to="/account" title="Your account">
            {me?.email}
          </NavLink>
          <button className="ghost" onClick={() => supabase.auth.signOut()}>
            Sign out
          </button>
        </div>
      </header>
      <main>
        <Outlet />
      </main>
      <footer>
        Simulated money only. Past performance in a backtest does not predict future results.
        <div className="release">{releaseLabel}</div>
      </footer>
    </div>
  );
}
