// How a saved backtest is labelled in a list (History, Compare, Overview and the Lab).
// A run on a survivorship-biased universe, or with old scoring, is never ranked, so no list may
// show it as better or worse: its badges say why instead. Its result page still shows the verdict,
// beside the warning.
import type { BacktestListItem, Verdict } from "./types";

/** A single line needs room for the weights even when the run has a name. */
export const runTitle = (name: string | null, mixLabel: string | undefined, strategy: string) =>
  name && mixLabel && name !== mixLabel ? `${name} · ${mixLabel}` : name || mixLabel || strategy;

/** History and the leaderboard can put a named run's weights on a separate line. */
export function runName(
  run: Pick<BacktestListItem, "name" | "mix_label" | "strategy">,
  names: { strategy: (key: string) => string },
) {
  return run.name || run.mix_label || names.strategy(run.strategy);
}

export type BadgeKind = "better" | "worse" | "old_scoring" | "biased" | "not_comparable" | "leveraged";

export interface RunLabels {
  /** The verdict or each reason the run is never ranked, then any leverage warning. */
  badges: { kind: BadgeKind; text: string }[];
  /** "Custom universe" for a run on the user's own symbol list, which is ranked but labelled. */
  customLabel: string | null;
}

/** A list item always has a verdict; a compared run has none when the runs share fewer than two
 *  dates, and is then not comparable. */
export type Labelled = Pick<BacktestListItem, "biased" | "custom" | "old_scoring" | "leveraged"> & {
  verdict: Verdict | null;
};

/** What old scoring means, and what to do about it. */
export const OLD_SCORING_HINT =
  "Cash earned 0% and Sharpe ignored T-bills. Run it again to rank it.";

/** The hint on its own line, under a list with such a run in it. */
export const OLD_SCORING_NOTE = `Old scoring: ${OLD_SCORING_HINT[0].toLowerCase()}${OLD_SCORING_HINT.slice(1)}`;

export const BADGE_TEXT: Record<BadgeKind, string> = {
  better: "Better risk-adjusted",
  worse: "Worse risk-adjusted",
  old_scoring: "Old scoring",
  biased: "Biased · not ranked",
  not_comparable: "Not comparable",
  leveraged: "Leveraged",
};

const CUSTOM_LABEL = "Custom universe";

/** Where a mix or run has only one line of text and no room for badges. */
export function withLeverage(text: string, leveraged?: boolean): string {
  return leveraged ? `${text} · ${BADGE_TEXT.leveraged}` : text;
}

type Flags = Pick<Labelled, "biased" | "old_scoring">;

/** Whether the run stays out of every ranking whatever its figures, so that no list may colour
 *  them as a win or a loss. */
export const neverRanked = (run: Flags): boolean => run.biased || run.old_scoring;

/** Why the run is never ranked: every reason that applies. */
function unrankedKinds(run: Flags): BadgeKind[] {
  const kinds: BadgeKind[] = [];
  if (run.old_scoring) kinds.push("old_scoring");
  if (run.biased) kinds.push("biased");
  return kinds;
}

function verdictKind(verdict: Verdict | null): BadgeKind {
  // The API sets better_risk_adjusted to null exactly when the verdict isn't comparable.
  const better = verdict?.better_risk_adjusted;
  if (better == null) return "not_comparable";
  return better ? "better" : "worse";
}

export function labelRun(run: Labelled): RunLabels {
  const kinds = neverRanked(run) ? unrankedKinds(run) : [verdictKind(run.verdict)];
  if (run.leveraged) kinds.push("leveraged");
  return {
    badges: kinds.map((kind) => ({ kind, text: BADGE_TEXT[kind] })),
    customLabel: run.custom ? CUSTOM_LABEL : null,
  };
}

/** Exclusions, custom symbols and leverage beside the run's name. Null for a plain run. */
export function noteLabels(run: Flags & { custom?: boolean; leveraged?: boolean }): string | null {
  const labels = unrankedKinds(run).map((kind) => BADGE_TEXT[kind]);
  if (run.custom) labels.push(CUSTOM_LABEL);
  if (run.leveraged) labels.push(BADGE_TEXT.leveraged);
  return labels.length ? labels.join(" · ") : null;
}

/** A run's Sharpe less its benchmark's over the same dates: above zero exactly when it was
 *  better risk-adjusted. Null when either Sharpe is undefined. */
export function sharpeEdge(verdict: Verdict): number | null {
  const { sharpe, benchmark_sharpe } = verdict;
  return sharpe == null || benchmark_sharpe == null ? null : sharpe - benchmark_sharpe;
}
