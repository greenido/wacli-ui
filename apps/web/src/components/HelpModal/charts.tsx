import React, { useEffect, useId, useRef, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Table2, BarChart3 } from 'lucide-react';
import { formatCount, formatDay, niceTicks } from '../../lib/projectStats.ts';

/*
 * Small hand-drawn SVG charts for Help > Project pulse. No chart library: the
 * console ships its own fonts and makes no outside requests, and a column
 * chart is not worth a dependency. Colours are the theme's own variables, so
 * every theme (light, dark, green, solarized, midnight) draws them right.
 *
 * One hue per chart. Where two series share a chart they differ by mark (a
 * column and a line), not by colour, and the legend shows the mark.
 */

// ── Card and stat tile ──────────────────────────────────────────────────────

export const Card: React.FC<{
  title: string;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
}> = ({ title, subtitle, actions, children }) => (
  <section className="rounded border border-mc-border bg-mc-bg/40 p-3 space-y-2.5 min-w-0">
    <header className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h3 className="font-mono text-[11px] tracking-wider uppercase text-mc-accent font-semibold">{title}</h3>
        {subtitle && <p className="text-[11px] text-mc-textMuted leading-snug mt-0.5">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-1 shrink-0">{actions}</div>}
    </header>
    {children}
  </section>
);

export interface Delta {
  text: string;
  direction: 'up' | 'down' | 'flat';
}

export const StatTile: React.FC<{ label: string; value: string; delta?: Delta | null; hint?: string }> = ({
  label,
  value,
  delta,
  hint,
}) => (
  <div className="rounded border border-mc-border bg-mc-bg/40 px-3 py-2.5 min-w-0">
    <div className="text-[11px] text-mc-textMuted truncate">{label}</div>
    <div className="font-sans font-semibold text-[22px] leading-tight text-mc-text tabular-nums mt-0.5">{value}</div>
    {delta ? (
      <div className="flex items-center gap-1 text-[11px] text-mc-textMuted mt-0.5">
        {delta.direction === 'up' && <ArrowUpRight size={12} className="text-mc-live" aria-label="up" />}
        {delta.direction === 'down' && <ArrowDownRight size={12} className="text-mc-danger" aria-label="down" />}
        <span className="truncate">{delta.text}</span>
      </div>
    ) : (
      hint && <div className="text-[11px] text-mc-textMuted/80 mt-0.5 truncate">{hint}</div>
    )}
  </div>
);

// ── Small controls ──────────────────────────────────────────────────────────

/** A row of mutually exclusive choices, such as a time range. */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex rounded border border-mc-border overflow-hidden">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={value === o.id}
          onClick={() => onChange(o.id)}
          className={`px-1.5 py-0.5 font-mono text-[10px] tracking-wider transition-colors ${
            value === o.id ? 'bg-mc-accent/15 text-mc-accent' : 'text-mc-textMuted hover:text-mc-text hover:bg-mc-surfaceHover'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Swaps a chart for the same numbers as a table. */
export const TableToggle: React.FC<{ showTable: boolean; onToggle: () => void; what: string }> = ({
  showTable,
  onToggle,
  what,
}) => (
  <button
    type="button"
    onClick={onToggle}
    aria-pressed={showTable}
    aria-label={showTable ? `Show ${what} as a chart` : `Show ${what} as a table`}
    title={showTable ? 'Chart' : 'Table'}
    className="p-1 rounded text-mc-textMuted hover:text-mc-text hover:bg-mc-surfaceHover"
  >
    {showTable ? <BarChart3 size={13} /> : <Table2 size={13} />}
  </button>
);

/** The legend for a chart that pairs columns with a line. */
export const ColumnLineLegend: React.FC<{ barName: string; lineName: string }> = ({ barName, lineName }) => (
  <div className="flex items-center gap-4 text-[11px] text-mc-textMuted">
    <span className="flex items-center gap-1.5">
      <span aria-hidden className="inline-block w-2 h-2.5 rounded-t-[2px] bg-mc-accent/40" />
      {barName}
    </span>
    <span className="flex items-center gap-1.5">
      <span aria-hidden className="inline-block w-3.5 h-[2px] rounded bg-mc-accent" />
      {lineName}
    </span>
  </div>
);

// ── Daily column + line chart ───────────────────────────────────────────────

export interface DailyPoint {
  day: string;
  bar: number;
  /** The line's value that day, or null where it is undefined (an average's first days). */
  line: number | null;
}

const MARGIN = { top: 8, right: 8, bottom: 20, left: 36 };

/** Width of the element, following resizes; a sane default where it cannot be measured. */
function useWidth<T extends HTMLElement>(fallback: number): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      if (el.clientWidth > 0) setWidth(el.clientWidth);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

/** A column with a 4px rounded top and a square base. */
function columnPath(x: number, y: number, w: number, h: number): string {
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

/** Up to five evenly spread x-axis labels, always including both ends. */
function xLabelIndexes(n: number): number[] {
  if (n <= 1) return [0];
  const count = Math.min(5, n);
  return [...new Set(Array.from({ length: count }, (_, i) => Math.round((i * (n - 1)) / (count - 1))))];
}

export const DailyChart: React.FC<{
  /** What the chart shows, for screen readers. */
  label: string;
  points: DailyPoint[];
  barName: string;
  lineName: string;
  height?: number;
  formatLine?: (n: number) => string;
}> = ({ label, points, barName, lineName, height = 170, formatLine = (n) => n.toFixed(1) }) => {
  const [ref, width] = useWidth<HTMLDivElement>(600);
  const [active, setActive] = useState<number | null>(null);
  const descId = useId();

  const n = points.length;
  const plotW = Math.max(10, width - MARGIN.left - MARGIN.right);
  const plotH = height - MARGIN.top - MARGIN.bottom;
  const maxValue = Math.max(1, ...points.map((p) => Math.max(p.bar, p.line ?? 0)));
  const ticks = niceTicks(maxValue);
  const top = ticks[ticks.length - 1];
  const slot = plotW / Math.max(1, n);
  const xCenter = (i: number) => MARGIN.left + slot * (i + 0.5);
  const y = (v: number) => MARGIN.top + plotH - (v / top) * plotH;

  // Columns while each day has room for one; a soft area once they would blur together.
  const asColumns = slot >= 3;
  const gap = slot >= 6 ? 2 : 1;
  const barW = Math.min(24, Math.max(1, slot - gap));

  const linePath = points
    .map((p, i) => (p.line === null ? null : `${xCenter(i).toFixed(1)},${y(p.line).toFixed(1)}`))
    .reduce<string[]>((segments, pt, i) => {
      if (pt === null) return segments;
      const prevMissing = i === 0 || points[i - 1].line === null;
      segments.push(`${prevMissing ? 'M' : 'L'}${pt}`);
      return segments;
    }, [])
    .join('');

  const areaPath = asColumns
    ? ''
    : `M${xCenter(0)},${y(0)}${points.map((p, i) => `L${xCenter(i).toFixed(1)},${y(p.bar).toFixed(1)}`).join('')}L${xCenter(n - 1)},${y(0)}Z`;

  const indexAt = (clientX: number, el: Element) => {
    const rect = el.getBoundingClientRect();
    const x = clientX - rect.left - MARGIN.left;
    return Math.min(n - 1, Math.max(0, Math.floor(x / slot)));
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const moves: Record<string, (i: number) => number> = {
      ArrowLeft: (i) => i - 1,
      ArrowRight: (i) => i + 1,
      Home: () => 0,
      End: () => n - 1,
      PageUp: (i) => i - 7,
      PageDown: (i) => i + 7,
    };
    const move = moves[e.key];
    if (!move || n === 0) return;
    e.preventDefault();
    setActive((i) => Math.min(n - 1, Math.max(0, move(i ?? n - 1))));
  };

  const activePoint = active !== null ? points[active] : null;
  const summary = activePoint
    ? `${formatDay(activePoint.day, true)}: ${barName} ${formatCount(activePoint.bar)}${
        activePoint.line !== null ? `, ${lineName} ${formatLine(activePoint.line)}` : ''
      }`
    : '';

  // Keep the tooltip inside the chart: flip it to the left of the crosshair past the middle.
  const tipLeft = active !== null ? xCenter(active) : 0;
  const tipOnLeft = tipLeft > width / 2;

  if (n === 0) {
    return <p className="text-[12px] text-mc-textMuted py-6 text-center">No days recorded yet.</p>;
  }

  return (
    <div
      ref={ref}
      className="relative outline-none focus-visible:ring-1 focus-visible:ring-mc-accent rounded"
      role="group"
      tabIndex={0}
      aria-label={label}
      aria-describedby={descId}
      onKeyDown={onKeyDown}
      onFocus={() => setActive((i) => i ?? n - 1)}
      onBlur={() => setActive(null)}
    >
      <span id={descId} className="sr-only">
        Use the left and right arrow keys to read each day.
      </span>
      <svg
        width={width}
        height={height}
        className="block select-none"
        aria-hidden="true"
        onPointerMove={(e) => setActive(indexAt(e.clientX, e.currentTarget))}
        onPointerLeave={() => setActive(null)}
      >
        {/* Gridlines and y-axis labels: hairline and quiet. */}
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={MARGIN.left}
              x2={width - MARGIN.right}
              y1={y(t)}
              y2={y(t)}
              className="stroke-mc-border"
              strokeWidth={1}
              shapeRendering="crispEdges"
            />
            <text
              x={MARGIN.left - 6}
              y={y(t)}
              dy="0.32em"
              textAnchor="end"
              className="fill-mc-textMuted font-mono"
              fontSize={10}
            >
              {formatCount(t)}
            </text>
          </g>
        ))}

        {/* The daily values. */}
        {asColumns ? (
          points.map((p, i) => {
            const h = Math.max(0, y(0) - y(p.bar));
            if (h === 0) return null;
            return (
              <path
                key={p.day}
                d={columnPath(xCenter(i) - barW / 2, y(p.bar), barW, h)}
                className={active === i ? 'fill-mc-accent/70' : 'fill-mc-accent/35'}
              />
            );
          })
        ) : (
          <path d={areaPath} className="fill-mc-accent/20" />
        )}

        {/* The line over them. */}
        <path
          d={linePath}
          fill="none"
          className="stroke-mc-accent"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {/* x-axis labels. */}
        {xLabelIndexes(n).map((i, k, all) => (
          <text
            key={i}
            x={k === 0 ? MARGIN.left : k === all.length - 1 ? width - MARGIN.right : xCenter(i)}
            y={height - 5}
            textAnchor={k === 0 ? 'start' : k === all.length - 1 ? 'end' : 'middle'}
            className="fill-mc-textMuted font-mono"
            fontSize={10}
          >
            {formatDay(points[i].day)}
          </text>
        ))}

        {/* Crosshair and the line's marker for the day under the pointer. */}
        {activePoint && active !== null && (
          <g pointerEvents="none">
            <line
              x1={xCenter(active)}
              x2={xCenter(active)}
              y1={MARGIN.top}
              y2={y(0)}
              className="stroke-mc-textMuted/60"
              strokeWidth={1}
              shapeRendering="crispEdges"
            />
            {activePoint.line !== null && (
              <circle
                cx={xCenter(active)}
                cy={y(activePoint.line)}
                r={4}
                className="fill-mc-accent stroke-mc-surface"
                strokeWidth={2}
              />
            )}
          </g>
        )}
      </svg>

      {activePoint && (
        <div
          className="pointer-events-none absolute top-1 z-10 rounded border border-mc-border bg-mc-surface shadow-lg px-2.5 py-1.5 text-[11px] whitespace-nowrap"
          style={tipOnLeft ? { right: width - tipLeft + 10 } : { left: tipLeft + 10 }}
        >
          <div className="font-mono text-mc-text mb-0.5">{formatDay(activePoint.day, true)}</div>
          <div className="flex items-center gap-1.5 text-mc-textMuted">
            <span aria-hidden className="inline-block w-2 h-2.5 rounded-t-[2px] bg-mc-accent/40" />
            {barName}
            <span className="ml-auto pl-3 font-mono text-mc-text tabular-nums">{formatCount(activePoint.bar)}</span>
          </div>
          {activePoint.line !== null && (
            <div className="flex items-center gap-1.5 text-mc-textMuted">
              <span aria-hidden className="inline-block w-2.5 h-[2px] rounded bg-mc-accent" />
              {lineName}
              <span className="ml-auto pl-3 font-mono text-mc-text tabular-nums">{formatLine(activePoint.line)}</span>
            </div>
          )}
        </div>
      )}

      <span className="sr-only" aria-live="polite">
        {summary}
      </span>
    </div>
  );
};

/** The same daily numbers as a table, newest first. */
export const DailyTable: React.FC<{
  points: DailyPoint[];
  barName: string;
  lineName: string;
  formatLine?: (n: number) => string;
}> = ({ points, barName, lineName, formatLine = (n) => n.toFixed(1) }) => (
  <div className="max-h-[170px] overflow-y-auto rounded border border-mc-border">
    <table className="w-full text-[11px]">
      <thead className="sticky top-0 bg-mc-surface">
        <tr className="text-mc-textMuted text-left">
          <th scope="col" className="font-normal px-2 py-1">Day</th>
          <th scope="col" className="font-normal px-2 py-1 text-right">{barName}</th>
          <th scope="col" className="font-normal px-2 py-1 text-right">{lineName}</th>
        </tr>
      </thead>
      <tbody className="font-mono tabular-nums">
        {[...points].reverse().map((p) => (
          <tr key={p.day} className="border-t border-mc-border/50">
            <td className="px-2 py-0.5 text-mc-textMuted">{formatDay(p.day, true)}</td>
            <td className="px-2 py-0.5 text-right text-mc-text">{formatCount(p.bar)}</td>
            <td className="px-2 py-0.5 text-right text-mc-text">{p.line === null ? '—' : formatLine(p.line)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

// ── Horizontal bars ─────────────────────────────────────────────────────────

export interface BarRow {
  key: string;
  label: string;
  value: number;
  /** A small tag after the label, such as "latest". */
  tag?: string;
  /** The folded "everything else" row, drawn in grey. */
  muted?: boolean;
  /** Extra detail on hover. */
  detail?: string;
}

/**
 * Ranked bars as plain HTML: each row reads as text to a screen reader, and
 * the value sits at the bar's tip in the text colour.
 */
export const BarList: React.FC<{ rows: BarRow[]; empty: string }> = ({ rows, empty }) => {
  if (rows.length === 0) {
    return <p className="text-[12px] text-mc-textMuted py-4 text-center">{empty}</p>;
  }
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-1.5">
      {rows.map((r) => (
        <li
          key={r.key}
          className="group grid grid-cols-[minmax(0,7.5rem)_1fr] items-center gap-2"
          title={r.detail}
        >
          <span className="flex items-center gap-1 min-w-0 text-[11px] font-mono text-mc-text">
            <span className="truncate">{r.label}</span>
            {r.tag && (
              <span className="shrink-0 rounded px-1 text-[9px] tracking-wider uppercase bg-mc-accent/15 text-mc-accent">
                {r.tag}
              </span>
            )}
          </span>
          <span className="flex items-center gap-1.5 min-w-0">
            <span
              aria-hidden
              className={`h-2.5 rounded-r-[4px] shrink-0 transition-opacity group-hover:opacity-100 ${
                r.muted ? 'bg-mc-textMuted/35' : 'bg-mc-accent opacity-80'
              }`}
              style={{ width: `max(2px, calc((100% - 3rem) * ${r.value / max}))` }}
            />
            <span className="text-[11px] font-mono tabular-nums text-mc-text">{formatCount(r.value)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
};
