import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HelpModal } from './HelpModal.tsx';
import { useAppStore } from '../../store/appStore.ts';
import type { ProjectStats, ProjectStatsAnswer } from '../../types.ts';

const api = vi.hoisted(() => ({ getProjectStats: vi.fn() }));

vi.mock('../../api/client.ts', () => ({ api, ApiClientError: class extends Error {} }));

/** 60 days of downloads: 1 a day for the first 30, then 3 a day. */
function days(count: number, from: string, value: (i: number) => number) {
  const start = Date.parse(`${from}T00:00:00Z`);
  return Array.from({ length: count }, (_, i) => ({
    day: new Date(start + i * 86_400_000).toISOString().slice(0, 10),
    downloads: value(i),
  }));
}

const STATS: ProjectStats = {
  updatedAt: '2026-12-11T06:17:00.000Z',
  packageName: 'wacli-mission-control',
  repo: 'example/repo',
  npm: {
    daily: days(60, '2026-10-12', (i) => (i < 30 ? 1 : 3)),
    versions: { asOf: '2026-12-11', downloads: { '0.2.15': 160, '0.2.14': 209, '0.1.0': 8 } },
  },
  github: {
    snapshots: [{ day: '2026-12-11', stars: 42, forks: 3, watchers: 2, openIssues: 1 }],
    views: [{ day: '2026-12-10', count: 9, uniques: 3 }],
    clones: [],
    referrers: { asOf: '2026-12-11', items: [{ referrer: 'news.example', count: 5, uniques: 4 }] },
  },
};

async function openPulse() {
  const user = userEvent.setup();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <HelpModal />
    </QueryClientProvider>
  );
  await user.click(screen.getByRole('tab', { name: /PROJECT PULSE/ }));
  return user;
}

describe('Help > Project pulse', () => {
  beforeEach(() => {
    useAppStore.setState({ activeModal: 'help' });
    api.getProjectStats.mockReset();
  });

  it('does not ask for the stats until the tab is opened', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <HelpModal />
      </QueryClientProvider>
    );

    expect(api.getProjectStats).not.toHaveBeenCalled();
  });

  it('shows the headline numbers, the versions and the referrers', async () => {
    api.getProjectStats.mockResolvedValue({
      enabled: true,
      stats: STATS,
      fetchedAt: new Date().toISOString(),
    } satisfies ProjectStatsAnswer);
    await openPulse();

    const dialog = screen.getByRole('dialog');
    expect(await within(dialog).findByText('Downloads, all time')).toBeInTheDocument();
    // 30 × 1 + 30 × 3 in all; the last 30 days tripled the 30 before.
    expect(within(dialog).getByText('120')).toBeInTheDocument();
    expect(within(dialog).getByText('90')).toBeInTheDocument();
    expect(within(dialog).getByText('+200% vs prior 30d')).toBeInTheDocument();
    expect(within(dialog).getByText('42')).toBeInTheDocument();

    expect(within(dialog).getByText('v0.2.15')).toBeInTheDocument();
    expect(within(dialog).getByText('latest')).toBeInTheDocument();
    expect(within(dialog).getByText('news.example')).toBeInTheDocument();
    expect(within(dialog).getByRole('group', { name: 'npm downloads per day' })).toBeInTheDocument();
  });

  it('shows the same days as a table on request', async () => {
    api.getProjectStats.mockResolvedValue({ enabled: true, stats: STATS, fetchedAt: new Date().toISOString() });
    const user = await openPulse();

    await user.click(await screen.findByRole('button', { name: 'Show downloads as a table' }));

    const table = screen.getByRole('table');
    expect(within(table).getByRole('columnheader', { name: 'Downloads' })).toBeInTheDocument();
    // The 90-day range holds all 60 days, newest first.
    expect(within(table).getAllByRole('row')).toHaveLength(61);
    expect(within(table).getAllByRole('row')[1]).toHaveTextContent('Dec 10, 2026');
  });

  it('says why when the stats cannot be loaded, and retries', async () => {
    api.getProjectStats
      .mockRejectedValueOnce(new Error('Could not reach GitHub for the project stats. Are you offline?'))
      .mockResolvedValueOnce({ enabled: true, stats: STATS, fetchedAt: new Date().toISOString() });
    const user = await openPulse();

    expect(await screen.findByRole('alert')).toHaveTextContent(/Are you offline/);
    await user.click(screen.getByRole('button', { name: /RETRY/ }));

    expect(await screen.findByText('Downloads, all time')).toBeInTheDocument();
    expect(api.getProjectStats).toHaveBeenCalledTimes(2);
  });

  it('explains itself when turned off on this machine', async () => {
    api.getProjectStats.mockResolvedValue({ enabled: false, stats: null, fetchedAt: null });
    await openPulse();

    expect(await screen.findByText(/turned off on this machine/)).toBeInTheDocument();
  });
});
