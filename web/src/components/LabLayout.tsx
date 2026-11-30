import { NavLink, Outlet } from "react-router-dom";

/** Lab's frame: its two tabs, New backtest and History, above whichever is open. */
export function LabLayout() {
  return (
    <div className="lab-area">
      <nav aria-label="Lab" className="lab-tabs">
        <NavLink to="/lab" end>New backtest</NavLink>
        <NavLink to="/lab/history">History</NavLink>
      </nav>
      <Outlet />
    </div>
  );
}
