import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useMatch } from "react-router-dom";
import { api } from "../lib/api";
import { templateLink } from "../lib/labPrefill";
import type { BacktestPage, Catalog } from "../lib/types";

/** Lab's frame: its two tabs, New backtest and History with the user's run count, above whichever
 *  is open. New backtest also offers to start from a template or a past run. */
export function LabLayout() {
  // One item is enough: only the total is read. Saving or deleting a run refetches it, since both
  // invalidate every "backtests" query.
  const count = useQuery({
    queryKey: ["backtests", "count"],
    queryFn: () => api<BacktestPage>("/backtests?limit=1"),
    select: (page) => page.total,
  });
  const onNewBacktest = useMatch("/lab") != null;
  return (
    <div className="lab-area">
      <div className="lab-head">
        <nav aria-label="Lab" className="lab-tabs">
          <NavLink to="/lab" end>New backtest</NavLink>
          <NavLink to="/lab/history">
            History
            {count.data != null && (
              <span className="tab-count mono">{count.data}</span>
            )}
          </NavLink>
        </nav>
        {onNewBacktest && <StartFrom />}
      </div>
      <Outlet />
    </div>
  );
}

/** "Start from a template or a past run": the templates open in a list under the line. */
function StartFrom() {
  const catalog = useQuery({ queryKey: ["catalog"], queryFn: () => api<Catalog>("/catalog") });
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !root.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  const templates = catalog.data?.templates ?? [];
  return (
    <div className="start-from small sec" ref={root}>
      Start from{" "}
      <button type="button" className="link" aria-expanded={open} aria-controls="lab-templates"
        disabled={templates.length === 0} onClick={() => setOpen((o) => !o)}>
        a template
      </button>{" "}
      or <Link to="/lab/history">a past run</Link>
      {open && (
        <ul id="lab-templates" className="card template-menu" aria-label="Templates">
          {templates.map((t) => (
            <li key={t.key}>
              <Link to={templateLink(t.key)} onClick={() => setOpen(false)}>
                <strong>{t.name}</strong>
                <span className="small sec">{t.description}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
