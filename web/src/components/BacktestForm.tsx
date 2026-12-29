// New backtest (#143), after the Lab boards. On a desktop: numbered panels for the strategy, the
// universe, the period and money, and the risk dial, then Advanced, beside an aside that sums up
// the run and holds the Run button. On a phone: the same choices as one accordion, with a Run bar
// at the bottom. Both edit one set of values, whose starting point lib/labPrefill.ts builds.
import { useQuery } from "@tanstack/react-query";
import {
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { ago, money, riskLevelLabel, signedNum } from "../lib/format";
import {
  ALL_DATA_START,
  baseType,
  benchmarkSymbol,
  editForm,
  holdoutChoices,
  inspectMix,
  type LabForm,
  matchingMix,
  type MixRow,
  coreNote,
  isTrendMix,
  paramProps,
  pickSavedMix,
  riskDial,
  toRequest,
  validMixSymbol,
} from "../lib/labPrefill";
import { IS_MAC } from "../lib/platform";
import { customSymbolList, preRunCheck } from "../lib/preRunCheck";
import { labelRun, neverRanked, OLD_SCORING_HINT, runTitle, sharpeEdge, withLeverage } from "../lib/runLabel";
import type {
  BacktestPage,
  BacktestRequest,
  Catalog,
  Rebalance,
  RiskSettings,
  StrategyInfo,
  UniverseInfo,
} from "../lib/types";
import { LeverageBadge } from "./RunBadges";
import { SavedMixes, useSavedMixes } from "./SavedMixes";
import { useIsPhone } from "./useIsPhone";

const REBALANCE: Rebalance[] = ["never", "daily", "weekly", "monthly", "quarterly"];
const DEPOSITS = [1_000, 10_000, 100_000];
const RUN_SHORTCUT = IS_MAC ? "⌘↵" : "Ctrl ↵";

interface Props {
  catalog: Catalog;
  initial: LabForm;
  /** Today, as `YYYY-MM-DD`, for the period chips. */
  today: string;
  canUseCustomUniverse: boolean;
  busy: boolean;
  /** The last run's error, shown by the Run button. */
  error: string | null;
  onSubmit: (req: BacktestRequest) => void;
}

/** `today` less `n` years, as `YYYY-MM-DD`. */
function yearsBefore(today: string, n: number): string {
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() - n);
  return d.toISOString().slice(0, 10);
}

const pctOf = (v: number) => `${Math.round(v * 100)}%`;
const holdoutLabel = (years: number | null) =>
  years == null ? "None" : `${years} year${years === 1 ? "" : "s"}`;

/** A universe's symbols, shortened on its card past nine. */
function shortSymbols(u: UniverseInfo): string {
  if (u.symbols.length <= 9) return u.symbols.join(" ");
  return `${u.symbols.slice(0, 6).join(" ")} … +${u.symbols.length - 6}`;
}

/** The custom symbols' first trading days, looked up once typing pauses; empty until then, for a
 *  list the API refuses, and for a user who can't use custom symbols. */
function useFirstDates(symbols: string[], allowed: boolean): Record<string, string | null> {
  const typed = symbols.join(",");
  const [settled, setSettled] = useState(typed);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(typed), 400);
    return () => clearTimeout(timer);
  }, [typed]);
  const lookup = useQuery({
    queryKey: ["first-dates", settled],
    queryFn: () =>
      api<{ first_dates: Record<string, string | null> }>(
        `/catalog/first-dates?${new URLSearchParams({ symbols: settled })}`,
      ),
    enabled: allowed && settled !== "" && settled.split(",").length <= 50,
    staleTime: 5 * 60_000,
    retry: false,
  });
  return lookup.data?.first_dates ?? {};
}

