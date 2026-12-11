import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildStats, mergeByDay, serializeStats, SCHEMA_VERSION } from './merge.mjs';

const NOW = new Date('2026-12-11T06:17:00Z');

const fetchedAll = {
  packageName: 'wacli-mission-control',
  repoName: 'example/repo',
  npmDaily: [
    { day: '2026-12-09', downloads: 12 },
    { day: '2026-12-10', downloads: 30 },
  ],
  npmVersions: { '0.2.15': 160, '0.2.14': 209 },
  repo: { stargazers_count: 4, forks_count: 1, subscribers_count: 2, open_issues_count: 3 },
  views: { views: [{ timestamp: '2026-12-10T00:00:00Z', count: 9, uniques: 3 }] },
  clones: { clones: [{ timestamp: '2026-12-10T00:00:00Z', count: 5, uniques: 2 }] },
  referrers: [{ referrer: 'github.com', count: 5, uniques: 4 }],
};

test('mergeByDay lets the newer row win and keeps days only the archive holds', () => {
  const merged = mergeByDay(
    [
      { day: '2026-11-01', count: 1 },
      { day: '2026-11-02', count: 2 },
    ],
    [
      { day: '2026-11-03', count: 7 },
      { day: '2026-11-02', count: 5 },
    ]
  );
  assert.deepEqual(merged, [
    { day: '2026-11-01', count: 1 },
    { day: '2026-11-02', count: 5 },
    { day: '2026-11-03', count: 7 },
  ]);
});

test('a first run builds every section from what was fetched', () => {
  const stats = buildStats(null, fetchedAll, NOW);

  assert.equal(stats.schema, SCHEMA_VERSION);
  assert.equal(stats.updatedAt, NOW.toISOString());
  assert.equal(stats.npm.daily.length, 2);
  assert.deepEqual(stats.npm.versions, { asOf: '2026-12-11', downloads: { '0.2.15': 160, '0.2.14': 209 } });
  assert.deepEqual(stats.github.snapshots, [
    { day: '2026-12-11', stars: 4, forks: 1, watchers: 2, openIssues: 3 },
  ]);
  assert.deepEqual(stats.github.views, [{ day: '2026-12-10', count: 9, uniques: 3 }]);
  assert.deepEqual(stats.github.clones, [{ day: '2026-12-10', count: 5, uniques: 2 }]);
  assert.deepEqual(stats.github.referrers.items, [{ referrer: 'github.com', count: 5, uniques: 4 }]);
});

test('traffic older than GitHub remembers stays in the archive', () => {
  const prev = buildStats(
    null,
    { ...fetchedAll, views: { views: [{ timestamp: '2026-11-01T00:00:00Z', count: 40, uniques: 8 }] } },
    new Date('2026-11-02T06:00:00Z')
  );
  const next = buildStats(prev, fetchedAll, NOW);

  assert.deepEqual(next.github.views, [
    { day: '2026-11-01', count: 40, uniques: 8 },
    { day: '2026-12-10', count: 9, uniques: 3 },
  ]);
  assert.equal(next.github.snapshots.length, 2);
});

test('a source that failed leaves its part of the archive untouched', () => {
  const prev = buildStats(null, fetchedAll, new Date('2026-12-10T06:00:00Z'));
  const next = buildStats(
    prev,
    { ...fetchedAll, npmDaily: null, npmVersions: null, repo: null, views: null, clones: null, referrers: null },
    NOW
  );

  assert.deepEqual(next.npm, prev.npm);
  assert.deepEqual(next.github, prev.github);
  assert.equal(next.updatedAt, NOW.toISOString());
});

test('an archive from another schema is not merged into', () => {
  const next = buildStats({ schema: 999, github: { views: [{ day: '2020-01-01', count: 1 }] } }, fetchedAll, NOW);

  assert.deepEqual(next.github.views, [{ day: '2026-12-10', count: 9, uniques: 3 }]);
});

test('serializeStats puts each flat row on one line and still round-trips', () => {
  const stats = buildStats(null, fetchedAll, NOW);
  const text = serializeStats(stats);

  assert.deepEqual(JSON.parse(text), stats);
  assert.match(text, /\{ "day": "2026-12-09", "downloads": 12 \}/);
  assert.ok(text.endsWith('}\n'));
});
