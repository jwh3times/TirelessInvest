// A page's section tabs (Research, Admin): a real tablist whose selected tab lives in the URL.
import { useRef, type KeyboardEvent } from "react";
import { useSearchParams } from "react-router-dom";

export interface PageTab<K extends string> {
  key: K;
  label: string;
}

/** The selected tab, read from `?tab=`; the first tab is the default and leaves the URL bare. In
 * the URL so a reload or a shared link opens it; switching doesn't stack history. */
export function useTabParam<K extends string>(tabs: readonly PageTab<K>[]): [K, (tab: K) => void] {
  const [params, setParams] = useSearchParams();
  const asked = params.get("tab");
  const first = tabs[0].key;
  const tab = tabs.find((t) => t.key === asked)?.key ?? first;
  const setTab = (next: K) => setParams(next === first ? {} : { tab: next }, { replace: true });
  return [tab, setTab];
}

/** The tablist. `id` prefixes each tab's id (`<id>-tab-<key>`) and names the panel the tabs
 * control (`<id>-panel`), which the page renders with `role="tabpanel"`. */
export function PageTabs<K extends string>({ id, label, tabs, tab, onPick }: {
  id: string;
  label: string;
  tabs: readonly PageTab<K>[];
  tab: K;
  onPick: (tab: K) => void;
}) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  // The arrow keys move between tabs, as a tablist's do.
  const onKeyDown = (e: KeyboardEvent, index: number) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (index + step + tabs.length) % tabs.length;
    onPick(tabs[next].key);
    buttons.current[next]?.focus();
  };
  return (
    <div role="tablist" aria-label={label} className="page-tabs">
      {tabs.map((t, i) => (
        <button key={t.key} ref={(el) => { buttons.current[i] = el; }} type="button" role="tab"
          id={`${id}-tab-${t.key}`} aria-controls={`${id}-panel`}
          aria-selected={tab === t.key} tabIndex={tab === t.key ? 0 : -1}
          onClick={() => onPick(t.key)} onKeyDown={(e) => onKeyDown(e, i)}>
          {t.label}
        </button>
      ))}
    </div>
  );
}
