// A saved backtest's result page (#142), at its own address. Its header names the run and its
// settings and holds the result's actions: Copy link, Add to compare (#147) and Duplicate & edit
// (#143).
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { CompareIcon, CopyIcon, LinkIcon } from "../components/icons";
import { Results } from "../components/Results";
import { api } from "../lib/api";
import { historyCompareLink } from "../lib/compareUrl";
import { ago, dateTime } from "../lib/format";
import { duplicateLink } from "../lib/labPrefill";
import { configPills } from "../lib/resultView";
import type { BacktestRecord, Catalog } from "../lib/types";

/** Copies the result's address, then says so (or that it couldn't) for a few seconds. */
function CopyLink({ id }: { id: string }) {
  const [status, setStatus] = useState<"copied" | "failed" | null>(null);
  useEffect(() => {
    if (!status) return;
    const t = setTimeout(() => setStatus(null), 4000);
    return () => clearTimeout(t);
  }, [status]);
  const url = `${window.location.origin}/backtests/${id}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  };
  return (
    <span className="copy-link">
      <button type="button" className="ghost" onClick={copy}>
        <LinkIcon size={16} /> Copy link
      </button>
      <span role="status" className="small sec">
        {status === "copied" && "Link copied"}
        {status === "failed" && "Couldn't copy: the link is this page's address"}
      </span>
    </span>
  );
}

export function BacktestPage() {
  const { id } = useParams();
  const q = useQuery({
    queryKey: ["backtests", id],
    queryFn: () => api<BacktestRecord>(`/backtests/${id}`),
  });
  // Only for the pills' names: until it loads, or if it fails, they show the saved keys.
  const catalog = useQuery({ queryKey: ["catalog"], queryFn: () => api<Catalog>("/catalog") });
  if (q.isLoading) return <p className="muted">Loading…</p>;
  if (q.error) return <p className="error">{q.error.message}</p>;
  const { report, name, created_at, duration_ms, old_scoring } = q.data!;
  const pills = configPills(report, catalog.data);
  return (
    <div className="result-page">
      <section className="result-header">
        <div className="result-title">
          {/* The phone board's back button; on a desktop the Lab tab leads back. */}
          <Link to="/lab/history" className="back-link phone-only">← History</Link>
          <span className="tile-label" title={dateTime(created_at)}>
            Backtest · saved {ago(created_at)} · ran in {(duration_ms / 1000).toFixed(1)} s
          </span>
          {/* An h2, as on every page: on a phone the top bar holds the h1. */}
          <h2>{name || pills[0]}</h2>
          <ul className="pills" aria-label="Settings">
            {pills.map((p, i) => <li key={i} className="pill">{p}</li>)}
          </ul>
        </div>
        <div className="result-actions">
          <CopyLink id={q.data!.id} />
          {/* To History with this run ticked, to pick the runs to compare it with. */}
          <Link to={historyCompareLink([q.data!.id])} className="button-link ghost">
            <CompareIcon size={16} /> Add to compare
          </Link>
          <Link to={duplicateLink(q.data!.id)} className="button-link ghost">
            <CopyIcon size={16} /> Duplicate &amp; edit
          </Link>
        </div>
      </section>
      <Results report={report} oldScoring={old_scoring} leveraged={q.data!.leveraged} />
    </div>
  );
}
