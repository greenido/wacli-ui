import { logger } from './logger.js';

/**
 * The project's public numbers (npm downloads, GitHub stars and traffic) for
 * Help > Project pulse. A GitHub Action collects them daily into stats.json on
 * the repo's `stats` branch (.github/workflows/stats.yml); this module reads
 * that one file.
 *
 * It is fetched only when someone opens the tab, never in the background, and
 * the request carries nothing about this install: it is a plain GET for a
 * public file. The server makes it, not the browser, so the page's CSP still
 * lets it connect to nothing but this server. `WACLI_PROJECT_STATS=0` turns
 * it off.
 */
export const DEFAULT_PROJECT_STATS_URL =
  'https://raw.githubusercontent.com/greenido/wacli-ui/stats/stats.json';

/** Collected once a day, so an hour's cache misses nothing worth having. */
export const PROJECT_STATS_TTL_MS = 60 * 60 * 1000;

const FETCH_TIMEOUT_MS = 5_000;
/** A year of daily rows is ~40 KB; anything near this is not our file. */
const MAX_BODY_BYTES = 1_000_000;
const MAX_ROWS = 5_000;
const MAX_VERSIONS = 300;
const MAX_REFERRERS = 25;

export interface DayDownloads {
  day: string;
  downloads: number;
}

export interface DayTraffic {
  day: string;
  count: number;
  uniques: number;
}

export interface RepoSnapshot {
  day: string;
  stars: number;
  forks: number;
  watchers: number;
  openIssues: number;
}

export interface Referrer {
  referrer: string;
  count: number;
  uniques: number;
}

export interface ProjectStats {
  updatedAt: string;
  packageName: string;
  repo: string;
  npm: {
    daily: DayDownloads[];
    versions: { asOf: string; downloads: Record<string, number> } | null;
  };
  github: {
    snapshots: RepoSnapshot[];
    views: DayTraffic[];
    clones: DayTraffic[];
    referrers: { asOf: string; items: Referrer[] } | null;
  };
}

export type ProjectStatsAnswer =
  | { enabled: false; stats: null; fetchedAt: null }
  | { enabled: true; stats: ProjectStats; fetchedAt: string };

/** Why the stats could not be shown, worded for the operator. */
export class ProjectStatsError extends Error {
  constructor(
    message: string,
    public code: 'STATS_NOT_PUBLISHED' | 'STATS_UNAVAILABLE'
  ) {
    super(message);
    this.name = 'ProjectStatsError';
  }
}

export function projectStatsEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.WACLI_PROJECT_STATS !== '0';
}

/**
 * Where to read stats.json, from `WACLI_PROJECT_STATS_URL` (for a fork that
 * publishes its own) or the default. Only https, or http to this machine for
 * testing a local file; anything else falls back to the default, so a typo
 * cannot point the server at some other host on the network.
 */
export function projectStatsUrl(env: NodeJS.ProcessEnv = process.env): string {
  const raw = env.WACLI_PROJECT_STATS_URL?.trim();
  if (!raw) return DEFAULT_PROJECT_STATS_URL;
  try {
    const url = new URL(raw);
    const loopback = url.hostname === '127.0.0.1' || url.hostname === 'localhost' || url.hostname === '[::1]';
    if (url.protocol === 'https:' || (url.protocol === 'http:' && loopback)) return url.toString();
  } catch {
    // not a URL at all
  }
  logger.warn('api', 'Ignoring WACLI_PROJECT_STATS_URL: only https, or http to this machine', { url: raw });
  return DEFAULT_PROJECT_STATS_URL;
}