export function BacktestForm(props: Props) {
  const { catalog, initial, today, canUseCustomUniverse, busy, error, onSubmit } = props;
  const [form, setForm] = useState(initial);
  const [formError, setFormError] = useState<string | null>(null);
  const [checkingMix, setCheckingMix] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const formId = useId();
  const isPhone = useIsPhone();
  const set = (patch: Partial<LabForm>) => {
    setFormError(null);
    setForm((f) => editForm(f, patch, catalog));
  };

  const strategy = catalog.strategies.find((s) => s.key === form.strategy)!;
  const universe = catalog.universes.find((u) => u.key === form.preset);
  const mixing = form.universeMode === "mix";
  const mix = mixing ? inspectMix(form.mixRows, catalog, canUseCustomUniverse) : null;
  const { level, settings: riskSettings, preview } = riskDial(form, catalog, mix);
  const dial = dialHeading(form, level?.label ?? "");
  const riskName = dial.number === "–" ? dial.label : `${dial.number} · ${dial.label}`;
  const benchmark = benchmarkSymbol(form);
  const library = useSavedMixes(mixing);
  const saved = library.list.data ?? [];
  const matched = mix && matchingMix(form, mix.holdings, saved);
  const target = matched ?? saved.find((m) => m.id === form.mixId);
  const saving = library.write.isPending || checkingMix;
  const universeName = mixing ? matched?.name ?? "your mix" :
    form.universeMode === "custom" ? "your own symbols" : (universe?.label ?? form.preset);
  const customList = form.universeMode === "custom" ? customSymbolList(form) :
    mix?.holdings.map((h) => h.symbol).filter(validMixSymbol) ?? [];
  const lookup = useFirstDates(customList, canUseCustomUniverse);
  const checks = preRunCheck(form, catalog, today, lookup);
  const warnings = checks.filter((c) => !c.ok);
  const fee = Number(form.feeBps) || 0;
  const slip = Number(form.slipBps) || 0;
  // Each board's one line: the desktop's splits fee and slippage, the phone's totals them.
  const advancedSummary = isPhone
    ? `${form.rebalance} · ${fee + slip} bps · ${benchmark}`
    : `${form.rebalance} · ${fee} + ${slip} bps · ${benchmark}`;
  // The pinned settings' level on today's dial, for leaving the pin without moving the slider.
  const riskSlider = (
    <input id={`${formId}-risk`} type="range" min={1} max={catalog.risk_levels.length}
      value={form.riskLevel} onChange={(e) => pickRisk(Number(e.target.value))}
      aria-valuetext={form.pinnedRisk ? riskName : `${form.riskLevel} · ${level?.label ?? ""}`} />
  );
  const pinnedNote = form.pinnedRisk && (
    <p className="small sec">
      These are the run's own risk settings, kept so it runs at the same risk. Move the dial, or{" "}
      <button type="button" className="link small" onClick={() => pickRisk(form.riskLevel)}>
        use level {form.riskLevel} · {level?.label}
      </button>{" "}
      on today's dial instead.
    </p>
  );

  const mixPreview = preview && (
    <div className="mix-preview small" role="status" aria-label="Mix after risk limits">
      <div className="spread">
        <strong>After the cap and cash floor</strong>
        <strong className="mono">Cash {preview.cash}</strong>
      </div>
      <ul className="mono">
        {preview.holdings.map(({ symbol, before, after }) => (
          <li key={symbol}>{symbol} {before} → {after}</li>
        ))}
      </ul>
      {preview.note && <p className="sec">{preview.note}</p>}
    </div>
  );

  const pickStrategy = (s: StrategyInfo) => {
    if (!s.available || s.key === form.strategy) return;
    set({ strategy: s.key });
  };
  const pickRisk = (riskLevel: number) => set({ riskLevel, pinnedRisk: null });

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (saving || busy) return;
    setFormError(null);
    try {
      // A different tab may have changed or deleted this selection.
      let current = saved;
      if (mixing && form.mixName) {
        setCheckingMix(true);
        const latest = await library.list.refetch();
        if (!latest.isSuccess) throw new Error("Couldn't verify the saved mix. Retry or choose Unsaved mix.");
        current = latest.data;
      }
      onSubmit(toRequest(form, catalog, canUseCustomUniverse, current));
    } catch (err) {
      setFormError((err as Error).message);
    } finally {
      setCheckingMix(false);
    }
  }

  // ⌘↵ (Ctrl ↵ off a Mac) runs the backtest from anywhere in the form.
  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !busy && strategy.available) {
      e.preventDefault();
      formRef.current?.requestSubmit();
    }
  }

  const fields = paramProps(strategy, mixing);
  const params = fields.length > 0 && (
    <StrategyParams fields={fields} values={form.params}
      onChange={(params) => set({ params })} />
  );
  const customSymbols = (
    <label>
      Symbols (comma or space separated, up to 50)
      <input className="mono" value={form.customSymbols}
        onChange={(e) => set({ customSymbols: e.target.value })} />
      <span className="hint">
        Picking stocks you know did well is survivorship bias. Expect flattering results.
      </span>
    </label>
  );
  const mixHint = strategy.key === "fixed_weights" && !mixing ? (
    <p className="small sec">Fixed allocation gives each symbol an equal share. Choose Mix to set percentages.</p>
  ) : !strategy.supports_mix && (
    <p className="small sec">Choose Fixed allocation or Trend following to use a mix.</p>
  );
  const mixEditor = mix && (
    <>
      <SavedMixes library={library} leveragedSymbols={catalog.leveraged_funds} checking={checkingMix} editor={{
        target: target?.unavailable_reason ? undefined : target,
        edited: !matched,
        holdings: mix.holdings,
        valid: !mix.error,
        pick: (choice, action) => {
          setFormError(null);
          setForm((f) => choice ? pickSavedMix(f, choice, action) : { ...f, mixId: undefined, mixName: undefined });
        },
      }} />
      <fieldset disabled={saving}>
        <MixEditor rows={form.mixRows} onChange={(mixRows) => set({ mixRows })} mix={mix} />
        {isTrendMix(form) && (
          <fieldset className="mix-editor">
            <legend>Core · always held</legend>
            <p className="small sec">Unchecked symbols stay in cash unless above their moving average.</p>
            {[...new Set(customList)].map((symbol) => (
              <label key={symbol} className="check">
                <input type="checkbox" checked={form.core.includes(symbol)}
                  onChange={(e) => set({ core: e.target.checked
                    ? [...form.core, symbol] : form.core.filter((s) => s !== symbol) })} />
                {symbol}
              </label>
            ))}
            {coreNote(form) && <p className="hint" role="status">{coreNote(form)}</p>}
          </fieldset>
        )}
      </fieldset>
    </>
  );
  const mixNotice = form.mixNotice && <p role="status" className="warning small">{form.mixNotice}</p>;
  const runButton = (
    <button type="submit" form={formId} className="run-button"
      disabled={busy || saving || !strategy.available || !!mix?.error} aria-keyshortcuts="Meta+Enter Control+Enter">
      {busy ? "Running…" : "Run backtest"}
      {/* A phone has no keyboard to press it on, and its board shows none. */}
      {!busy && !isPhone && <span className="mono shortcut" aria-hidden="true">{RUN_SHORTCUT}</span>}
    </button>
  );
  const message = mix?.error ?? formError ?? error;
  const errors = message && <p className="error" role="alert">{message}</p>;

  if (isPhone) {
    const periodChoices = [
      { label: "Last year", start: yearsBefore(today, 1) },
      { label: "Last 3 years", start: yearsBefore(today, 3) },
      { label: "Last 5 years", start: yearsBefore(today, 5) },
      { label: `${ALL_DATA_START} → today`, note: "all data", start: ALL_DATA_START },
    ];
    const period =
      periodChoices.find((p) => p.start === form.startDate && form.endDate === today)?.label ??
      `${form.startDate} → ${form.endDate === today ? "today" : form.endDate}`;
    return (
      <form ref={formRef} id={formId} className="lab-phone" onSubmit={submit} onKeyDown={onKeyDown}>
        <div className="card accordion">
          <Section n={1} title="Strategy" value={strategy.label} openFirst>
            {(close) =>
              catalog.strategies.map((s) => (
                <Option key={s.key} pressed={s.key === form.strategy} disabled={!s.available}
                  note={s.available ? s.default_rebalance : "locked"} warn={!s.available}
                  onClick={() => { pickStrategy(s); close(); }}>
                  {s.label}
                </Option>
              ))
            }
          </Section>
          <Section n={2} title="What to invest in"
            value={mix ? withLeverage(`${matched?.name ?? "Mix"} · ${mix.total}%`, mix.leveraged)
              : form.universeMode === "custom" ? "Custom symbols" : (universe?.label ?? form.preset)}>
            {(close) => (
              <>
                {catalog.universes.map((u) => (
                  <Option key={u.key} pressed={form.universeMode === "preset" && u.key === form.preset}
                    note={u.survivorship_biased ? "biased" : String(u.symbols.length)}
                    warn={u.survivorship_biased}
                    onClick={() => { set({ universeMode: "preset", preset: u.key }); close(); }}>
                    {u.label}
                  </Option>
                ))}
                {canUseCustomUniverse && (
                  <Option pressed={form.universeMode === "custom"} note="your list"
                    onClick={() => set({ universeMode: "custom" })}>
                    Custom symbols
                  </Option>
                )}
                <Option pressed={mixing} disabled={!strategy.supports_mix} note="set percentages"
                  onClick={() => set({ universeMode: "mix" })}>Mix</Option>
                {mixHint}
                {mixEditor}
                {form.universeMode === "custom" && customSymbols}
              </>
            )}
          </Section>
          <Section n={3} title="Period" value={period}>
            {(close) => (
              <>
                {periodChoices.map((p) => (
                  <Option key={p.label} note={p.note}
                    pressed={p.start === form.startDate && form.endDate === today}
                    onClick={() => { set({ startDate: p.start, endDate: today }); close(); }}>
                    {p.label}
                  </Option>
                ))}
                <div className="field-grid">
                  <label>Start<input type="date" value={form.startDate}
                    onChange={(e) => set({ startDate: e.target.value })} /></label>
                  <label>End<input type="date" value={form.endDate}
                    onChange={(e) => set({ endDate: e.target.value })} /></label>
                </div>
                <HoldoutSelect form={form} onChange={(holdoutYears) => set({ holdoutYears })} />
              </>
            )}
          </Section>
          <Section n={4} title="Simulated deposit" value={money(Number(form.cash) || 0)}>
            {(close) => (
              <>
                {DEPOSITS.map((d) => (
                  <Option key={d} pressed={Number(form.cash) === d}
                    onClick={() => { set({ cash: String(d) }); close(); }}>
                    {money(d)}
                  </Option>
                ))}
                <label>Other amount (USD)<input type="number" min={100} step={100}
                  value={form.cash} onChange={(e) => set({ cash: e.target.value })} /></label>
              </>
            )}
          </Section>
        </div>

        {mixNotice}
        <div className="card risk-compact">
          <div className="spread">
            <label htmlFor={`${formId}-risk`} className="tile-label">Risk level</label>
            <span><span className="mono risk-number">{dial.number}</span>{" "}
              <strong>· {dial.label}</strong></span>
          </div>
          {riskSlider}
          {riskSettings && (
            <span className="small sec">
              Max {pctOf(riskSettings.max_position_weight)} per symbol · volatility target{" "}
              {riskSettings.target_volatility ? `${pctOf(riskSettings.target_volatility)}/yr` : "none"}
              {riskSettings.cash_buffer ? ` · ${pctOf(riskSettings.cash_buffer)} in cash` : ""}.
              Not a loss limit.
            </span>
          )}
          {pinnedNote}
          {mixPreview}
        </div>

        <details className="card advanced">
          <summary><span>Advanced</span><span className="mono small muted">{advancedSummary}</span></summary>
          {params}
          <AdvancedFields form={form} strategy={strategy} set={set} />
        </details>

        {/* The phone shows only the check's warnings; the note below says what is fine. */}
        {warnings.length > 0 && (
          <div className="warning small pre-run-warnings" role="note" aria-label="Before you run">
            {warnings.map((w) => <p key={w.text}>{w.text}</p>)}
          </div>
        )}
        <p className="small sec lab-phone-note">
          Compared with buying and holding {benchmark} under the
          same costs.
          {form.holdoutYears ? ` Last ${holdoutLabel(form.holdoutYears).toLowerCase()} held out.` : ""}
        </p>
        <div className="run-bar">
          {errors}
          {runButton}
        </div>
      </form>
    );
  }

  const chips = [
    { label: "1 year ago", start: yearsBefore(today, 1) },
    { label: "3 years", start: yearsBefore(today, 3) },
    { label: "5 years", start: yearsBefore(today, 5) },
    { label: `All data · ${ALL_DATA_START}`, start: ALL_DATA_START },
  ];
  const maxVol = Math.max(...catalog.risk_levels.map((r) => r.settings.target_volatility ?? 0));

  return (
    // ⌘↵ works from the aside too, where the Run button is.
    <div className="lab" onKeyDown={onKeyDown}>
      <form ref={formRef} id={formId} className="lab-form" onSubmit={submit}>
        <fieldset className="card lab-panel">
          <legend><Step n={1} />Strategy</legend>
          <div className="option-cards strategies">
            {catalog.strategies.map((s) => (
              <button key={s.key} type="button" className="option-card" disabled={!s.available}
                aria-pressed={s.key === form.strategy} onClick={() => pickStrategy(s)}>
                <span className="spread"><strong>{s.label}</strong>
                  <span className="mono small muted">{s.default_rebalance}</span></span>
                <span className="small sec">{s.description}</span>
                {!s.available && <span className="small card-warn">Locked · needs flag</span>}
              </button>
            ))}
          </div>
          {params && (
            <div className="lab-params">
              <span className="tile-label">Parameters · {strategy.label}</span>
              {params}
            </div>
          )}
        </fieldset>

        <fieldset className="card lab-panel">
          <legend><Step n={2} />What to invest in</legend>
          <div className="chips universe-mode" role="group" aria-label="Universe type">
            <button type="button" className="chip-toggle" aria-pressed={form.universeMode === "preset"}
              onClick={() => set({ universeMode: "preset" })}>Preset</button>
            {canUseCustomUniverse && (
              <button type="button" className="chip-toggle" aria-pressed={form.universeMode === "custom"}
                onClick={() => set({ universeMode: "custom" })}>Custom symbols</button>
            )}
            <button type="button" className="chip-toggle" aria-pressed={mixing}
              disabled={!strategy.supports_mix} onClick={() => set({ universeMode: "mix" })}>Mix</button>
          </div>
          {mixNotice || mixHint}
          {mixEditor}
          {form.universeMode === "preset" ? (
            <div className="option-cards universes">
              {catalog.universes.map((u) => (
                <button key={u.key} type="button" className="option-card"
                  aria-pressed={u.key === form.preset} onClick={() => set({ preset: u.key })}>
                  <span className="spread"><strong>{u.label}</strong>
                    <span className="mono small muted">{u.symbols.length}</span></span>
                  <span className="mono symbols">{shortSymbols(u)}</span>
                  {u.survivorship_biased && (
                    <span className="small card-warn">Survivorship-biased · never ranked</span>
                  )}
                </button>
              ))}
            </div>
          ) : form.universeMode === "custom" && customSymbols}
        </fieldset>

        <fieldset className="card lab-panel">
          <legend><Step n={3} />Period and money</legend>
          <div className="field-grid">
            <label>Start<input type="date" value={form.startDate}
              onChange={(e) => set({ startDate: e.target.value })} /></label>
            <label>End<input type="date" value={form.endDate}
              onChange={(e) => set({ endDate: e.target.value })} /></label>
            <label>Simulated deposit (USD)<input type="number" min={100} step={100} value={form.cash}
              onChange={(e) => set({ cash: e.target.value })} /></label>
            <HoldoutSelect form={form} onChange={(holdoutYears) => set({ holdoutYears })} />
          </div>
          <div className="chips start-chips" role="group" aria-label="Start">
            <span className="small muted" aria-hidden="true">Start</span>
            {chips.map((c) => (
              <button key={c.label} type="button" className="chip-toggle"
                aria-pressed={c.start === form.startDate && form.endDate === today}
                onClick={() => set({ startDate: c.start, endDate: today })}>
                {c.label}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="card lab-panel">
          <legend><Step n={4} />Risk</legend>
          <div className="spread risk-head">
            <label htmlFor={`${formId}-risk`}>Risk level</label>
            <span><span className="mono risk-number">{dial.number}</span>{" "}
              <strong>· {dial.label}</strong></span>
          </div>
          {riskSlider}
          <div className="dial-bars" aria-hidden="true"
            style={{ gridTemplateColumns: `repeat(${catalog.risk_levels.length}, minmax(0, 1fr))` }}>
            {catalog.risk_levels.map((r) => (
              <span key={r.level} className={
                form.pinnedRisk ? "" : r.level === form.riskLevel ? "current" : r.level < form.riskLevel ? "below" : ""
              } style={{ height: `${Math.round(((r.settings.target_volatility ?? maxVol * 1.2) / (maxVol * 1.2)) * 100)}%` }} />
            ))}
          </div>
          {riskSettings && <RiskTable settings={riskSettings} />}
          {pinnedNote}
          {mixPreview}
          <p className="small sec risk-note">
            <strong>A risk level is not a loss limit.</strong> It caps how much is exposed and
            never adds leverage; a portfolio at any level can still lose money.
          </p>
        </fieldset>

        <details className="card advanced">
          <summary><span>Advanced</span><span className="mono small muted">{advancedSummary}</span></summary>
          <AdvancedFields form={form} strategy={strategy} set={set} />
        </details>
      </form>

      <aside className="lab-aside">
        <div className="card stack">
          <span className="tile-label">You're about to test</span>
          <p className="about">
            <strong>{strategy.label}</strong> on <strong>{universeName}</strong> from{" "}
            <span className="mono">{form.startDate}</span> to <span className="mono">{form.endDate}</span>{" "}
            with <span className="mono">{money(Number(form.cash) || 0)}</span>, at risk{" "}
            <strong>{riskName}</strong>, against{" "}
            <span className="mono">{benchmark}</span> under the same costs.
          </p>
          <ul className="pre-run-check" aria-label="Before you run">
            {checks.map((c) => (
              <li key={c.text} className={c.ok ? "ok" : "warn"}>
                <span className="mark" aria-hidden="true">{c.ok ? "✓" : "!"}</span>
                <span>{!c.ok && <span className="sr-only">Warning: </span>}{c.text}</span>
              </li>
            ))}
          </ul>
          {errors}
          {runButton}
          <span className="small muted center-text">
            Typical runs finish in under a second. The result opens on its own page and is saved
            to History.
          </span>
        </div>
        <LastTime strategy={strategy} />
        <div className="card stack small sec">
          <span className="tile-label">How the simulation works</span>
          <span>
            Decisions use closes up to that day; orders fill at the next open, after fees and
            slippage. Prices are split- and dividend-adjusted.
          </span>
        </div>
      </aside>
    </div>
  );
}

function Step({ n }: { n: number }) {
  return <span className="step mono" aria-hidden="true">{n}</span>;
}

/** The dial's heading: its level and that level's name, or for a pinned run its old-dial level
 *  (or "–") and what the settings are. */
function dialHeading(form: LabForm, levelLabel: string): { number: number | string; label: string } {
  if (!form.pinnedRisk) return { number: form.riskLevel, label: levelLabel };
  const legacy = form.pinnedRisk.legacyLevel;
  return legacy != null
    ? { number: legacy, label: "old 1–5 scale" }
    : { number: "–", label: "the run's own settings" };
}

function RiskTable({ settings }: { settings: RiskSettings }) {
  return (
    <dl className="risk-table">
      <div><dt className="tile-label">Max per symbol</dt>
        <dd className="mono">{pctOf(settings.max_position_weight)}</dd></div>
      <div><dt className="tile-label">Volatility target</dt>
        <dd className="mono">{settings.target_volatility ? `${pctOf(settings.target_volatility)} / yr` : "none"}</dd></div>
      <div><dt className="tile-label">Always in cash</dt>
        <dd className="mono">{settings.cash_buffer ? pctOf(settings.cash_buffer) : "–"}</dd></div>
    </dl>
  );
}

function HoldoutSelect({ form, onChange }: { form: LabForm; onChange: (y: number | null) => void }) {
  return (
    <label>
      Hold out the last
      <select value={form.holdoutYears ?? ""}
        onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
        {holdoutChoices(form).map((y) => (
          <option key={y ?? "none"} value={y ?? ""}>{holdoutLabel(y)}</option>
        ))}
      </select>
    </label>
  );
}

function StrategyParams({ fields, values, onChange }: {
  fields: ReturnType<typeof paramProps>;
  values: LabForm["params"];
  onChange: (params: LabForm["params"]) => void;
}) {
  return (
    <div className="field-grid">
      {fields.map(([key, prop]) => {
        const type = baseType(prop);
        const label = prop.title ?? key;
        if (type === "boolean") {
          const checked = (values[key] as boolean | undefined) ?? Boolean(prop.default);
          return (
            <label key={key} className="check" title={prop.description}>
              <input type="checkbox" checked={checked}
                onChange={(e) => onChange({ ...values, [key]: e.target.checked })} />
              {label}
            </label>
          );
        }
        return (
          <label key={key} title={prop.description}>
            {label}
            <input
              type="number"
              min={prop.minimum}
              max={prop.maximum}
              step={type === "integer" ? 1 : "any"}
              placeholder={String(prop.default ?? "")}
              value={(values[key] as string | undefined) ?? ""}
              onChange={(e) => onChange({ ...values, [key]: e.target.value })}
            />
            {prop.description && <span className="hint">{prop.description}</span>}
          </label>
        );
      })}
    </div>
  );
}

function AdvancedFields({ form, strategy, set }: {
  form: LabForm;
  strategy: StrategyInfo;
  set: (patch: Partial<LabForm>) => void;
}) {
  return (
    <div className="field-grid advanced-fields">
      <label>
        Rebalance
        <select value={form.rebalance} onChange={(e) => set({ rebalance: e.target.value as Rebalance })}>
          {REBALANCE.map((r) => (
            <option key={r} value={r}>
              {r}{r === strategy.default_rebalance ? " (strategy default)" : ""}
            </option>
          ))}
        </select>
      </label>
      <label>Fee (bps)<input type="number" min={0} step="any" value={form.feeBps}
        onChange={(e) => set({ feeBps: e.target.value })} /></label>
      <label>Slippage (bps)<input type="number" min={0} step="any" value={form.slipBps}
        onChange={(e) => set({ slipBps: e.target.value })} /></label>
      <label>Benchmark<input className="mono" value={form.benchmark}
        onChange={(e) => set({ benchmark: e.target.value })} /></label>
      <label className="wide">Name (optional)<input value={form.name} maxLength={120}
        placeholder="e.g. Trend 200d, multi-asset" onChange={(e) => set({ name: e.target.value })} /></label>
    </div>
  );
}

/** The user's newest run with this strategy, so they remember what they tried. */
function LastTime({ strategy }: { strategy: StrategyInfo }) {
  const last = useQuery({
    queryKey: ["backtests", "last", strategy.key],
    queryFn: () =>
      api<BacktestPage>(`/backtests?strategy=${encodeURIComponent(strategy.key)}&limit=1`),
    select: (page) => page.items[0] ?? null,
  });
  if (last.isLoading || last.error) return null;
  const run = last.data;
  let figure: ReactNode = null;
  if (run) {
    const edge = sharpeEdge(run.verdict);
    // A run that is never ranked shows why instead of a flattering number.
    figure = neverRanked(run) || edge == null
      ? <span className="small muted">{labelRun(run).badges.map((b) => b.text).join(" · ")}</span>
      : <span className="run-badges">
          <span className={`mono strong ${edge > 0 ? "edge-up" : "edge-down"}`}>{signedNum(edge)} Sharpe edge</span>
          <LeverageBadge leveraged={run.leveraged} />
        </span>;
  }
  return (
    <div className="card stack">
      <span className="tile-label">Last time with this strategy</span>
      {run ? (
        <Link to={`/backtests/${run.id}`} className="last-run">
          <span className="run-name">
            <strong>{runTitle(run.name, run.mix_label, strategy.label)}</strong>
            <span className="small sec">
              {ago(run.created_at)} · risk {riskLevelLabel(run.risk_level, run.legacy_risk_level)}
            </span>
          </span>
          {figure}
        </Link>
      ) : (
        <span className="small sec">You haven't run {strategy.label} yet.</span>
      )}
      {run?.old_scoring && <span className="small sec">{OLD_SCORING_HINT}</span>}
    </div>
  );
}

function MixEditor({ rows, onChange, mix }: {
  rows: MixRow[];
  onChange: (rows: MixRow[]) => void;
  mix: ReturnType<typeof inspectMix>;
}) {
  const group = useRef<HTMLDivElement>(null);
  const focusRow = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (focusRow.current == null) return;
    group.current?.querySelectorAll("input")[focusRow.current * 2]?.focus();
    focusRow.current = null;
  }, [rows.length]);
  const edit = (index: number, patch: Partial<MixRow>) =>
    onChange(rows.map((row, i) => i === index ? { ...row, ...patch } : row));
  return (
    <div className="mix-editor" ref={group}>
      <p className="small sec">Set a percentage for each symbol. Any money left in cash earns the T-bill rate.</p>
      {rows.map((row, i) => (
        <div className="mix-row" key={i} role="group" aria-label={`Holding ${i + 1}`}>
          <label>Symbol <span className="sr-only">{i + 1}</span>
            <input className="mono" autoComplete="off" spellCheck={false} value={row.symbol}
              placeholder="e.g. SPY" onChange={(e) => edit(i, { symbol: e.target.value })} />
          </label>
          <label>Share (%) <span className="sr-only">{i + 1}</span>
            <input className="mono" type="number" inputMode="decimal" step="any" value={row.percent}
              onChange={(e) => edit(i, { percent: e.target.value })} />
          </label>
          <button type="button" className="chip-toggle" aria-label={`Remove holding ${i + 1}`}
            disabled={rows.length === 1} onClick={() => {
              focusRow.current = Math.min(i, rows.length - 2);
              onChange(rows.filter((_, j) => j !== i));
            }}>Remove</button>
        </div>
      ))}
      <div className="spread mix-summary">
        <button type="button" className="chip-toggle" disabled={rows.length >= 50}
          onClick={() => {
            focusRow.current = rows.length;
            onChange([...rows, { symbol: "", percent: "" }]);
          }}>+ Add holding</button>
        <output className="mono small" aria-live="polite">
          Total {mix.total}% · Cash {mix.cash}% <LeverageBadge leveraged={mix.leveraged} />
        </output>
      </div>
      {mix.error && <p className="error small">{mix.error}</p>}
      <p className="hint">Picking symbols you know did well can make the result look better than it would have at the time.</p>
    </div>
  );
}

