// Lab › History (#141), after the History boards: search and filters kept in the URL, a total
// that follows them, ticked runs compared (#147) or deleted together, and cards in place of the
// table on a phone.
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { SearchIcon } from "../components/icons";
import { RunMenu } from "../components/RunMenu";
import { api, ApiError, send } from "../lib/api";
import {
  addRun,
  compareLink,
  MAX_COMPARED,
  MIN_COMPARED,
  parseCompareIds,
} from "../lib/compareUrl";
import { ago, dateTime, money, num, pct, signedNum, signedPct } from "../lib/format";
import { labelRun, sharpeEdge } from "../lib/runLabel";
import type { BacktestListItem, BacktestPage, Catalog, HistoryFilters } from "../lib/types";

const PAGE_SIZE = 50;
const VERDICTS = [
  { value: undefined, label: "All" },
  { value: "better", label: "Better" },
  { value: "worse", label: "Worse" },
] as const;

function readFilters(params: URLSearchParams): HistoryFilters {
  const verdict = params.get("verdict");
  return {
    q: params.get("q") || undefined,
    strategy: params.get("strategy") || undefined,
    universe: params.get("universe") || undefined,
    verdict: verdict === "better" || verdict === "worse" ? verdict : undefined,
  };
}

function listPath(filters: HistoryFilters, offset: number): string {
  const params = new URLSearchParams({ limit: `${PAGE_SIZE}`, offset: `${offset}` });
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
  return `/backtests?${params}`;
}