// ── Validation ─────────────────────────────────────────────────────────────
// The file comes off the internet and ends up on screen, so nothing passes
// through as-is: every field is rebuilt from checked primitives.

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const VERSION = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]{1,30})?$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function count(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function day(value: unknown): string | null {
  return typeof value === 'string' && DAY.test(value) ? value : null;
}

/** Printable text, trimmed to a sane length; null for anything else. */
function label(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  // eslint-disable-next-line no-control-regex
  const clean = value.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return clean ? clean.slice(0, max) : null;
}

/** The rows of `value` that `parse` accepts, oldest first, at most `max`. */
function rows<T>(value: unknown, parse: (row: Record<string, unknown>) => T | null, max: number): T[] {
  if (!Array.isArray(value)) return [];
  const out: T[] = [];
  for (const row of value.slice(-max)) {
    const parsed = isRecord(row) ? parse(row) : null;
    if (parsed) out.push(parsed);
  }
  return out;
}

function traffic(row: Record<string, unknown>): DayTraffic | null {
  const d = day(row.day);
  const c = count(row.count);
  const u = count(row.uniques);
  return d && c !== null && u !== null ? { day: d, count: c, uniques: u } : null;
}

export function parseProjectStats(body: unknown): ProjectStats {
  if (!isRecord(body) || body.schema !== 1) {
    throw new ProjectStatsError('The published stats are in a format this version does not read.', 'STATS_UNAVAILABLE');
  }
  const npm = isRecord(body.npm) ? body.npm : {};
  const gh = isRecord(body.github) ? body.github : {};

  let versions: ProjectStats['npm']['versions'] = null;
  if (isRecord(npm.versions) && day(npm.versions.asOf) && isRecord(npm.versions.downloads)) {
    const downloads: Record<string, number> = {};
    for (const [version, n] of Object.entries(npm.versions.downloads).slice(0, MAX_VERSIONS)) {
      const c = count(n);
      if (VERSION.test(version) && c !== null) downloads[version] = c;
    }
    versions = { asOf: npm.versions.asOf as string, downloads };
  }

  let referrers: ProjectStats['github']['referrers'] = null;
  if (isRecord(gh.referrers) && day(gh.referrers.asOf)) {
    referrers = {
      asOf: gh.referrers.asOf as string,
      items: rows(
        gh.referrers.items,
        (r) => {
          const name = label(r.referrer, 80);
          const c = count(r.count);
          const u = count(r.uniques);
          return name && c !== null && u !== null ? { referrer: name, count: c, uniques: u } : null;
        },
        MAX_REFERRERS
      ),
    };
  }

  const updatedAt = typeof body.updatedAt === 'string' && !Number.isNaN(Date.parse(body.updatedAt))
    ? new Date(body.updatedAt).toISOString()
    : new Date(0).toISOString();

  return {
    updatedAt,
    packageName: label(body.package, 100) ?? 'wacli-mission-control',
    repo: label(body.repo, 100) ?? 'greenido/wacli-ui',
    npm: {
      daily: rows(
        npm.daily,
        (r) => {
          const d = day(r.day);
          const c = count(r.downloads);
          return d && c !== null ? { day: d, downloads: c } : null;
        },
        MAX_ROWS
      ),
      versions,
    },
    github: {
      snapshots: rows(
        gh.snapshots,
        (r) => {
          const d = day(r.day);
          const [stars, forks, watchers, openIssues] = [r.stars, r.forks, r.watchers, r.openIssues].map(count);
          return d && stars !== null && forks !== null && watchers !== null && openIssues !== null
            ? { day: d, stars, forks, watchers, openIssues }
            : null;
        },
        MAX_ROWS
      ),
      views: rows(gh.views, traffic, MAX_ROWS),
      clones: rows(gh.clones, traffic, MAX_ROWS),
      referrers,
    },
  };
}

// ── Fetching ───────────────────────────────────────────────────────────────

export async function fetchProjectStats(url: string, fetchImpl: typeof fetch = fetch): Promise<ProjectStats> {
  let response: Response;
  try {
    response = await fetchImpl(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'wacli-mission-control' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      redirect: 'error',
    });
  } catch (err) {
    logger.debug('api', 'Could not fetch project stats', { err });
    throw new ProjectStatsError('Could not reach GitHub for the project stats. Are you offline?', 'STATS_UNAVAILABLE');
  }
  if (response.status === 404) {
    throw new ProjectStatsError(
      'No stats have been published yet. They appear after the daily stats workflow first runs.',
      'STATS_NOT_PUBLISHED'
    );
  }
  if (!response.ok) {
    throw new ProjectStatsError(`GitHub answered ${response.status} for the project stats.`, 'STATS_UNAVAILABLE');
  }
  const text = await response.text();
  if (text.length > MAX_BODY_BYTES) {
    throw new ProjectStatsError('The published stats file is far larger than expected.', 'STATS_UNAVAILABLE');
  }
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new ProjectStatsError('The published stats file is not valid JSON.', 'STATS_UNAVAILABLE');
  }
  return parseProjectStats(body);
}

/**
 * Answers the route: off when the operator turned it off, otherwise the
 * cached copy while it is fresh, else one fetch shared by every request that
 * arrives while it runs. A failure is not cached, so Retry really retries.
 */
export class ProjectStatsSource {
  private cached: { stats: ProjectStats; fetchedAt: number } | null = null;
  private inFlight: Promise<ProjectStats> | null = null;

  constructor(
    private readonly options: {
      fetchImpl?: typeof fetch;
      env?: NodeJS.ProcessEnv;
      now?: () => number;
    } = {}
  ) {}

  async get(): Promise<ProjectStatsAnswer> {
    const env = this.options.env ?? process.env;
    if (!projectStatsEnabled(env)) return { enabled: false, stats: null, fetchedAt: null };

    const now = this.options.now ?? Date.now;
    if (this.cached && now() - this.cached.fetchedAt < PROJECT_STATS_TTL_MS) {
      return { enabled: true, stats: this.cached.stats, fetchedAt: new Date(this.cached.fetchedAt).toISOString() };
    }

    if (!this.inFlight) {
      this.inFlight = fetchProjectStats(projectStatsUrl(env), this.options.fetchImpl).finally(() => {
        this.inFlight = null;
      });
    }
    const stats = await this.inFlight;
    const fetchedAt = now();
    this.cached = { stats, fetchedAt };
    return { enabled: true, stats, fetchedAt: new Date(fetchedAt).toISOString() };
  }
}
