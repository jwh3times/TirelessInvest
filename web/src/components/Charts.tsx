// The result page's charts (#142), after the Result boards. Every chart has a table view, the
// benchmark is dashed so no series relies on colour alone, and exposure (violet) keeps a panel of
// its own: violet and the accent are too close for deuteranopia to share one (#135's check).
import { type ReactNode, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { money, pct, signedPct } from "../lib/format";
import { logAxis, rolling12, yearlyRows } from "../lib/resultView";
import type { Report } from "../lib/types";

interface SeriesDef {
  key: "strategy" | "benchmark";
  name: string;
  color: string;
  /** SVG dash pattern; the benchmark is dashed so it never relies on colour alone. */
  dash?: string;
}

type Point = { date: string; strategy: number | null; benchmark: number | null };

export const compactMoney = (v: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(v);

export const year = (d: string) => d.slice(0, 4);
export const axisTick = { fill: "var(--sec)", fontSize: 11, fontFamily: "var(--mono)" };
export const MARGIN = { top: 8, right: 16, bottom: 0, left: 0 };

/** One tick per year (its first date in `dates`), thinned to at most about ten. */
export function yearTicks(dates: string[]): string[] {
  const firsts = dates.filter((d, i) => i === 0 || year(dates[i - 1]) !== year(d));
  const step = Math.ceil(firsts.length / 10);
  return firsts.filter((_, i) => i % step === 0);
}

function seriesDefs(report: Report): SeriesDef[] {
  return [
    { key: "strategy", name: "Strategy", color: "var(--acc)" },
    { key: "benchmark", name: report.benchmark.symbol, color: "var(--bm)", dash: "5 3" },
  ];
}

function Legend({ series, extra }: { series: SeriesDef[]; extra?: ReactNode }) {
  return (
    <div className="legend">
      {series.map((s) => (
        <span key={s.key}>
          <svg width="20" height="8" aria-hidden>
            <line x1="0" y1="4" x2="20" y2="4" stroke={s.color} strokeWidth="2.4"
              strokeDasharray={s.dash} />
          </svg>
          {s.name}
        </span>
      ))}
      {extra}
    </div>
  );
}

function ChartTooltip({
  active,
  payload,
  label,
  series,
  format,
}: {
  active?: boolean;
  payload?: { dataKey: string; value: number | null }[];
  label?: string;
  series: SeriesDef[];
  format: (v: number) => string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tooltip">
      <div className="muted small">{label}</div>
      {series.map((s) => {
        const value = payload.find((p) => p.dataKey === s.key)?.value;
        return (
          <div key={s.key} className="tooltip-row">
            <svg width="14" height="8" aria-hidden>
              <line x1="0" y1="4" x2="14" y2="4" stroke={s.color} strokeWidth="2"
                strokeDasharray={s.dash} />
            </svg>
            <strong>{value == null ? "–" : format(value)}</strong>
            <span className="muted">{s.name}</span>
          </div>
        );
      })}
    </div>
  );
}

/** The held-out years, shaded from their first day to the end, with a dashed edge. The legend
 *  names them (HoldoutKey): a label in the plot would sit on the lines. */
function holdoutBand(report: Report, dates: string[]) {
  const first = report.holdout?.first_date;
  if (!first || dates.length === 0) return null;
  return [
    <ReferenceArea key="band" x1={first} x2={dates[dates.length - 1]} fill="var(--pnl2)"
      fillOpacity={1} ifOverflow="hidden" />,
    <ReferenceLine key="edge" x={first} stroke="var(--bd)" strokeDasharray="3 3" />,
  ];
}

function useGrowthPoints(report: Report) {
  return useMemo<Point[]>(
    () =>
      report.series.dates.map((date, i) => ({
        date,
        strategy: report.series.equity[i],
        benchmark: report.series.benchmark[i],
      })),
    [report],
  );
}

function GrowthChart({ report, log, height }: { report: Report; log: boolean; height: number }) {
  const series = seriesDefs(report);
  const data = useGrowthPoints(report);
  const ticks = useMemo(() => yearTicks(report.series.dates), [report]);
  // Recharts' own log ticks can stop short of the line's top, leaving it unlabelled.
  const logScale = useMemo(
    () => logAxis([...report.series.equity, ...report.series.benchmark]),
    [report],
  );
  const scale = log && logScale ? logScale : null;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={MARGIN}>
        {holdoutBand(report, report.series.dates)}
        <CartesianGrid vertical={false} stroke="var(--ln)" />
        <XAxis dataKey="date" ticks={ticks} interval={0} tickFormatter={year} tick={axisTick}
          stroke="var(--bd)" tickLine={false} />
        <YAxis scale={scale ? "log" : "linear"} domain={scale?.domain ?? ["auto", "auto"]}
          ticks={scale?.ticks} tickFormatter={compactMoney} tick={axisTick} stroke="var(--bd)"
          tickLine={false} axisLine={false} width={60} />
        <Tooltip content={<ChartTooltip series={series} format={(v) => money(v)} />}
          cursor={{ stroke: "var(--mut)", strokeWidth: 1 }} isAnimationActive={false} />
        {series.map((s) => (
          <Line key={s.key} dataKey={s.key} name={s.name} stroke={s.color}
            strokeWidth={s.dash ? 1.8 : 2.6} strokeDasharray={s.dash} dot={false}
            activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--pnl)" }} isAnimationActive={false}
            connectNulls />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

function DrawdownChart({ report, height }: { report: Report; height: number }) {
  const series = seriesDefs(report);
  const data = useMemo<Point[]>(
    () =>
      report.series.dates.map((date, i) => ({
        date,
        strategy: report.series.drawdown[i],
        benchmark: report.series.benchmark_drawdown[i] ?? null,
      })),
    [report],
  );
  const ticks = useMemo(() => yearTicks(report.series.dates), [report]);
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={MARGIN}>
        <CartesianGrid vertical={false} stroke="var(--ln)" />
        <XAxis dataKey="date" ticks={ticks} interval={0} tickFormatter={year} tick={axisTick}
          stroke="var(--bd)" tickLine={false} hide={height < 120} />
        <YAxis domain={["auto", 0]} tickFormatter={(v) => pct(v, 0)} tick={axisTick}
          stroke="var(--bd)" tickLine={false} axisLine={false} width={60} />
        <Tooltip content={<ChartTooltip series={series} format={(v) => pct(v)} />}
          cursor={{ stroke: "var(--mut)", strokeWidth: 1 }} isAnimationActive={false} />
        <Area dataKey="benchmark" stroke="var(--bm)" strokeWidth={1.2} strokeDasharray="5 3"
          fill="var(--bm)" fillOpacity={0.14} isAnimationActive={false} connectNulls />
        <Area dataKey="strategy" stroke="var(--acc)" strokeWidth={1.6} fill="var(--acc)"
          fillOpacity={0.3} isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

const EXPOSURE: SeriesDef[] = [{ key: "strategy", name: "Invested", color: "var(--vio)" }];

function ExposureChart({ report, height }: { report: Report; height: number }) {
  const data = useMemo(
    () =>
      report.series.dates.map((date, i) => ({ date, strategy: report.series.exposure?.[i] ?? null })),
    [report],
  );
  const ticks = useMemo(() => yearTicks(report.series.dates), [report]);
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={MARGIN}>
        <XAxis dataKey="date" ticks={ticks} interval={0} tickFormatter={year} tick={axisTick}
          stroke="var(--bd)" tickLine={false} hide={height < 120} />
        <YAxis domain={[0, 1]} ticks={[0, 0.5, 1]} tickFormatter={(v) => pct(v, 0)} tick={axisTick}
          stroke="var(--bd)" tickLine={false} axisLine={false} width={60} />
        <Tooltip content={<ChartTooltip series={EXPOSURE} format={(v) => pct(v, 0)} />}
          cursor={{ stroke: "var(--mut)", strokeWidth: 1 }} isAnimationActive={false} />
        <Area dataKey="strategy" stroke="var(--vio)" strokeWidth={1.4} fill="var(--vio)"
          fillOpacity={0.3} isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

/** Year-end values, then each year's worst drawdown and average exposure: the charts as tables. */
function GrowthTables({ report }: { report: Report }) {
  const bench = report.benchmark.symbol;
  const data = useGrowthPoints(report);
  const yearEnds = data.filter((p, i) => i === data.length - 1 || year(data[i + 1].date) !== year(p.date));
  const years = useMemo(() => yearlyRows(report), [report]);
  const hasExposure = years.some((y) => y.exposure != null);
  return (
    <div className="chart-tables">
      <div className="scroll-x">
        <table className="table">
          <caption className="table-caption">Portfolio value at each year end</caption>
          <thead>
            <tr><th>Year end</th><th className="num">Strategy</th><th className="num">{bench}</th></tr>
          </thead>
          <tbody>
            {yearEnds.map((p) => (
              <tr key={p.date}>
                <td className="mono">{p.date}</td>
                <td className="num">{money(p.strategy)}</td>
                <td className="num">{money(p.benchmark)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="scroll-x">
        <table className="table">
          <caption className="table-caption">Each year's worst drawdown and average exposure</caption>
          <thead>
            <tr>
              <th>Year</th>
              <th className="num">Drawdown</th>
              <th className="num">{bench} drawdown</th>
              {hasExposure && <th className="num">Invested</th>}
            </tr>
          </thead>
          <tbody>
            {years.map((y) => (
              <tr key={y.year}>
                <td className="mono">{y.year}</td>
                <td className="num">{pct(y.drawdown)}</td>
                <td className="num">{pct(y.benchmarkDrawdown)}</td>
                {hasExposure && <td className="num">{pct(y.exposure, 0)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const averageExposure = (report: Report) => report.summary.average_exposure;
const hasExposureSeries = (report: Report) => (report.series.exposure?.length ?? 0) > 0;

/** A small two-to-four-way switch, each option a pressed or unpressed button. */
export function Segmented<T extends string>({ label, options, value, onChange }: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="segmented small" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

type GrowthView = "linear" | "log" | "table";
const GROWTH_VIEWS: { value: GrowthView; label: string }[] = [
  { value: "linear", label: "Linear" },
  { value: "log", label: "Log" },
  { value: "table", label: "Table" },
];

function HoldoutKey({ report }: { report: Report }) {
  if (!report.holdout) return null;
  return (
    <span>
      <svg width="14" height="12" aria-hidden>
        <rect width="14" height="12" rx="2" fill="var(--pnl2)" stroke="var(--bd)"
          strokeDasharray="3 2" />
      </svg>
      Holdout from {report.holdout.first_date}
    </span>
  );
}

/** Desktop: growth with Linear / Log / Table above drawdown and exposure, in one panel, as the
 *  board draws it. `headline` is the verdict, which sits at the top of the panel. */
export function GrowthPanel({ report, headline }: { report: Report; headline: ReactNode }) {
  const [view, setView] = useState<GrowthView>("linear");
  const avg = averageExposure(report);
  return (
    <section className="card growth-panel" aria-label="Growth, drawdown and exposure">
      <div className="growth-head">
        <div className="headline">{headline}</div>
        <Segmented label="Scale" options={GROWTH_VIEWS} value={view} onChange={setView} />
      </div>
      {view === "table" ? (
        <GrowthTables report={report} />
      ) : (
        <>
          <Legend series={seriesDefs(report)} extra={<HoldoutKey report={report} />} />
          <GrowthChart report={report} log={view === "log"} height={340} />
          <div className="chart-section"><span className="tile-label">Drawdown</span></div>
          <DrawdownChart report={report} height={110} />
          {hasExposureSeries(report) && (
            <>
              <div className="chart-section">
                <span className="tile-label">
                  Invested exposure{avg != null && ` · avg ${pct(avg, 0)}`}
                </span>
              </div>
              <ExposureChart report={report} height={70} />
            </>
          )}
        </>
      )}
    </section>
  );
}

type PhoneTab = "growth" | "drawdown" | "exposure" | "table";

/** Phone: one chart at a time, under tabs. */
export function PhoneChartPanel({ report }: { report: Report }) {
  const [tab, setTab] = useState<PhoneTab>("growth");
  const tabs: { value: PhoneTab; label: string }[] = [
    { value: "growth", label: "Growth" },
    { value: "drawdown", label: "Drawdown" },
    ...(hasExposureSeries(report) ? [{ value: "exposure" as const, label: "Exposure" }] : []),
    { value: "table", label: "Table" },
  ];
  const avg = averageExposure(report);
  return (
    <section className="card phone-charts" aria-label="Charts">
      <div className="phone-chart-tabs" role="group" aria-label="Chart">
        {tabs.map((t) => (
          <button key={t.value} type="button" aria-pressed={tab === t.value}
            onClick={() => setTab(t.value)}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === "growth" && <GrowthChart report={report} log={false} height={200} />}
      {tab === "drawdown" && <DrawdownChart report={report} height={200} />}
      {tab === "exposure" && <ExposureChart report={report} height={200} />}
      {tab === "table" && <GrowthTables report={report} />}
      {tab === "exposure" ? (
        <div className="legend">
          <span>Invested{avg != null && `, avg ${pct(avg, 0)}`}; {report.benchmark.symbol} is always fully in</span>
        </div>
      ) : (
        tab !== "table" && <Legend series={seriesDefs(report)}
          extra={tab === "growth" && <HoldoutKey report={report} />} />
      )}
    </section>
  );
}

/** Each 12-month window's return less the benchmark's, as bars above or below zero. */
export function RollingPanel({ report }: { report: Report }) {
  const [view, setView] = useState<"chart" | "table">("chart");
  const { windows, ahead } = useMemo(() => rolling12(report), [report]);
  const bench = report.benchmark.symbol;
  const ticks = useMemo(() => yearTicks(windows.map((w) => w.end)), [windows]);
  return (
    <section className="card">
      <div className="card-head">
        <span className="tile-label">Rolling 12-month return vs {bench}</span>
        {windows.length > 0 && (
          <div className="toolbar">
            <span className="small sec">
              Ahead in <span className="mono edge-up">{ahead}</span> of{" "}
              <span className="mono">{windows.length}</span> windows
            </span>
            <Segmented label="View" value={view} onChange={setView}
              options={[{ value: "chart", label: "Chart" }, { value: "table", label: "Table" }]} />
          </div>
        )}
      </div>
      {windows.length === 0 ? (
        <p className="muted small">Needs more than a year of data.</p>
      ) : view === "chart" ? (
        <>
          <div className="legend">
            <span><svg width="10" height="10" aria-hidden><rect width="10" height="10" fill="var(--acc)" /></svg>Ahead, above the line</span>
            <span><svg width="10" height="10" aria-hidden><rect width="10" height="10" fill="var(--neg)" /></svg>Behind, below it</span>
          </div>
          <ResponsiveContainer width="100%" height={140}>
            <BarChart data={windows} margin={MARGIN} barCategoryGap={1}>
              <XAxis dataKey="end" ticks={ticks} interval={0} tickFormatter={year} tick={axisTick}
                stroke="var(--bd)" tickLine={false} />
              <YAxis tickFormatter={(v) => pct(v, 0)} tick={axisTick} stroke="var(--bd)"
                tickLine={false} axisLine={false} width={60} />
              <ReferenceLine y={0} stroke="var(--bd)" />
              <Tooltip isAnimationActive={false} cursor={{ fill: "var(--pnl2)" }}
                content={({ active, payload }) => {
                  const w = active ? payload?.[0]?.payload : null;
                  return w ? (
                    <div className="chart-tooltip">
                      <div className="muted small">Year to {w.end}</div>
                      <div className="tooltip-row"><strong>{signedPct(w.excess)}</strong><span className="muted">against {bench}</span></div>
                      <div className="tooltip-row"><span className="muted">Strategy {signedPct(w.strategy)} · {bench} {signedPct(w.benchmark)}</span></div>
                    </div>
                  ) : null;
                }} />
              <Bar dataKey="excess" isAnimationActive={false}>
                {windows.map((w) => (
                  <Cell key={w.end} fill={w.excess > 0 ? "var(--acc)" : "var(--neg)"} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </>
      ) : (
        <div className="scroll-y">
          <table className="table">
            <thead>
              <tr><th>Year to</th><th className="num">Strategy</th><th className="num">{bench}</th>
                <th className="num">Difference</th></tr>
            </thead>
            <tbody>
              {[...windows].reverse().map((w) => (
                <tr key={w.end}>
                  <td className="mono">{w.end}</td>
                  <td className="num">{signedPct(w.strategy)}</td>
                  <td className="num">{signedPct(w.benchmark)}</td>
                  <td className={`num ${w.excess > 0 ? "edge-up" : "edge-down"}`}>{signedPct(w.excess)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Diverging tint: accent for gains, orange-red for losses, the panel at zero. The mix stops at
 * 50%, where the cell's number in the text colour still has 4.6:1 or more in both themes. */
function tint(r: number): { background: string } {
  const strength = Math.min(Math.abs(r) / 0.08, 1);
  const hue = r >= 0 ? "var(--fill)" : "var(--negFill)";
  return { background: `color-mix(in srgb, ${hue} ${(8 + strength * 42).toFixed(0)}%, var(--pnl))` };
}

function useMonthsByYear(report: Report) {
  return useMemo(() => {
    const map = new Map<string, (number | null)[]>();
    for (const { month, return: r } of report.monthly_returns) {
      const [y, m] = month.split("-");
      if (!map.has(y)) map.set(y, Array(12).fill(null));
      map.get(y)![Number(m) - 1] = r;
    }
    return [...map.entries()].map(([y, months]) => ({
      year: y,
      months,
      total: months.reduce<number>((acc, r) => (r == null ? acc : acc * (1 + r)), 1) - 1,
    }));
  }, [report]);
}

export function MonthlyReturns({ report }: { report: Report }) {
  return (
    <section className="card">
      <div className="card-head">
        <span className="tile-label">Monthly returns · %</span>
        <span className="muted small">Blue = gain, orange = loss; each cell shows its number</span>
      </div>
      <MonthlyTable report={report} />
    </section>
  );
}

/** Every month's return, a row per year, each cell tinted and numbered. */
function MonthlyTable({ report }: { report: Report }) {
  const byYear = useMonthsByYear(report);
  return (
    <div className="scroll-x">
      <table className="table monthly">
        <thead>
          <tr>
            <th>Year</th>
            {MONTHS.map((m) => <th key={m} className="num">{m}</th>)}
            <th className="num">Year</th>
          </tr>
        </thead>
        <tbody>
          {byYear.map((row) => (
            <tr key={row.year}>
              <td className="mono">{row.year}</td>
              {row.months.map((r, i) => (
                <td key={i} className="num" style={r == null ? undefined : tint(r)}
                  title={r == null ? undefined : `${MONTHS[i]} ${row.year}: ${pct(r, 2)}`}>
                  {r == null ? "" : pct(r)}
                </td>
              ))}
              <td className="num strong" style={tint(row.total / 4)}>
                {pct(row.total)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The phone's heat map: no numbers in the cells; tapping one names its month and return. */
function PhoneHeatMap({ report }: { report: Report }) {
  const byYear = useMonthsByYear(report);
  const [picked, setPicked] = useState<string | null>(null);
  return (
    <>
      <div className="phone-heat">
        {byYear.map((row) => (
          <div key={row.year} className="phone-heat-row">
            <span className="mono">'{row.year.slice(2)}</span>
            {row.months.map((r, i) => {
              const name = `${MONTHS[i]} ${row.year}`;
              return r == null ? (
                <span key={i} className="phone-heat-cell empty" />
              ) : (
                <button key={i} type="button" className="phone-heat-cell" style={tint(r)}
                  aria-label={`${name}: ${pct(r, 1)}`}
                  onClick={() => setPicked(`${name}: ${signedPct(r, 1)}`)} />
              );
            })}
          </div>
        ))}
      </div>
      <p className="small sec" aria-live="polite">
        {picked ?? "Blue gain, orange loss. Tap a cell for its value."}
      </p>
    </>
  );
}

/** Phone: the heat map, with every number in the table view. */
export function PhoneMonthlyReturns({ report }: { report: Report }) {
  const [view, setView] = useState<"cells" | "table">("cells");
  return (
    <section className="card">
      <div className="card-head">
        <span className="tile-label">Monthly returns</span>
        <Segmented label="View" value={view} onChange={setView}
          options={[{ value: "cells", label: "Cells" }, { value: "table", label: "Table" }]} />
      </div>
      {view === "table" ? <MonthlyTable report={report} /> : <PhoneHeatMap report={report} />}
    </section>
  );
}
