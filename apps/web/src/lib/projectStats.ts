/**
 * Arithmetic for Help > Project pulse, kept out of the components so it can
 * be tested on its own. Days are `YYYY-MM-DD` strings in UTC throughout, the
 * way npm and GitHub report them.
 */

const DAY_MS = 86_400_000;

function dayToMs(day: string): number {
  return Date.parse(`${day}T00:00:00Z`);
}

function msToDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * Every day from the first row to the last, with `value` read off the row for
 * that day and 0 for a day with no row. GitHub leaves out quiet days, and a
 * chart that skipped them would squeeze time together.
 */
export function fillDays<T extends { day: string }>(
  rows: T[],
  value: (row: T) => number
): { day: string; value: number }[] {
  if (rows.length === 0) return [];
  const byDay = new Map(rows.map((r) => [r.day, value(r)]));
  const sorted = [...byDay.keys()].sort();
  const out: { day: string; value: number }[] = [];
  for (let ms = dayToMs(sorted[0]); ms <= dayToMs(sorted[sorted.length - 1]); ms += DAY_MS) {
    const day = msToDay(ms);
    out.push({ day, value: byDay.get(day) ?? 0 });
  }
  return out;
}

/** Trailing mean over `window` values; null until a full window exists. */
export function rollingAverage(values: number[], window = 7): (number | null)[] {
  let sum = 0;
  return values.map((v, i) => {
    sum += v;
    if (i >= window) sum -= values[i - window];
    return i >= window - 1 ? sum / window : null;
  });
}

export function sum(values: number[]): number {
  return values.reduce((a, b) => a + b, 0);
}

/**
 * The last `days` days against the `days` before them. `changePct` is null
 * when there is no earlier period to compare with (or it was zero).
 */
export function periodChange(values: number[], days: number): {
  current: number;
  previous: number | null;
  changePct: number | null;
} {
  const current = sum(values.slice(-days));
  if (values.length < days * 2) return { current, previous: null, changePct: null };
  const previous = sum(values.slice(-days * 2, -days));
  return { current, previous, changePct: previous > 0 ? ((current - previous) / previous) * 100 : null };
}

function parseVersion(v: string): number[] {
  return v.split(/[-+]/)[0].split('.').map(Number);
}

/** Newest first; a pre-release sorts after its release. */
export function compareVersionsDesc(a: string, b: string): number {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pb[i] - pa[i];
  }
  return Number(a.includes('-')) - Number(b.includes('-'));
}

export interface VersionRow {
  label: string;
  downloads: number;
  latest: boolean;
  /** The row that folds every older version together. */
  other: boolean;
}

/**
 * The newest `shown` versions with downloads, newest first, and the rest
 * folded into one "Older" row, so the chart reads as adoption of new releases.
 */
export function versionRows(downloads: Record<string, number>, shown = 6): VersionRow[] {
  const versions = Object.keys(downloads).filter((v) => downloads[v] > 0).sort(compareVersionsDesc);
  const rows: VersionRow[] = versions.slice(0, shown).map((v, i) => ({
    label: `v${v}`,
    downloads: downloads[v],
    latest: i === 0,
    other: false,
  }));
  const rest = versions.slice(shown);
  if (rest.length > 0) {
    rows.push({
      label: `Older (${rest.length})`,
      downloads: sum(rest.map((v) => downloads[v])),
      latest: false,
      other: true,
    });
  }
  return rows;
}

/** Stars gained over the last `days` days of snapshots; null with too little history. */
export function starsGained(
  snapshots: { day: string; stars: number }[],
  days: number
): number | null {
  if (snapshots.length < 2) return null;
  const last = snapshots[snapshots.length - 1];
  const since = dayToMs(last.day) - days * DAY_MS;
  const base = [...snapshots].reverse().find((s) => dayToMs(s.day) <= since);
  return base ? last.stars - base.stars : null;
}

/** Round gridline values from 0 to at least `max`, about `count` steps. */
export function niceTicks(max: number, count = 4): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / count;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * magnitude).find((s) => s >= raw) ?? raw;
  const roundStep = step < 1 ? 1 : step;
  const ticks: number[] = [];
  for (let t = 0; t < max + roundStep; t += roundStep) {
    ticks.push(t);
    if (t >= max) break;
  }
  return ticks;
}

const fullFormat = new Intl.NumberFormat('en-US');
const compactFormat = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });

/** 1,284 under ten thousand, 12.9K above. */
export function formatCount(n: number): string {
  return Math.abs(n) < 10_000 ? fullFormat.format(Math.round(n)) : compactFormat.format(n);
}

/** `2026-12-10` as `Dec 10`, or `Dec 10, 2026` with the year. */
export function formatDay(day: string, withYear = false): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: withYear ? 'numeric' : undefined,
    timeZone: 'UTC',
  });
}

/** `just now`, `5 min ago`, `3 h ago`, `2 days ago`. */
export function timeAgo(iso: string, now = Date.now()): string {
  const minutes = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 36) return `${hours} h ago`;
  return `${Math.round(hours / 24)} days ago`;
}
