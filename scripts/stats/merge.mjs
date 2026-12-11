/**
 * Pure helpers for the daily stats collector (collect-stats.mjs). Kept apart
 * from the fetching so the archive rules can be tested without a network.
 *
 * The archive matters because GitHub forgets: traffic (views, clones,
 * referrers) only reaches back 14 days. npm keeps download history, so its
 * series is simply re-read in full each run.
 */

export const SCHEMA_VERSION = 1;

/** `2026-12-10T00:00:00Z` or `2026-12-10` as `2026-12-10`. */
export function toDay(timestamp) {
  return String(timestamp).slice(0, 10);
}

/**
 * Merges two day-keyed series. A row in `next` replaces the same day in
 * `prev`: GitHub's newest day is partial when first read, and the next run
 * sees it whole. Days only `prev` holds are kept, which is the archive.
 */
export function mergeByDay(prev = [], next = []) {
  const byDay = new Map();
  for (const row of prev) byDay.set(row.day, row);
  for (const row of next) byDay.set(row.day, row);
  return [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day));
}

/** GitHub's `{ views: [{ timestamp, count, uniques }] }` as day rows. */
export function trafficRows(entries = []) {
  return entries.map((e) => ({ day: toDay(e.timestamp), count: e.count, uniques: e.uniques }));
}

/**
 * The next stats.json from the previous one and what this run fetched.
 * A source that failed (null) leaves its part of the archive as it was, so
 * one bad night never erases history.
 */
export function buildStats(prev, fetched, now = new Date()) {
  const today = toDay(now.toISOString());
  const old = prev && prev.schema === SCHEMA_VERSION ? prev : {};
  const oldNpm = old.npm ?? {};
  const oldGh = old.github ?? {};

  const npm = {
    daily: fetched.npmDaily
      ? fetched.npmDaily.map((d) => ({ day: d.day, downloads: d.downloads }))
      : (oldNpm.daily ?? []),
    versions: fetched.npmVersions
      ? { asOf: today, downloads: fetched.npmVersions }
      : (oldNpm.versions ?? null),
  };

  const repo = fetched.repo;
  const github = {
    snapshots: repo
      ? mergeByDay(oldGh.snapshots, [
          {
            day: today,
            stars: repo.stargazers_count,
            forks: repo.forks_count,
            watchers: repo.subscribers_count,
            openIssues: repo.open_issues_count,
          },
        ])
      : (oldGh.snapshots ?? []),
    views: fetched.views ? mergeByDay(oldGh.views, trafficRows(fetched.views.views)) : (oldGh.views ?? []),
    clones: fetched.clones ? mergeByDay(oldGh.clones, trafficRows(fetched.clones.clones)) : (oldGh.clones ?? []),
    referrers: fetched.referrers
      ? {
          asOf: today,
          items: fetched.referrers.map((r) => ({ referrer: r.referrer, count: r.count, uniques: r.uniques })),
        }
      : (oldGh.referrers ?? null),
  };

  return {
    schema: SCHEMA_VERSION,
    updatedAt: now.toISOString(),
    package: fetched.packageName,
    repo: fetched.repoName,
    npm,
    github,
  };
}

/**
 * stats.json as text: indented, but each flat row (a day, a referrer) on one
 * line, so a year of history stays a readable, diffable file.
 */
export function serializeStats(stats) {
  return `${JSON.stringify(stats, null, 2).replace(/\{\n\s+([^{}[\]]*?)\n\s+\}/g, (_, body) =>
    `{ ${body.split(/,\n\s+/).join(', ')} }`
  )}\n`;
}
