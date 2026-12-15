import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DozeBanner } from './DozeBanner.tsx';
import { useDozeStore } from '../../store/dozeStore.ts';
import type { SleepState } from '../../types.ts';

vi.mock('../../api/client.ts', () => ({
  api: { getSleep: vi.fn(), setSleep: vi.fn() },
}));

const SINCE = '2026-12-15T09:05:00.000Z';

function renderBanner(sleep: SleepState) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(['sleep'], sleep);
  return render(
    <QueryClientProvider client={client}>
      <DozeBanner />
    </QueryClientProvider>
  );
}

describe('DozeBanner', () => {
  beforeEach(() => useDozeStore.setState({ dozingSince: null }));

  it('shows nothing while the tab is awake', () => {
    renderBanner({ sleeping: false, since: null });
    expect(screen.queryByRole('status', { name: 'Dozing' })).not.toBeInTheDocument();
  });

  it('says the tab dozed, and that messages still arrive', () => {
    useDozeStore.setState({ dozingSince: SINCE });
    renderBanner({ sleeping: false, since: null });

    const banner = screen.getByRole('status', { name: 'Dozing' });
    expect(banner).toHaveTextContent(/DOZING SINCE/);
    expect(banner).toHaveTextContent(/new messages still arrive/);
  });

  it('wakes the tab from its button', async () => {
    const user = userEvent.setup();
    useDozeStore.setState({ dozingSince: SINCE });
    renderBanner({ sleeping: false, since: null });

    await user.click(screen.getByRole('button', { name: /wake/i }));
    expect(useDozeStore.getState().dozingSince).toBeNull();
    expect(screen.queryByRole('status', { name: 'Dozing' })).not.toBeInTheDocument();
  });

  it('leaves the talking to the sleep banner while asleep', () => {
    useDozeStore.setState({ dozingSince: SINCE });
    renderBanner({ sleeping: true, since: SINCE });
    expect(screen.queryByRole('status', { name: 'Dozing' })).not.toBeInTheDocument();
  });
});
