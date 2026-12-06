// The run's late-start rule (`engine/backtest.py`): a symbol whose first trading day is more than
// a week after the start has no data there and joins later. New backtest's pre-run check and
// Research's universe cards both apply it, so they warn about the same symbols the run does.

const LATE_START_DAYS = 7;

/** `iso` plus `days`, as `YYYY-MM-DD`. */
function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Whether a symbol first trading on `firstDay` joins a run starting on `start` late. Both are
 *  `YYYY-MM-DD`. */
export function startsLate(firstDay: string, start: string): boolean {
  return firstDay > addDays(start, LATE_START_DAYS);
}
