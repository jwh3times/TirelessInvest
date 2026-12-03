// The road to paper trading as a numbered list of its steps, each ticked once done. Overview's
// Road panel (#146) and Portfolios' gate (#150) both draw it from roadToPaperTrading, so the two
// never disagree for the same user.
import type { Road } from "../lib/overviewView";

export function RoadSteps({ road }: { road: Road }) {
  return (
    <ol className="road" aria-label={`${road.done} of ${road.steps.length} steps done`}>
      {road.steps.map((s, i) => (
        <li key={s.title} className={s.done ? "done" : undefined}>
          <span className="road-mark mono" aria-hidden="true">{s.done ? "✓" : i + 1}</span>
          <span className="road-text">
            <strong>
              {s.title}
              <span className="sr-only">{s.done ? ": done" : ": not yet"}</span>
            </strong>
            <span className="small sec">{s.detail}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
