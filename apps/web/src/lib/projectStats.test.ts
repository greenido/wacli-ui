import { describe, it, expect } from 'vitest';
import {
  compareVersionsDesc,
  fillDays,
  formatCount,
  formatDay,
  niceTicks,
  periodChange,
  rollingAverage,
  starsGained,
  timeAgo,
  versionRows,
} from './projectStats.ts';

describe('fillDays', () => {
  it('fills the days GitHub left out with zero', () => {
    const rows = [
      { day: '2026-12-01', count: 3 },
      { day: '2026-12-04', count: 5 },
    ];
    expect(fillDays(rows, (r) => r.count)).toEqual([
      { day: '2026-12-01', value: 3 },
      { day: '2026-12-02', value: 0 },
      { day: '2026-12-03', value: 0 },
      { day: '2026-12-04', value: 5 },
    ]);
  });

  it('crosses a month end and handles nothing at all', () => {
    expect(fillDays([{ day: '2026-11-30' }, { day: '2026-12-01' }], () => 1)).toHaveLength(2);
    expect(fillDays([], () => 1)).toEqual([]);
  });
});

describe('rollingAverage', () => {
  it('waits for a full window, then averages it', () => {
    expect(rollingAverage([1, 2, 3, 4, 5], 3)).toEqual([null, null, 2, 3, 4]);
  });
});

describe('periodChange', () => {
  it('compares the last period with the one before', () => {
    expect(periodChange([1, 1, 2, 2], 2)).toEqual({ current: 4, previous: 2, changePct: 100 });
  });

  it('has no change without a whole earlier period, or when it was zero', () => {
    expect(periodChange([1, 2, 3], 2)).toEqual({ current: 5, previous: null, changePct: null });
    expect(periodChange([0, 0, 2, 2], 2).changePct).toBeNull();
  });
});

describe('versionRows', () => {
  it('lists the newest versions first and folds the rest into Older', () => {
    const rows = versionRows({ '0.2.9': 7, '0.2.15': 160, '0.2.10': 16, '0.1.0': 8, '0.2.14': 209 }, 3);

    expect(rows).toEqual([
      { label: 'v0.2.15', downloads: 160, latest: true, other: false },
      { label: 'v0.2.14', downloads: 209, latest: false, other: false },
      { label: 'v0.2.10', downloads: 16, latest: false, other: false },
      { label: 'Older (2)', downloads: 15, latest: false, other: true },
    ]);
  });

  it('skips versions nobody downloaded', () => {
    expect(versionRows({ '1.0.0': 0, '0.9.0': 2 }).map((r) => r.label)).toEqual(['v0.9.0']);
  });

  it('sorts numerically, not as text', () => {
    expect(['0.2.9', '0.2.10', '1.0.0-beta.1', '1.0.0'].sort(compareVersionsDesc)).toEqual([
      '1.0.0',
      '1.0.0-beta.1',
      '0.2.10',
      '0.2.9',
    ]);
  });
});

describe('starsGained', () => {
  const snaps = [
    { day: '2026-12-01', stars: 2 },
    { day: '2026-12-04', stars: 3 },
    { day: '2026-12-11', stars: 6 },
  ];

  it('counts from the newest snapshot at least that many days back', () => {
    expect(starsGained(snaps, 7)).toBe(3);
    expect(starsGained(snaps, 10)).toBe(4);
  });

  it('is unknown without enough history', () => {
    expect(starsGained(snaps, 30)).toBeNull();
    expect(starsGained(snaps.slice(0, 1), 7)).toBeNull();
  });
});

describe('niceTicks', () => {
  it('lands on round numbers that cover the maximum', () => {
    expect(niceTicks(398)).toEqual([0, 100, 200, 300, 400]);
    expect(niceTicks(9)).toEqual([0, 5, 10]);
    expect(niceTicks(2.4).every(Number.isInteger)).toBe(true);
    expect(niceTicks(0)).toEqual([0, 1]);
    expect(niceTicks(3).at(-1)).toBeGreaterThanOrEqual(3);
  });
});

describe('formatting', () => {
  it('writes counts in full below ten thousand and compact above', () => {
    expect(formatCount(6148)).toBe('6,148');
    expect(formatCount(12_900)).toBe('12.9K');
  });

  it('writes days in UTC', () => {
    expect(formatDay('2026-12-10')).toBe('Dec 10');
    expect(formatDay('2026-12-10', true)).toBe('Dec 10, 2026');
  });

  it('says how long ago', () => {
    const now = Date.parse('2026-12-11T12:00:00Z');
    expect(timeAgo('2026-12-11T11:59:50Z', now)).toBe('just now');
    expect(timeAgo('2026-12-11T11:15:00Z', now)).toBe('45 min ago');
    expect(timeAgo('2026-12-11T06:00:00Z', now)).toBe('6 h ago');
    expect(timeAgo('2026-12-08T12:00:00Z', now)).toBe('3 days ago');
  });
});
