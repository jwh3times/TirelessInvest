// How a saved backtest is labelled in a list (History, and later Overview and the palette).
// A run on a survivorship-biased universe is never ranked, so no list may show it as better or
// worse: its badge says why instead. Its result page still shows the verdict, beside the warning.
import type { BacktestListItem, Verdict } from "./types";

export type BadgeKind = "better" | "worse" | "biased" | "not_comparable";

export interface RunLabels {
  badge: { kind: BadgeKind; text: string };
  /** "Custom universe" for a run on the user's own symbol list, which is ranked but labelled. */
  customLabel: string | null;
}

/** A list item always has a verdict; a compared run has none when the runs share fewer than two
 *  dates, and is then not comparable. */
type Labelled = Pick<BacktestListItem, "biased" | "custom"> & { verdict: Verdict | null };

/** What every list says of a biased run in place of a verdict. */
export const BIASED_LABEL = "Biased · not ranked";

const BADGE_TEXT: Record<BadgeKind, string> = {
  better: "Better risk-adjusted",
  worse: "Worse risk-adjusted",
  biased: BIASED_LABEL,
  not_comparable: "Not comparable",
};

function badgeKind(run: Labelled): BadgeKind {
  if (run.biased) return "biased";
  // The API sets better_risk_adjusted to null exactly when the verdict isn't comparable.
  const better = run.verdict?.better_risk_adjusted;
  if (better == null) return "not_comparable";
  return better ? "better" : "worse";
}

export function labelRun(run: Labelled): RunLabels {
  const kind = badgeKind(run);
  return {
    badge: { kind, text: BADGE_TEXT[kind] },
    customLabel: run.custom ? "Custom universe" : null,
  };
}

/** A run's Sharpe less its benchmark's over the same dates: above zero exactly when it was
 *  better risk-adjusted. Null when either Sharpe is undefined. */
export function sharpeEdge(verdict: Verdict): number | null {
  const { sharpe, benchmark_sharpe } = verdict;
  return sharpe == null || benchmark_sharpe == null ? null : sharpe - benchmark_sharpe;
}
