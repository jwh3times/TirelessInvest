import { useQuery } from "@tanstack/react-query";
import { NavLink, Outlet } from "react-router-dom";
import { api } from "../lib/api";
import type { BacktestPage } from "../lib/types";

/** Lab's frame: its two tabs, New backtest and History with the user's run count, above whichever
 *  is open. */
export function LabLayout() {
  // One item is enough: only the total is read. Saving or deleting a run refetches it, since both
  // invalidate every "backtests" query.
  const count = useQuery({
    queryKey: ["backtests", "count"],
    queryFn: () => api<BacktestPage>("/backtests?limit=1"),
    select: (page) => page.total,
  });
  return (
    <div className="lab-area">
      <nav aria-label="Lab" className="lab-tabs">
        <NavLink to="/lab" end>New backtest</NavLink>
        <NavLink to="/lab/history">
          History
          {count.data != null && (
            <span className="tab-count mono">{count.data}</span>
          )}
        </NavLink>
      </nav>
      <Outlet />
    </div>
  );
}
