// New backtest's pre-run check (#144): what the run is about to test, each line fine (✓) or a
// warning (!), before it runs. A late-starting symbol gets the run's own warning, from the same
// stored first trading days: the catalogue's for a preset, the lookup's for custom symbols.
import type { LabForm } from "./labPrefill";
import type { Catalog } from "./types";

export interface CheckItem {
  ok: boolean;
  text: string;
}

/** The custom symbols field as a list, upper-cased and each once, as the API reads it. */
export function customSymbolList(form: LabForm): string[] {
  const typed = form.customSymbols.split(/[\s,]+/).filter(Boolean);
  return [...new Set(typed.map((s) => s.toUpperCase()))];
}

/** How long after the start a symbol's first trading day can be before it counts as joining
 *  late: the run's rule (`engine/backtest.py`). */
export const LATE_START_DAYS = 7;

/** `iso` plus `days`, as `YYYY-MM-DD`. */
export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** The universe's symbols and their first trading days, null where unknown. */
function firstDates(
  form: LabForm,
  catalog: Catalog,
  lookup: Record<string, string | null>,
): [string, string | null][] {
  if (form.universeMode === "custom") {
    return customSymbolList(form).map((s) => [s, lookup[s] ?? null]);
  }
  const universe = catalog.universes.find((u) => u.key === form.preset);
  return (universe?.symbols ?? []).map((s) => [s, universe!.first_dates[s] ?? null]);
}

/** `lookup` holds the custom symbols' first trading days; a preset's come from the catalogue. */
export function preRunCheck(
  form: LabForm,
  catalog: Catalog,
  today: string,
  lookup: Record<string, string | null>,
): CheckItem[] {
  const items: CheckItem[] = [];
  const years = form.holdoutYears;
  items.push(
    years
      ? { ok: true, text: `Last ${years === 1 ? "year" : `${years} years`} held out and reported separately` }
      : { ok: false, text: "Nothing held out: every year is in-sample" },
  );

  const fee = Number(form.feeBps) || 0;
  const slip = Number(form.slipBps) || 0;
  items.push(
    fee + slip > 0
      ? { ok: true, text: `Costs on: ${fee} bps fee and ${slip} bps slippage per trade` }
      : { ok: false, text: "Costs off: no fees or slippage, so results flatter the strategy" },
  );

  const dates = firstDates(form, catalog, lookup);
  // The run's data begins at the start, or later when every symbol starts later.
  const known = dates.map(([, d]) => d).filter((d): d is string => d != null);
  const earliest = known.length === dates.length && known.length ? known.sort()[0] : null;
  const begins = earliest && earliest > form.startDate ? earliest : form.startDate;
  const from = begins.slice(0, 7);
  const to = form.endDate.slice(0, 7);
  if (!catalog.long_bear_markets.some((b) => from <= b.peak && b.trough <= to)) {
    const end = form.endDate === today ? "today" : form.endDate.slice(0, 4);
    items.push({ ok: false, text: `No long bear market between ${begins.slice(0, 4)} and ${end}` });
  }

  const universe = catalog.universes.find((u) => u.key === form.preset);
  if (form.universeMode === "preset" && universe?.survivorship_biased) {
    items.push({ ok: false, text: "Today's winners, picked with hindsight: results will be labelled and never ranked" });
  }

  // The run's rule: no data within a week of the start date.
  const joinsLater = addDays(form.startDate, LATE_START_DAYS);
  const late = dates.filter(([, d]) => d != null && d > joinsLater);
  if (late.length) {
    const detail = late.map(([s, d]) => `${s} (${d})`).join(", ");
    items.push({
      ok: false,
      text: `Some symbols have no data at the start date and join later: ${detail}.`,
    });
  }
  return items;
}
