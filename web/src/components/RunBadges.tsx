import { labelRun, OLD_SCORING_HINT, OLD_SCORING_NOTE, type Labelled } from "../lib/runLabel";

/** A saved run's badges, as every list shows them: its verdict, or each reason it is never
 *  ranked. */
export function RunBadges({ run }: { run: Labelled }) {
  return (
    <span className="run-badges">
      {labelRun(run).badges.map((b) => (
        <span key={b.kind} className={`verdict-badge ${b.kind}`}
          title={b.kind === "old_scoring" ? OLD_SCORING_HINT : undefined}>
          {b.text}
        </span>
      ))}
    </span>
  );
}

/** What old scoring means, under a list that shows a run with it: the badge's tooltip can't be
 *  read on a phone. */
export function OldScoringNote({ runs }: { runs: { old_scoring: boolean }[] }) {
  if (!runs.some((r) => r.old_scoring)) return null;
  return <p className="small sec old-scoring-note">{OLD_SCORING_NOTE}</p>;
}
