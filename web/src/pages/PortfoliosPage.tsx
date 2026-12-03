// Paper portfolios (#150), after the Portfolios board: a placeholder for Phase 2 (PRD §7). It
// explains what a paper portfolio will be and shows the gate a strategy must pass first, drawn
// from the same road to paper trading as Overview's. No portfolio behaviour exists yet.
import { useQuery } from "@tanstack/react-query";
import { RoadSteps } from "../components/RoadSteps";
import { api } from "../lib/api";
import { roadToPaperTrading } from "../lib/overviewView";
import type { ResearchSummary } from "../lib/types";

function Gate() {
  // Under "backtests", as Overview's, so the two share one cached summary.
  const summary = useQuery({
    queryKey: ["backtests", "summary"],
    queryFn: () => api<ResearchSummary>("/backtests/summary"),
  });
  return (
    <section className="card portfolios-panel" aria-labelledby="gate-title">
      <div className="stack-tight">
        <h2 id="gate-title" className="tile-label">The gate a strategy must pass</h2>
        <span className="small sec">
          For your top-ranked run, as on Overview's road to paper trading.
        </span>
      </div>
      {summary.error ? (
        <p className="error">{summary.error.message}</p>
      ) : !summary.data ? (
        <p className="muted">Loading…</p>
      ) : (
        <RoadSteps road={roadToPaperTrading(summary.data)} />
      )}
    </section>
  );
}

export function PortfoliosPage() {
  return (
    <div className="portfolios">
      <div role="note" className="stub-note">
        <span className="pill">Phase 2</span>
        <span>
          Paper portfolios aren't built yet. This page keeps their place and explains the gate a
          strategy must pass first.
        </span>
      </div>

      <div className="portfolios-head">
        <div className="stack-tight">
          {/* On a phone the top bar's h1 already says Paper portfolios. */}
          <h1 className="desktop-only">Paper portfolios</h1>
          <p className="sec portfolios-intro">
            A strategy that has earned it runs every trading day with simulated money, using the
            same decision and fill rules as a backtest. You can pause, resume or close it; you
            can't override its trades.
          </p>
        </div>
        <button type="button" className="portfolios-create" disabled>
          Create portfolio · not yet available
        </button>
      </div>

      <div className="portfolios-grid">
        <Gate />
        <section className="card portfolios-panel" aria-labelledby="later-title">
          <h2 id="later-title" className="tile-label">A portfolio card, later</h2>
          <div className="portfolio-sketch" aria-hidden="true">
            <div className="spread"><span className="sk title" /><span className="sk tag" /></div>
            <span className="sk chart" />
            <div className="sk-row">
              <span className="sk" /><span className="sk" /><span className="sk" />
            </div>
          </div>
          <p className="small sec">
            Value and performance since creation against SPY, holdings, trade history, pause and
            close.
          </p>
        </section>
      </div>

      <section className="card portfolios-panel" aria-labelledby="scope-title">
        <h2 id="scope-title" className="tile-label">Out of scope, permanently</h2>
        <p className="portfolios-scope">
          Trading anyone else's real money. Real-money trading (Phase 4) is the owner's own account
          only, behind the <span className="mono">live_trading</span> flag.
        </p>
      </section>
    </div>
  );
}
