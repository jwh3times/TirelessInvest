// The ⌘K command palette's matching (#151): what it offers, and in what order, for the text typed.
// It finds pages, the user's saved runs by name and a few actions, and nothing else. No React and
// no network (palette.test.ts): the palette fetches the runs and hands them in.
import { compareLink, MAX_COMPARED, MIN_COMPARED } from "./compareUrl";

/** A saved run the run search returned. An unnamed run goes by its strategy's label, as History
 *  shows it, and the run search matches it by that label too. */
export interface PaletteRun {
  id: string;
  name: string | null;
  strategyLabel: string;
  /** The universe as History names it: the preset's label, or a custom list's symbols. */
  universeLabel: string;
  /** `YYYY-MM-DD`. */
  startDate: string;
  endDate: string;
  /** Why the run is never ranked (runLabel.ts), or null. */
  labels: string | null;
}

export interface PaletteContext {
  isAdmin: boolean;
  /** The runs ticked in History, in the order ticked; empty anywhere else. */
  ticked: string[];
  runs: PaletteRun[];
}

export interface PaletteEntry {
  kind: "page" | "run" | "action";
  /** What the palette shows, and what the typed text is matched against. */
  label: string;
  /** Where choosing it goes. */
  to: string;
  detail?: string;
}

interface Page extends PaletteEntry {
  adminOnly?: boolean;
}

const PAGES: Page[] = [
  { kind: "page", label: "Overview", to: "/" },
  { kind: "page", label: "Research", to: "/research" },
  { kind: "page", label: "Lab", to: "/lab" },
  { kind: "page", label: "History", to: "/lab/history" },
  { kind: "page", label: "Compare", to: "/compare" },
  { kind: "page", label: "Portfolios", to: "/portfolios" },
  { kind: "page", label: "How it works", to: "/how-it-works" },
  { kind: "page", label: "Account", to: "/account" },
  { kind: "page", label: "Admin", to: "/admin", adminOnly: true },
];

/** A run's second line, which tells runs of one name apart: its strategy (unless that is already
 *  its name), its universe, its years and why it is never ranked. */
function runDetail(r: PaletteRun): string {
  const years = `${r.startDate.slice(0, 4)}–${r.endDate.slice(0, 4)}`;
  return [r.name ? r.strategyLabel : null, r.universeLabel, years, r.labels]
    .filter(Boolean).join(" · ");
}

/** How well `label` matches `typed` (lowercased, trimmed): 0 exact, 1 prefix, 2 inside; null if
 *  it doesn't. */
function score(label: string, typed: string): number | null {
  const l = label.toLowerCase();
  if (l === typed) return 0;
  if (l.startsWith(typed)) return 1;
  if (l.includes(typed)) return 2;
  return null;
}

/** The most runs listed: the best matches among the many a search may return. */
const MAX_RUNS = 8;

/** What the palette lists for `query`: the best matches first, ties in the order offered, and
 *  no more than MAX_RUNS runs. */
export function searchPalette(query: string, ctx: PaletteContext): PaletteEntry[] {
  const typed = query.trim().toLowerCase();
  const { ticked } = ctx;
  const comparable = ticked.length >= MIN_COMPARED && ticked.length <= MAX_COMPARED;
  const entries: PaletteEntry[] = [
    { kind: "action", label: "New backtest", to: "/lab" },
    ...(comparable
      ? [{
          kind: "action" as const,
          label: `Compare the ${ticked.length} ticked runs`,
          to: compareLink(ticked),
        }]
      : []),
    ...PAGES.filter((p) => !p.adminOnly || ctx.isAdmin).map(({ adminOnly: _, ...page }) => page),
    ...ctx.runs.map((r): PaletteEntry => ({
      kind: "run",
      label: r.name || r.strategyLabel,
      to: `/backtests/${r.id}`,
      detail: runDetail(r),
    })),
  ];
  let runsLeft = MAX_RUNS;
  return entries
    .map((entry, order) => ({ entry, order, score: score(entry.label, typed) }))
    .filter((m): m is typeof m & { score: number } => m.score != null)
    .sort((a, b) => a.score - b.score || a.order - b.order)
    .map((m) => m.entry)
    .filter((e) => e.kind !== "run" || runsLeft-- > 0);
}