/** The names a list shows for a run's strategy, universe and risk level, from the catalogue. */
function catalogNames(catalog: Catalog | undefined) {
  return {
    strategy: (key: string) => catalog?.strategies.find((s) => s.key === key)?.label ?? key,
    universe: (b: BacktestListItem) =>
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

type Names = ReturnType<typeof catalogNames>;

/** Plus is the accent, minus the negative colour; a biased run's edge stays neutral, unranked. */
const edgeTone = (v: number | null, neutral = false) =>
  v == null || neutral ? "muted" : v > 0 ? "edge-up" : "edge-down";

function Badge({ run }: { run: BacktestListItem }) {
  const { badge } = labelRun(run);
  return <span className={`verdict-badge ${badge.kind}`}>{badge.text}</span>;
}

/** Under the universe: why a run is unranked, or that it ran on the user's own list. */
function UniverseNote({ run }: { run: BacktestListItem }) {
  const { customLabel } = labelRun(run);
  if (run.biased) return <div className="universe-note biased">Survivorship-biased</div>;
  if (customLabel) return <div className="universe-note">{customLabel}</div>;
  return null;
}

export function HistoryPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => readFilters(params), [params]);
  const filtered = Object.values(filters).some(Boolean);
  const [search, setSearch] = useState(filters.q ?? "");
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [deleting, setDeleting] = useState(false);
  const [failures, setFailures] = useState<string[]>([]);
  const [compareFull, setCompareFull] = useState(false);

  const catalog = useQuery({ queryKey: ["catalog"], queryFn: () => api<Catalog>("/catalog") });
  const names = catalogNames(catalog.data);
  const list = useInfiniteQuery({
    queryKey: ["backtests", "list", filters],
    queryFn: ({ pageParam }) => api<BacktestPage>(listPath(filters, pageParam)),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((n, p) => n + p.items.length, 0);
      return loaded < last.total ? loaded : undefined;
    },
  });
  const runs = list.data?.pages.flatMap((p) => p.items) ?? [];
  const total = list.data?.pages.at(-1)?.total ?? 0;
  // Ticks outlast a filter change, so a run to compare can be searched for, but Delete only
  // takes the ticked runs on screen: a run a filter hides is never deleted unseen.
  const ticked = runs.filter((r) => selected.has(r.id)).map((r) => r.id);
  const hidden = selected.size - ticked.length;
  /** Every ticked run, shown or not, in the order ticked: what Compare compares. */
  const selectedIds = [...selected];

  const setFilter = (key: keyof HistoryFilters, value: string | undefined) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );

  // The search box writes to the URL once typing pauses, so each keystroke isn't a request.
  useEffect(() => {
    const typed = search.trim();
    if (typed === (filters.q ?? "")) return;
    const t = setTimeout(() => setFilter("q", typed || undefined), 250);
    return () => clearTimeout(t);
  }, [search, filters.q]);

  // Arriving from Compare's + Add from History or a result's Add to compare: `?compare=` ticks
  // those runs, then goes.
  useEffect(() => {
    const carried = parseCompareIds(params.get("compare"));
    if (!carried.length) return;
    setSelected((prev) => new Set([...prev, ...carried]));
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("compare");
        return next;
      },
      { replace: true },
    );
  }, [params]);

  /** The ⋯ menu's Compare: with ticked runs, compares this one with them; else ticks it. With
   *  four ticked there is no room, and the selection bar says so rather than leave it out. */
  const compareWith = (id: string) => {
    const added = addRun(selectedIds, id);
    if (!added.added && added.reason === "full") {
      setCompareFull(true);
      return;
    }
    if (added.ids.length >= MIN_COMPARED) navigate(compareLink(added.ids));
    else setSelected(new Set(added.ids));
  };
  // The note goes once the ticks change.
  useEffect(() => setCompareFull(false), [selected]);

  const clearFilters = () => {
    setSearch("");
    setParams(new URLSearchParams(), { replace: true });
  };

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  /** Deletes each run with the single-run endpoint and names any that failed. */
  async function remove(ids: string[]) {
    const count = ids.length === 1 ? "this backtest" : `these ${ids.length} backtests`;
    if (!confirm(`Delete ${count}? This can't be undone.`)) return;
    setDeleting(true);
    setFailures([]);
    const results = await Promise.allSettled(ids.map((id) => send<void>(`/backtests/${id}`, "DELETE")));
    const byId = new Map(runs.map((r) => [r.id, r]));
    const failed: string[] = [];
    const messages: string[] = [];
    results.forEach((result, i) => {
      if (result.status === "fulfilled") return;
      // Not found: already deleted (in another tab, say), which is what was asked for.
      if (result.reason instanceof ApiError && result.reason.status === 404) return;
      const run = byId.get(ids[i]);
      const reason = result.reason instanceof Error ? result.reason.message : "failed";
      failed.push(ids[i]);
      messages.push(`${run ? runName(run, names) : ids[i]}: ${reason}`);
    });
    setFailures(messages);
    // What failed stays ticked, ready for another try, and so does every tick not deleted.
    setSelected((prev) => new Set([...[...prev].filter((id) => !ids.includes(id)), ...failed]));
    setDeleting(false);
    await queryClient.invalidateQueries({ queryKey: ["backtests"] });
  }

  const verdictChips = (
    <div role="group" aria-label="Verdict" className="chips">
      {VERDICTS.map((v) => (
        <button key={v.label} type="button" className="chip filter-chip"
          aria-pressed={filters.verdict === v.value}
          onClick={() => setFilter("verdict", v.value)}>
          {v.label}
        </button>
      ))}
    </div>
  );

  return (
    <section className="history">
      <div className="history-toolbar">
        <label className="search">
          <SearchIcon size={16} />
          <span className="sr-only">Search history by name</span>
          <input type="search" placeholder="Search by name" value={search}
            onChange={(e) => setSearch(e.target.value)} />
        </label>
        <div className="filter-row">
        {verdictChips}
        <label className="filter-select">
          <span className="sr-only">Strategy</span>
          <select value={filters.strategy ?? ""}
            onChange={(e) => setFilter("strategy", e.target.value || undefined)}>
            <option value="">Strategy: all</option>
            {catalog.data?.strategies.map((s) => (
              <option key={s.key} value={s.key}>{s.label}</option>
            ))}
          </select>
        </label>
        <label className="filter-select">
          <span className="sr-only">Universe</span>
          <select value={filters.universe ?? ""}
            onChange={(e) => setFilter("universe", e.target.value || undefined)}>
            <option value="">Universe: all</option>
            {catalog.data?.universes.map((u) => (
              <option key={u.key} value={u.key}>{u.label}</option>
            ))}
            <option value="custom">Custom symbol lists</option>
          </select>
        </label>
        </div>
        <span className="history-note desktop-only">
          Sorted by date · biased runs labelled, never ranked
        </span>
      </div>

      {selected.size > 0 && (
        <div role="region" aria-label="Selection" className="selection-bar">
          <span className="strong">
            <span className="mono">{selected.size}</span> selected
            {hidden > 0 && <span className="sec"> · {hidden} not shown by these filters</span>}
          </span>
          {selectedIds.length >= MIN_COMPARED && selectedIds.length <= MAX_COMPARED && (
            <Link to={compareLink(selectedIds)} className="button-link">Compare</Link>
          )}
          <span className="small sec" role="status">
            {selectedIds.length < MIN_COMPARED
              ? `Tick ${MIN_COMPARED - selectedIds.length} to ${MAX_COMPARED - selectedIds.length} more to compare`
              : selectedIds.length > MAX_COMPARED
                ? `Compare takes up to ${MAX_COMPARED} runs`
                : compareFull
                  ? `Compare takes up to ${MAX_COMPARED} runs: untick one to add another`
                  : null}
          </span>
          <button type="button" className="ghost danger-text" disabled={deleting || !ticked.length}
            onClick={() => remove(ticked)}>
            {deleting ? "Deleting…" : hidden > 0 ? `Delete ${ticked.length} shown` : "Delete"}
          </button>
          <button type="button" className="link clear" onClick={() => setSelected(new Set())}>
            Clear
          </button>
        </div>
      )}

      <div role="status" aria-live="polite">
        {failures.length > 0 && (
          <div className="warning">
            Couldn't delete {failures.length === 1 ? "one backtest" : `${failures.length} backtests`}:
            <ul>{failures.map((f) => <li key={f}>{f}</li>)}</ul>
          </div>
        )}
      </div>

      {list.isLoading ? (
        <p className="muted">Loading…</p>
      ) : list.error ? (
        <p className="error">{list.error.message}</p>
      ) : !runs.length ? (
        <div className="card empty">
          {filtered ? (
            <>
              <h3>No backtests match these filters.</h3>
              <button type="button" className="ghost" onClick={clearFilters}>Clear filters</button>
            </>
          ) : (
            <>
              <h3>No backtests yet.</h3>
              <p className="muted">Run one from the Lab and it is saved here.</p>
              <Link to="/lab" className="button-link">New backtest</Link>
            </>
          )}
        </div>
      ) : (
        <>
          <div className="card history-table desktop-only">
            <table className="table">
              <thead>
                <tr>
                  <th><span className="sr-only">Select</span></th>
                  <th>Backtest</th><th>Universe</th><th>Period</th><th>Risk</th>
                  <th className="num">Final</th><th className="num">CAGR · vs bench</th>
                  <th className="num">Sharpe · edge</th><th className="num">Max DD</th>
                  <th>Verdict</th><th>Run</th><th><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {runs.map((b) => (
                  <HistoryRow key={b.id} run={b} names={names} selected={selected.has(b.id)}
                    onToggle={() => toggle(b.id)} busy={deleting} onDelete={() => remove([b.id])}
                    onCompare={() => compareWith(b.id)} />
                ))}
              </tbody>
            </table>
          </div>
          <div className="history-cards phone-only">
            {runs.map((b) => (
              <HistoryCard key={b.id} run={b} names={names} busy={deleting}
                selected={selected.has(b.id)} onToggle={() => toggle(b.id)}
                onDelete={() => remove([b.id])} onCompare={() => compareWith(b.id)} />
            ))}
          </div>
        </>
      )}

      {!list.isLoading && !list.error && (
        <div className="history-foot">
          <span>Showing <span className="mono">{runs.length}</span> of <span className="mono">{total}</span></span>
          {list.hasNextPage && (
            <button type="button" className="ghost small" disabled={list.isFetchingNextPage}
              onClick={() => list.fetchNextPage()}>
              {list.isFetchingNextPage ? "Loading…" : "Load more"}
            </button>
          )}
          <span className="desktop-only">Old 1–5 risk scale runs are labelled and re-run exactly as before.</span>
        </div>
      )}
    </section>
  );
}

