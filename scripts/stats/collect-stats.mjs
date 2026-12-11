#!/usr/bin/env node
/**
 * Collects public numbers about wacli-mission-control into one JSON file:
 * npm downloads (daily, and per version for the last week), GitHub stars and
 * forks, and, when a token that may read traffic is given, GitHub views,
 * clones and referrers.
 *
 *   node scripts/stats/collect-stats.mjs <path/to/stats.json>
 *
 * Reads the file if it exists and writes the merged result back. Run daily by
 * .github/workflows/stats.yml, which commits the file to the `stats` branch.
 *
 * Environment:
 *   GITHUB_TOKEN       optional; raises the API rate limit for public reads
 *   GH_TRAFFIC_TOKEN   optional; a token with push access to the repo (the
 *                      traffic API refuses anything less). Without it, the
 *                      traffic part of the archive is left as it was.
 */
import fs from 'node:fs';
import { buildStats, serializeStats, toDay } from './merge.mjs';

const PACKAGE = 'wacli-mission-control';
const REPO = 'greenido/wacli-ui';
// npm answers at most 18 months per range request; the package is younger.
const NPM_FIRST_DAY = '2026-08-31';

async function getJson(url, token) {
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'wacli-mission-control-stats' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return res.json();
}

/** Runs one source; a failure is reported and becomes null, never fatal. */
async function attempt(label, fn) {
  try {
    return await fn();
  } catch (err) {
    console.warn(`::warning::${label}: ${err.message}`);
    return null;
  }
}

async function main() {
  const file = process.argv[2];
  if (!file) {
    console.error('usage: collect-stats.mjs <stats.json>');
    process.exit(2);
  }

  const prev = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  const yesterday = toDay(new Date(Date.now() - 86_400_000).toISOString());
  const publicToken = process.env.GITHUB_TOKEN || undefined;
  const trafficToken = process.env.GH_TRAFFIC_TOKEN || undefined;
  const gh = `https://api.github.com/repos/${REPO}`;

  const fetched = {
    packageName: PACKAGE,
    repoName: REPO,
    npmDaily: await attempt('npm daily downloads', async () => {
      const body = await getJson(`https://api.npmjs.org/downloads/range/${NPM_FIRST_DAY}:${yesterday}/${PACKAGE}`);
      return body.downloads;
    }),
    npmVersions: await attempt('npm downloads per version', async () => {
      const body = await getJson(`https://api.npmjs.org/versions/${PACKAGE}/last-week`);
      return body.downloads;
    }),
    repo: await attempt('GitHub repo', () => getJson(gh, publicToken)),
    views: null,
    clones: null,
    referrers: null,
  };

  if (trafficToken) {
    fetched.views = await attempt('GitHub views', () => getJson(`${gh}/traffic/views`, trafficToken));
    fetched.clones = await attempt('GitHub clones', () => getJson(`${gh}/traffic/clones`, trafficToken));
    fetched.referrers = await attempt('GitHub referrers', () =>
      getJson(`${gh}/traffic/popular/referrers`, trafficToken)
    );
  } else {
    console.warn('::notice::GH_TRAFFIC_TOKEN is not set; skipping GitHub traffic (views, clones, referrers).');
  }

  const next = buildStats(prev, fetched);
  fs.writeFileSync(file, serializeStats(next));

  const total = next.npm.daily.reduce((sum, d) => sum + d.downloads, 0);
  console.info(`Wrote ${file}: ${total} npm downloads in all, ${next.github.views.length} days of views archived.`);
}

await main();
