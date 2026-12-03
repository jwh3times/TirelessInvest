// Overview's status strip (#149): how fresh the stored prices are, their data window and what the
// catalogue covers, from `GET /status`. Each item has a desktop text and a phone pill's short one.
// No React and no network (statusView.test.ts).
import type { PriceStatus } from "./types";

/** The price sync's schedule, Railway's `30 22 * * 1-5` cron (docs/INFRASTRUCTURE.md §9):
 *  22:30 UTC on weekdays. */
const SYNC_UTC = { hours: 22, minutes: 30 };
/** How long a sync has to finish before it counts as missed. */
const GRACE_MS = 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The latest scheduled sync that should have finished by `now`. */
function lastScheduledSync(now: Date): Date {
  const by = new Date(now.getTime() - GRACE_MS);
  let run = Date.UTC(by.getUTCFullYear(), by.getUTCMonth(), by.getUTCDate(), SYNC_UTC.hours,
    SYNC_UTC.minutes);
  if (run > by.getTime()) run -= DAY_MS;
  const weekend = (t: number) => [0, 6].includes(new Date(t).getUTCDay());
  while (weekend(run)) run -= DAY_MS;
  return new Date(run);
}

export interface StripItem {
  text: string;
  /** The phone's pill. */
  short: string;
}

/** `stale` covers a sync that has never run, too: either way the prices may be out of date. */
export type SyncTone = "ok" | "stale";

export interface StatusStripView {
  sync: StripItem & { tone: SyncTone };
  window: StripItem | null;
  /** Set when the window spans neither long bear market; `title` is the API's notice in full. */
  notice: (StripItem & { title: string }) | null;
  /** The catalogue's universes and symbols; desktop only, as the boards have it. */
  universes: string;
}

/** What the strip says when `GET /status` fails: nothing is known about the prices' freshness. */
export const UNKNOWN_SYNC: StatusStripView["sync"] = {
  tone: "stale",
  text: "Sync status unavailable",
  short: "Sync unknown",
};

const utcTime = (iso: string) => iso.slice(11, 16);

export function statusStrip(
  status: PriceStatus,
  universes: { symbols: string[] }[],
  now: Date,
): StatusStripView {
  const synced = status.last_synced_at;
  // Normalised to UTC, so the times read the same whatever offset the API writes.
  const iso = synced && new Date(synced).toISOString();
  const sync: StatusStripView["sync"] = !iso
    ? { tone: "stale", text: "Prices not synced yet", short: "Not synced" }
    : new Date(iso) >= lastScheduledSync(now)
      ? { tone: "ok", text: `Nightly sync OK · ${utcTime(iso)} UTC`, short: "Sync OK" }
      : {
          tone: "stale",
          text: `Nightly sync stale · last ran ${iso.slice(0, 10)} ${utcTime(iso)} UTC`,
          short: "Sync stale",
        };
  const w = status.data_window;
  const symbols = new Set(universes.flatMap((u) => u.symbols));
  return {
    sync,
    window: w && {
      text: `Data window ${w.first_date} → ${w.last_date}`,
      short: `${w.first_date.slice(0, 7)} → ${w.last_date.slice(0, 7)}`,
    },
    notice: w?.notice
      ? { text: "No long bear market in range", short: "No bear market", title: w.notice }
      : null,
    universes: `${universes.length} universes · ${symbols.size} symbols`,
  };
}
