import {
  BADGE_TEXT,
  type BadgeKind,
  type Labelled,
  labelRun,
  OLD_SCORING_HINT,
  OLD_SCORING_NOTE,
} from "../lib/runLabel";

export function Badge({ kind }: { kind: BadgeKind }) {
  return (
    <span className={`verdict-badge ${kind}`}
      title={kind === "old_scoring" ? OLD_SCORING_HINT : undefined}>
      {BADGE_TEXT[kind]}
    </span>
  );
}

export function LeverageBadge({ leveraged }: { leveraged?: boolean }) {
  return leveraged ? <Badge kind="leveraged" /> : null;
}

/** A saved run's verdict or reasons for exclusion, plus any leverage warning. */
export function RunBadges({ run }: { run: Labelled }) {
  return (
    <span className="run-badges">
      {labelRun(run).badges.map((b) => <Badge key={b.kind} kind={b.kind} />)}
    </span>
  );
}

/** What old scoring means, under a list that shows a run with it: the badge's tooltip can't be
 *  read on a phone. */
export function OldScoringNote({ runs }: { runs: { old_scoring: boolean }[] }) {
  if (!runs.some((r) => r.old_scoring)) return null;
  return <p className="small sec old-scoring-note">{OLD_SCORING_NOTE}</p>;
}