/** One accordion row of the phone form: its number, title and current value, opening onto its
 *  choices. `children` gets a function that closes it, for choices that settle the row. */
function Section({ n, title, value, openFirst, children }: {
  n: number;
  title: string;
  value: string;
  openFirst?: boolean;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(!!openFirst);
  const panelId = useId();
  return (
    <div className="accordion-row">
      <button type="button" className="accordion-head" aria-expanded={open} aria-controls={panelId}
        onClick={() => setOpen(!open)}>
        <span className="step mono" aria-hidden="true">{n}</span>
        <span className="accordion-text">
          <span className="small muted strong">{title}</span>
          <span className="accordion-value">{value}</span>
        </span>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="2" aria-hidden="true" className="chevron"><path d="m6 9 6 6 6-6" /></svg>
      </button>
      {open && <div id={panelId} className="accordion-panel">{children(() => setOpen(false))}</div>}
    </div>
  );
}

function Option({ pressed, disabled, note, warn, onClick, children }: {
  pressed: boolean;
  disabled?: boolean;
  note?: string;
  warn?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" className="option-row" aria-pressed={pressed} disabled={disabled}
      onClick={onClick}>
      <span>{children}</span>
      {note && <span className={`small ${warn ? "card-warn" : "muted"}`}>{note}</span>}
    </button>
  );
}
