// Which runs Compare shows (#147). The comparison lives only in the URL, `/compare?ids=a,b`, so it
// survives a reload and can be bookmarked; nothing is saved on the server. History takes the same
// list as `?compare=` to come back with those runs ticked. No React and no network
// (compareUrl.test.ts).

/** The fewest and the most runs one comparison holds; the API refuses fewer or more. */
export const MIN_COMPARED = 2;
export const MAX_COMPARED = 4;

const RUN_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Each valid run ID once, lowercased, in the order first named, at most four. */
function normalise(ids: Iterable<string>): string[] {
  const kept: string[] = [];
  for (const raw of ids) {
    const id = raw.trim().toLowerCase();
    if (RUN_ID.test(id) && !kept.includes(id)) kept.push(id);
    if (kept.length === MAX_COMPARED) break;
  }
  return kept;
}

/** The run IDs in an `ids` (or History's `compare`) parameter: what isn't a run ID is dropped,
 *  a repeat is kept once, and only the first four count. */
export function parseCompareIds(value: string | null): string[] {
  return value ? normalise(value.split(",")) : [];
}

// UUIDs need no escaping, and an unescaped comma keeps the address readable.
const query = (key: string, ids: string[]) => {
  const kept = normalise(ids);
  return kept.length ? `?${key}=${kept.join(",")}` : "";
};

/** The Compare page for these runs. */
export const compareLink = (ids: string[]) => `/compare${query("ids", ids)}`;

/** The API's comparison of these runs, which takes each ID as its own `ids` parameter. */
export const compareApiPath = (ids: string[]) =>
  `/backtests/compare?${ids.map((id) => `ids=${encodeURIComponent(id)}`).join("&")}`;

/** History, with these runs ticked, to add more to the comparison. */
export const historyCompareLink = (ids: string[]) => `/lab/history${query("compare", ids)}`;

export type AddResult =
  | { ids: string[]; added: true }
  | { ids: string[]; added: false; reason: "duplicate" | "full" };

/** The comparison with `id` added at the end; refused when it is already there or holds four. */
export function addRun(ids: string[], id: string): AddResult {
  if (ids.includes(id.toLowerCase())) return { ids, added: false, reason: "duplicate" };
  if (ids.length >= MAX_COMPARED) return { ids, added: false, reason: "full" };
  return { ids: [...ids, id.toLowerCase()], added: true };
}

/** The comparison without `id`. */
export const removeRun = (ids: string[], id: string) => ids.filter((x) => x !== id.toLowerCase());