interface RowProps {
  run: BacktestListItem;
  names: Names;
  busy: boolean;
  selected: boolean;
  onToggle: () => void;
  onDelete: () => void;
  onCompare: () => void;
}

function runName(run: BacktestListItem, names: Names) {
  return run.name || names.strategy(run.strategy);
}

function HistoryRow({ run, names, selected, onToggle, busy, onDelete, onCompare }: RowProps) {
  const s = run.summary;
  const edge = sharpeEdge(run.verdict);
  const name = runName(run, names);
  return (
    <tr className={selected ? "selected" : undefined}>
      <td>
        <input type="checkbox" checked={selected} onChange={onToggle} aria-label={`Select ${name}`} />
      </td>
      <td className="wrap">
        <div className="run-name">
          <Link to={`/backtests/${run.id}`}>{name}</Link>
          <span className="small muted">{names.strategy(run.strategy)}</span>
        </div>
      </td>
      <td className="wrap">
        <span className="mono small">{names.universe(run)}</span>
        <UniverseNote run={run} />
      </td>
      <td className="mono small muted">{run.start_date.slice(0, 7)} → {run.end_date.slice(0, 7)}</td>
      <td className="small">{names.risk(run)}</td>
      <td className="num">{money(s.end_value)}</td>
      <td className="num">
        {pct(s.cagr)}{" "}
        <span className={edgeTone(run.verdict.cagr_difference)}>{signedPct(run.verdict.cagr_difference)}</span>
      </td>
      <td className="num">
        {num(run.verdict.sharpe)}{" "}
        <span className={edgeTone(edge, run.biased)}>{signedNum(edge)}</span>
      </td>
      <td className="num muted">{pct(s.max_drawdown)}</td>
      <td><Badge run={run} /></td>
      <td className="mono small muted" title={dateTime(run.created_at)}>{ago(run.created_at)}</td>
      <td>
        <RunMenu id={run.id} name={name} busy={busy} onDelete={onDelete} onCompare={onCompare} />
      </td>
    </tr>
  );
}

