import { describe, it, expect, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import {
  DEFAULT_PROJECT_STATS_URL,
  PROJECT_STATS_TTL_MS,
  ProjectStatsSource,
  parseProjectStats,
  projectStatsUrl,
} from '../project-stats.js';
import { createProjectStatsRouter } from '../routes/project-stats.js';

const PUBLISHED = {
  schema: 1,
  updatedAt: '2026-12-11T06:17:00.000Z',
  package: 'wacli-mission-control',
  repo: 'example/repo',
  npm: {
    daily: [
      { day: '2026-12-09', downloads: 12 },
      { day: '2026-12-10', downloads: 30 },
    ],
    versions: { asOf: '2026-12-11', downloads: { '0.2.15': 160, '0.2.14': 209 } },
  },
  github: {
    snapshots: [{ day: '2026-12-11', stars: 4, forks: 1, watchers: 2, openIssues: 3 }],
    views: [{ day: '2026-12-10', count: 9, uniques: 3 }],
    clones: [{ day: '2026-12-10', count: 5, uniques: 2 }],
    referrers: { asOf: '2026-12-11', items: [{ referrer: 'github.com', count: 5, uniques: 4 }] },
  },
};

function fetchReturning(body: unknown, status = 200) {
  return vi.fn(async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }));
}

function appWith(source: ProjectStatsSource) {
  const app = express();
  app.use('/api', createProjectStatsRouter(source));
  return app;
}

describe('parseProjectStats', () => {
  it('reads a published file whole', () => {
    const stats = parseProjectStats(PUBLISHED);

    expect(stats.npm.daily).toEqual(PUBLISHED.npm.daily);
    expect(stats.npm.versions).toEqual(PUBLISHED.npm.versions);
    expect(stats.github).toEqual(PUBLISHED.github);
    expect(stats.repo).toBe('example/repo');
  });

  it('drops rows that are not what they claim to be', () => {
    const stats = parseProjectStats({
      ...PUBLISHED,
      npm: {
        daily: [
          { day: '2026-12-09', downloads: 12 },
          { day: 'yesterday', downloads: 1 },
          { day: '2026-12-10', downloads: -4 },
          { day: '2026-12-10', downloads: 1.5 },
          { day: '2026-12-10', downloads: '7' },
          null,
        ],
        versions: { asOf: '2026-12-11', downloads: { '0.2.15': 1, '<script>': 9, '0.2.14': 'many' } },
      },
    });

    expect(stats.npm.daily).toEqual([{ day: '2026-12-09', downloads: 12 }]);
    expect(stats.npm.versions?.downloads).toEqual({ '0.2.15': 1 });
  });

  it('strips control characters from text and caps its length', () => {
    const stats = parseProjectStats({
      ...PUBLISHED,
      github: {
        ...PUBLISHED.github,
        referrers: {
          asOf: '2026-12-11',
          items: [
            { referrer: 'news\u0000.example\n', count: 1, uniques: 1 },
            { referrer: 'x'.repeat(500), count: 1, uniques: 1 },
          ],
        },
      },
    });

    expect(stats.github.referrers?.items.map((r) => r.referrer)).toEqual(['news.example', 'x'.repeat(80)]);
  });

  it('refuses a file from another schema', () => {
    expect(() => parseProjectStats({ ...PUBLISHED, schema: 2 })).toThrow(/format/);
    expect(() => parseProjectStats([])).toThrow(/format/);
  });
});

describe('projectStatsUrl', () => {
  it('uses the repo file unless told otherwise', () => {
    expect(projectStatsUrl({})).toBe(DEFAULT_PROJECT_STATS_URL);
  });

  it('accepts https anywhere and http only to this machine', () => {
    expect(projectStatsUrl({ WACLI_PROJECT_STATS_URL: 'https://example.com/s.json' })).toBe(
      'https://example.com/s.json'
    );
    expect(projectStatsUrl({ WACLI_PROJECT_STATS_URL: 'http://127.0.0.1:8080/s.json' })).toBe(
      'http://127.0.0.1:8080/s.json'
    );
    expect(projectStatsUrl({ WACLI_PROJECT_STATS_URL: 'http://192.168.1.10/s.json' })).toBe(
      DEFAULT_PROJECT_STATS_URL
    );
    expect(projectStatsUrl({ WACLI_PROJECT_STATS_URL: 'file:///etc/passwd' })).toBe(DEFAULT_PROJECT_STATS_URL);
    expect(projectStatsUrl({ WACLI_PROJECT_STATS_URL: 'not a url' })).toBe(DEFAULT_PROJECT_STATS_URL);
  });
});

