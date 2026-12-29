// The ⌘K command palette (#151): jump to a page, open a saved run by name, start a new backtest,
// or compare the runs ticked in History. The header's "Run, open or compare…" box opens it, as do
// ⌘K and Ctrl+K anywhere and, on a phone, the top bar's search button. What it lists, and in what
// order, is lib/palette.ts; this is the dialog around it.
//
// A modal <dialog> keeps focus inside and the page behind it inert; on closing, focus goes back
// to whatever opened it. The input is a combobox over a listbox: the arrow keys move through the
// results, Enter opens one, Escape closes, and a live region says how many there are.
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { catalogNames, type Names } from "../lib/catalogNames";
import { type PaletteEntry, type PaletteRun, searchPalette } from "../lib/palette";
import { IS_MAC } from "../lib/platform";
import { noteLabels } from "../lib/runLabel";
import { useTickedRuns } from "../lib/tickedRuns";
import type { BacktestListItem, BacktestPage, Catalog } from "../lib/types";
import { ChevronIcon, SearchIcon } from "./icons";

const LABEL = "Run, open or compare";
/** The newest runs listed before anything is typed. */
const RECENT_RUNS = 6;
/** The newest runs a search ranks once something is typed: enough that an exact name isn't lost
 *  behind newer runs that only contain it. */
const SEARCHED_RUNS = 50;
/** The longest search the API takes (`q`, max_length 120). */
const MAX_QUERY = 120;
const SHORTCUT = IS_MAC ? "⌘K" : "Ctrl K";
const KIND: Record<PaletteEntry["kind"], string> = { page: "Page", run: "Run", action: "Action" };

/** Opens the palette on ⌘K or Ctrl+K, wherever focus is. */
export function usePaletteShortcut(open: () => void) {
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        open();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);
}

/** The desktop header's box. A button that looks like the design's search field: typing happens
 *  in the palette it opens. */
export function PaletteBox({ onOpen }: { onOpen: () => void }) {
  return (
    <button type="button" className="palette-box" onClick={onOpen} aria-haspopup="dialog"
      aria-keyshortcuts={IS_MAC ? "Meta+K" : "Control+K"}>
      <ChevronIcon size={16} />
      <span className="palette-box-text">{LABEL}…</span>
      <kbd className="mono">{SHORTCUT}</kbd>
    </button>
  );
}

/** The phone top bar's button: phones have no shortcut. */
export function PaletteButton({ onOpen }: { onOpen: () => void }) {
  return (
    <button type="button" className="icon-button" onClick={onOpen} aria-haspopup="dialog"
      aria-label={LABEL}>
      <SearchIcon size={18} />
    </button>
  );
}

/** The run search's results, named the way History names them. */
function toPaletteRuns(items: BacktestListItem[], names: Names): PaletteRun[] {
  return items.map((b) => ({
    id: b.id,
    name: b.name,
    strategyLabel: names.strategy(b.strategy),
    universeLabel: names.universe(b),
    startDate: b.start_date,
    endDate: b.end_date,
    // A custom list's symbols are its universeLabel, so it needs no label here.
    labels: noteLabels({ biased: b.biased, old_scoring: b.old_scoring, leveraged: b.leveraged }),
  }));
}

/** The typed text, once typing pauses for 200 ms, so each keystroke isn't a request. */
function useSettled(text: string) {
  const [settled, setSettled] = useState(text);
  useEffect(() => {
    const t = setTimeout(() => setSettled(text), 200);
    return () => clearTimeout(t);
  }, [text]);
  return settled;
}

