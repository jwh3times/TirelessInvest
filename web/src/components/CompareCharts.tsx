// Compare's charts (#147): every run's growth of $10,000 and drawdown over the shared dates,
// overlaid, with the benchmark dashed amber; and Overview's Top runs (#148), the same growth chart
// for the top runs, with the first run's line shaded beneath as the board draws it (a decoration
// at 10% opacity that carries nothing the line doesn't). Up to four runs share one plot, so each
// run has a dash pattern as well as a colour, and every chart has a table view. Checked for #147:
// every line colour has 3.4:1 or more on the panel in both themes, and the pairs closest under
// simulated deuteranopia (accent and violet in dark, ΔE 10.5; the fourth run's orange-red and the
// benchmark's amber in light, ΔE 10.4) always differ in dash pattern, so no line relies on hue
// alone.
import { useMemo, useState } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { money, pct } from "../lib/format";
import { type YearRow, yearDrawdownRows, yearEndRows } from "../lib/compareView";
import type { TopRunsGrowth } from "../lib/overviewView";
import type { Comparison } from "../lib/types";
import { axisTick, compactMoney, MARGIN, Segmented, year, yearTicks } from "./Charts";

export interface LineStyle {
  color: string;
  /** SVG dash pattern; undefined is a solid line. */
  dash?: string;
}

/** Each run's line, by its place in the comparison. The benchmark keeps the result page's. */
export const RUN_STYLES: LineStyle[] = [
  { color: "var(--acc)" },
  { color: "var(--vio)", dash: "10 3 2 3" },
  { color: "var(--ok)", dash: "2 3" },
  { color: "var(--neg)", dash: "10 3 2 3 2 3" },
];
export const BENCHMARK_STYLE: LineStyle = { color: "var(--bm)", dash: "5 3" };

export function LineKey({ style, width = 20 }: { style: LineStyle; width?: number }) {
  return (
    <svg width={width} height="8" aria-hidden>
      <line x1="0" y1="4" x2={width} y2="4" stroke={style.color} strokeWidth="2.4"
        strokeDasharray={style.dash} />
    </svg>
  );
}

interface Series {
  key: string;
  name: string;
  style: LineStyle;
  values: number[];
}

/** The runs' lines, each styled by its place, then the benchmark's. */
function lineSeries(
  runs: { name: string; values: number[] }[],
  benchmark: { symbol: string; values: number[] },
): Series[] {
  return [
    ...runs.map((r, i) => ({ key: `r${i}`, name: r.name, style: RUN_STYLES[i], values: r.values })),
    { key: "bench", name: benchmark.symbol, style: BENCHMARK_STYLE, values: benchmark.values },
  ];
}

/** The runs, in the comparison's order, then the benchmark. */
function seriesOf(c: Comparison, names: string[], pick: "growth" | "drawdown"): Series[] {
  const b = c.benchmark!;
  return lineSeries(
    c.runs.map((r, i) => ({ name: names[i], values: r[pick] ?? [] })),
    { symbol: b.symbol, values: b[pick] },
  );
}

function Legend({ series }: { series: Series[] }) {
  return (
    <div className="legend">
      {series.map((s) => (
        <span key={s.key}><LineKey style={s.style} />{s.name}</span>
      ))}
    </div>
  );
}

/** One chart as a table: a row per year, a column per line. */
function YearTable({ caption, first, series, rows, format }: {
  caption: string;
  first: string;
  series: Series[];
  rows: YearRow[];
  format: (v: number) => string;
}) {
  return (
    <div className="scroll-x">
      <table className="table">
        <caption className="table-caption">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{first}</th>
            {series.map((s) => <th key={s.key} scope="col" className="num">{s.name}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label}>
              <td className="mono">{r.label}</td>
              {r.values.map((v, i) => <td key={series[i].key} className="num">{format(v)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function points(dates: string[], series: Series[]) {
  return dates.map((date, i) => {
    const p: Record<string, string | number> = { date };
    for (const s of series) p[s.key] = s.values[i];
    return p;
  });
}

function CompareTooltip({ active, payload, label, series, format }: {
  active?: boolean;
  payload?: { dataKey: string; value: number }[];
  label?: string;
  series: Series[];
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
            <LineKey style={s.style} width={14} />
            <strong>{value == null ? "–" : format(value)}</strong>
            <span className="muted">{s.name}</span>
          </div>
        );
      })}
    </div>
  );
}

function OverlayChart({ dates, series, height, format, axisFormat, domain, fillFirst = false }: {
  dates: string[];
  series: Series[];
  height: number;
  format: (v: number) => string;
  axisFormat: (v: number) => string;
  domain: [number | "auto", number | "auto"];
  /** Shade under the first run's line, as Overview's Top runs board does. */
  fillFirst?: boolean;
}) {
  const data = useMemo(() => points(dates, series), [dates, series]);
  const ticks = useMemo(() => yearTicks(dates), [dates]);
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={data} margin={MARGIN}>
        <CartesianGrid vertical={false} stroke="var(--ln)" />
        <XAxis dataKey="date" ticks={ticks} interval={0} tickFormatter={year} tick={axisTick}
          stroke="var(--bd)" tickLine={false} />
        <YAxis domain={domain} tickFormatter={axisFormat} tick={axisTick} stroke="var(--bd)"
          tickLine={false} axisLine={false} width={60} />
        <Tooltip content={<CompareTooltip series={series} format={format} />}
          cursor={{ stroke: "var(--mut)", strokeWidth: 1 }} isAnimationActive={false} />
        {fillFirst && (
          <Area dataKey="r0" stroke="none" fill={series[0].style.color} fillOpacity={0.1}
            baseValue="dataMin" isAnimationActive={false} legendType="none" tooltipType="none"
            activeDot={false} />
        )}
        {/* The benchmark first, so the runs draw over it. */}
        {[...series].reverse().map((s) => (
          <Line key={s.key} dataKey={s.key} name={s.name} stroke={s.style.color}
            strokeWidth={s.key === "bench" ? 1.8 : 2.2} strokeDasharray={s.style.dash} dot={false}
            activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--pnl)" }} isAnimationActive={false} />
        ))}
      </ComposedChart>
    </ResponsiveContainer>
  );
}

