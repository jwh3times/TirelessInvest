// The names a list shows for a run's strategy, universe and risk level, from the catalogue: History
// (#141) and the ⌘K palette (#151) name a run the same way. Moved here from HistoryPage.tsx.
import type { BacktestListItem, Catalog } from "./types";

export function catalogNames(catalog: Catalog | undefined) {
  return {
    strategy: (key: string) => catalog?.strategies.find((s) => s.key === key)?.label ?? key,
    universe: (b: BacktestListItem) =>
      b.mix_label ??
      b.universe.symbols?.join(" ") ??
      catalog?.universes.find((u) => u.key === b.universe.preset)?.label ??
      b.universe.preset ??
      "–",
    risk: (b: BacktestListItem) =>
      b.legacy_risk_level != null
        ? `${b.legacy_risk_level} · old 1–5 scale`
        : [b.risk_level, catalog?.risk_levels.find((r) => r.level === b.risk_level)?.label]
            .filter(Boolean)
            .join(" · "),
  };
}

export type Names = ReturnType<typeof catalogNames>;