export function CommandPalette({ onClose }: { onClose: () => void }) {
  const { me } = useAuth();
  const ticked = useTickedRuns();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const dialog = useRef<HTMLDialogElement>(null);
  const listId = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const typed = useSettled(query.trim().slice(0, MAX_QUERY));

  const catalog = useQuery({ queryKey: ["catalog"], queryFn: () => api<Catalog>("/catalog") });
  const runs = useQuery({
    // Under "backtests", so a run deleted or saved elsewhere refreshes this too.
    queryKey: ["backtests", "palette", typed],
    queryFn: () => {
      const params = new URLSearchParams({ limit: `${typed ? SEARCHED_RUNS : RECENT_RUNS}` });
      if (typed) params.set("q", typed);
      return api<BacktestPage>(`/backtests?${params}`);
    },
    placeholderData: keepPreviousData,
  });

  const results = searchPalette(query, {
    isAdmin: !!me?.is_admin,
    ticked,
    runs: toPaletteRuns(runs.data?.items ?? [], catalogNames(catalog.data)),
  });
  const current = Math.min(active, results.length - 1);
  const optionId = (i: number) => `${listId}-${i}`;

  // What had focus when it opened, read while rendering: by the time an effect runs, the input's
  // autoFocus has already taken focus.
  const [opener] = useState(() => document.activeElement as HTMLElement | null);
  // Open as a modal on mounting, and give focus back to the opener when it closes.
  useEffect(() => {
    dialog.current?.showModal();
    return () => {
      if (opener?.isConnected) opener.focus();
    };
  }, [opener]);

  // A navigation from outside the palette (the browser's Back) closes it too.
  const openedAt = useRef(pathname);
  useEffect(() => {
    if (pathname !== openedAt.current) onClose();
  }, [pathname, onClose]);

  useEffect(() => {
    if (current >= 0) document.getElementById(optionId(current))?.scrollIntoView({ block: "nearest" });
  }, [current]);

  const choose = (entry: PaletteEntry) => {
    onClose();
    navigate(entry.to);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!results.length) return;
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((current + step + results.length) % results.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (results[current]) choose(results[current]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  };

  // Until the search for what is typed has answered, an empty list isn't "nothing matches" yet.
  const pending = typed !== query.trim().slice(0, MAX_QUERY) || runs.isFetching;
  const status = results.length
    ? `${results.length} ${results.length === 1 ? "result" : "results"}.`
    : runs.isError
      ? "Your runs couldn't be searched just now."
      : pending
        ? "Searching your runs…"
        : `Nothing matches “${query.trim()}”.`;

  return (
    // A click on the backdrop lands on the dialog itself, outside its panel: it closes.
    <dialog ref={dialog} className="palette" aria-label={LABEL}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}>
      <div className="palette-panel card">
        <div className="palette-search">
          <SearchIcon size={18} />
          <input role="combobox" aria-label={LABEL} placeholder={`${LABEL}…`} autoFocus
            aria-expanded={results.length > 0} aria-controls={listId} aria-autocomplete="list"
            aria-activedescendant={current >= 0 ? optionId(current) : undefined}
            autoComplete="off" spellCheck={false} value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown} />
          <button type="button" className="palette-close" onClick={onClose}>
            <kbd className="mono" aria-hidden="true">Esc</kbd>
            <span className="sr-only">Close</span>
          </button>
        </div>
        {/* Out of the Tab order, though it scrolls: the input's arrow keys move through it. */}
        <ul role="listbox" id={listId} aria-label="Results" className="palette-results"
          tabIndex={-1}>
          {results.map((entry, i) => (
            // Choosing is by click; the keyboard reaches options through the input above.
            <li key={`${entry.kind}:${entry.to}`} id={optionId(i)} role="option"
              aria-selected={i === current} className="palette-option"
              onMouseDown={(e) => e.preventDefault()} onMouseMove={() => setActive(i)}
              onClick={() => choose(entry)}>
              <span className="palette-option-text">
                <span className="palette-option-label">{entry.label}</span>
                {entry.detail && <span className="palette-option-detail">{entry.detail}</span>}
              </span>
              <span className="palette-kind">{KIND[entry.kind]}</span>
            </li>
          ))}
        </ul>
        {!results.length && (
          <p className={`palette-empty small ${runs.isError ? "error" : "muted"}`}>{status}</p>
        )}
        {/* Pages and actions still match when the run search fails: say what is missing. */}
        {runs.isError && results.length > 0 && (
          <p className="palette-empty error small">Your runs couldn't be searched just now.</p>
        )}
        <p className="sr-only" role="status">{status}</p>
      </div>
    </dialog>
  );
}