/** A phone's run card. Cards have no checkbox: the ⋯ menu's Compare ticks a run, and a ticked
 *  card says so and can be unticked. */
function HistoryCard({ run, names, busy, selected, onToggle, onDelete, onCompare }: RowProps) {
  const edge = sharpeEdge(run.verdict);
  const name = runName(run, names);
  const { customLabel } = labelRun(run);
  const meta = [names.strategy(run.strategy), customLabel ?? names.universe(run),
    `risk ${run.legacy_risk_level ?? run.risk_level}`];
  return (
    <article className={`history-card card${selected ? " selected" : ""}`}>
      {selected && (
        <div className="spread small">
          <span className="strong edge-up">✓ Ticked</span>
          <button type="button" className="link small" onClick={onToggle}>Untick {name}</button>
        </div>
      )}
      <div className="spread">
        <div className="run-name">
          <Link to={`/backtests/${run.id}`}>{name}</Link>
          <span className="small muted">{meta.join(" · ")}</span>
        </div>
        <span className="mono small muted" title={dateTime(run.created_at)}>{ago(run.created_at)}</span>
      </div>
      <div className="spread">
        <Badge run={run} />
        <span className="mono small">
          <span className="muted">Sharpe</span> {num(run.verdict.sharpe)}{" "}
          <span className={edgeTone(edge, run.biased)}>{signedNum(edge)}</span>
        </span>
        <RunMenu id={run.id} name={name} busy={busy} onDelete={onDelete} onCompare={onCompare} />
      </div>
    </article>
  );
}