describe('ProjectStatsSource', () => {
  it('never fetches when WACLI_PROJECT_STATS=0', async () => {
    const fetchImpl = fetchReturning(PUBLISHED);
    const source = new ProjectStatsSource({ fetchImpl, env: { WACLI_PROJECT_STATS: '0' } });

    expect(await source.get()).toEqual({ enabled: false, stats: null, fetchedAt: null });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('fetches the published file and sends nothing about this install', async () => {
    const fetchImpl = fetchReturning(PUBLISHED);
    const source = new ProjectStatsSource({ fetchImpl, env: {} });

    const answer = await source.get();

    expect(answer.enabled).toBe(true);
    expect(answer.stats?.npm.daily).toHaveLength(2);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(DEFAULT_PROJECT_STATS_URL);
    expect(init.method ?? 'GET').toBe('GET');
    expect(init.body).toBeUndefined();
    expect(Object.keys(init.headers as Record<string, string>).sort()).toEqual(['Accept', 'User-Agent']);
  });

  it('serves from cache for an hour, then fetches again', async () => {
    let now = 1_000_000;
    const fetchImpl = fetchReturning(PUBLISHED);
    const source = new ProjectStatsSource({ fetchImpl, env: {}, now: () => now });

    await source.get();
    now += PROJECT_STATS_TTL_MS - 1;
    await source.get();
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    now += 2;
    await source.get();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('shares one fetch between requests that arrive together', async () => {
    const fetchImpl = fetchReturning(PUBLISHED);
    const source = new ProjectStatsSource({ fetchImpl, env: {} });

    await Promise.all([source.get(), source.get(), source.get()]);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('does not cache a failure, so retrying really retries', async () => {
    const fetchImpl = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce(new Response(JSON.stringify(PUBLISHED)));
    const source = new ProjectStatsSource({ fetchImpl, env: {} });

    await expect(source.get()).rejects.toMatchObject({ code: 'STATS_UNAVAILABLE' });
    await expect(source.get()).resolves.toMatchObject({ enabled: true });
  });
});

describe('GET /api/project-stats', () => {
  it('answers with the stats', async () => {
    const res = await request(appWith(new ProjectStatsSource({ fetchImpl: fetchReturning(PUBLISHED), env: {} }))).get(
      '/api/project-stats'
    );

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.stats.github.snapshots[0].stars).toBe(4);
  });

  it('says so when nothing has been published yet', async () => {
    const res = await request(
      appWith(new ProjectStatsSource({ fetchImpl: fetchReturning('404: Not Found', 404), env: {} }))
    ).get('/api/project-stats');

    expect(res.status).toBe(502);
    expect(res.body.code).toBe('STATS_NOT_PUBLISHED');
  });

  it('reports a file that is not JSON as unavailable', async () => {
    const res = await request(
      appWith(new ProjectStatsSource({ fetchImpl: fetchReturning('<html>oops</html>'), env: {} }))
    ).get('/api/project-stats');

    expect(res.status).toBe(502);
    expect(res.body.code).toBe('STATS_UNAVAILABLE');
  });

  it('answers disabled without a fetch when turned off', async () => {
    const fetchImpl = fetchReturning(PUBLISHED);
    const res = await request(
      appWith(new ProjectStatsSource({ fetchImpl, env: { WACLI_PROJECT_STATS: '0' } }))
    ).get('/api/project-stats');

    expect(res.status).toBe(200);
    expect(res.body.data.enabled).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