function CompareTables({ dates, growth, drawdown }: {
  dates: string[];
  growth: Series[];
  drawdown: Series[];
}) {
  const values = useMemo(() => yearEndRows(dates, growth.map((s) => s.values)), [dates, growth]);
  const worst = useMemo(() => yearDrawdownRows(dates, drawdown.map((s) => s.values)), [dates, drawdown]);
  return (
    <div className="chart-tables single">
      <YearTable caption={GROWTH_CAPTION} first="Year end" series={growth} rows={values}
        format={(v) => money(v)} />
      <YearTable caption="Each year's worst drawdown" first="Year" series={drawdown} rows={worst}
        format={(v) => pct(v)} />
    </div>
  );
}

const GROWTH_CAPTION = "Growth of $10,000 at each year end";

/** Growth of $10,000 above drawdown, both overlaid, or the two as tables. */
export function ComparePanel({ comparison, names, phone }: {
  comparison: Comparison;
  names: string[];
  phone: boolean;
}) {
  const [view, setView] = useState<"chart" | "table">("chart");
  const growth = useMemo(() => seriesOf(comparison, names, "growth"), [comparison, names]);
  const drawdown = useMemo(() => seriesOf(comparison, names, "drawdown"), [comparison, names]);
  const { dates } = comparison;
  return (
    <section className="card compare-growth" aria-label="Growth and drawdown">
      <div className="card-head">
        <span className="tile-label">
          Growth of $10,000 · shared dates only · {comparison.benchmark!.symbol} dashed
        </span>
        <Segmented label="View" value={view} onChange={setView}
          options={[{ value: "chart", label: "Chart" }, { value: "table", label: "Table" }]} />
      </div>
      {view === "table" ? (
        <CompareTables dates={dates} growth={growth} drawdown={drawdown} />
      ) : (
        <>
          <Legend series={growth} />
          <OverlayChart dates={dates} series={growth} height={phone ? 220 : 320}
            format={(v) => money(v)} axisFormat={compactMoney} domain={["auto", "auto"]} />
          <div className="chart-section"><span className="tile-label">Drawdown</span></div>
          <OverlayChart dates={dates} series={drawdown} height={phone ? 140 : 160}
            format={(v) => pct(v)} axisFormat={(v) => pct(v, 0)} domain={["auto", 0]} />
        </>
      )}
    </section>
  );
}

/** Overview's Top runs (#148): the top runs' growth of $10,000 against the benchmark. With two,
 *  they come in Compare's order, so each is styled as Compare styles it. */
const topRunsSeries = (growth: TopRunsGrowth): Series[] =>
  lineSeries(
    growth.runs.map((r) => ({ name: r.name, values: r.growth })),
    { symbol: growth.benchmark.symbol, values: growth.benchmark.growth },
  );

export function TopRunsLegend({ growth }: { growth: TopRunsGrowth }) {
  return <Legend series={topRunsSeries(growth)} />;
}

export function TopRunsChart({ growth, height }: { growth: TopRunsGrowth; height: number }) {
  const series = useMemo(() => topRunsSeries(growth), [growth]);
  return (
    <OverlayChart dates={growth.dates} series={series} height={height} format={(v) => money(v)}
      axisFormat={compactMoney} domain={["auto", "auto"]} fillFirst />
  );
}

/** Top runs as a table: each line's value at each year end. */
export function TopRunsTable({ growth }: { growth: TopRunsGrowth }) {
  const series = useMemo(() => topRunsSeries(growth), [growth]);
  const rows = useMemo(
    () => yearEndRows(growth.dates, series.map((s) => s.values)),
    [growth, series],
  );
  return (
    <YearTable caption={GROWTH_CAPTION} first="Year end" series={series} rows={rows}
      format={(v) => money(v)} />
  );
}
