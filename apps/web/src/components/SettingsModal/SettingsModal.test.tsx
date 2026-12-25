import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SettingsModal } from './SettingsModal.tsx';
import { useAppStore } from '../../store/appStore.ts';
import { useDozeStore } from '../../store/dozeStore.ts';
import { notificationsEnabled } from '../../lib/notifications.ts';
import type { SleepState } from '../../types.ts';

const getHealth = vi.hoisted(() => vi.fn());
const getSettings = vi.hoisted(() => vi.fn());
const getMode = vi.hoisted(() => vi.fn());
const setMode = vi.hoisted(() => vi.fn());
const restartDaemon = vi.hoisted(() => vi.fn());
const getSleep = vi.hoisted(() => vi.fn());
const setSleep = vi.hoisted(() => vi.fn());

vi.mock('../../api/client.ts', () => ({
  api: { getHealth, getSettings, getMode, setMode, restartDaemon, getSleep, setSleep },
}));

const SINCE = '2026-09-15T22:14:00.000Z';

/** The daemon section, so assertions cannot match the rest of the dialog. */
function daemonSection() {
  return screen.getByText('Sync Daemon Control').closest('div.space-y-2') as HTMLElement;
}

/** Seeds the answers the first render needs, so absences are not races. */
function renderSettings(sleep: SleepState) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(['health'], {
    processState: 'stopped',
    processPid: null,
    heartbeatAgeSeconds: null,
    lastError: null,
    wacliInstalled: true,
    wacliWorking: true,
    statusSummary: 'ok',
  });
  client.setQueryData(['sleep'], sleep);
  return render(
    <QueryClientProvider client={client}>
      <SettingsModal />
    </QueryClientProvider>
  );
}

describe('SettingsModal daemon control', () => {
  beforeEach(() => {
    for (const mock of [getHealth, getSettings, getMode, setMode, restartDaemon, getSleep, setSleep]) {
      mock.mockReset();
    }
    getHealth.mockResolvedValue({ processState: 'stopped', statusSummary: 'ok' });
    getSettings.mockResolvedValue({ currentLogFile: null });
    getMode.mockResolvedValue({ readOnly: false });
    useAppStore.setState({ activeModal: 'settings' });
  });

  it('offers a restart while awake', () => {
    getSleep.mockResolvedValue({ sleeping: false, since: null });
    renderSettings({ sleeping: false, since: null });

    const section = daemonSection();
    expect(within(section).getByRole('button', { name: /restart daemon/i })).toBeInTheDocument();
    expect(within(section).getByText('stopped')).toBeInTheDocument();
  });

  it('reads sleeping while asleep, and offers wake instead of a restart', async () => {
    const user = userEvent.setup();
    getSleep.mockResolvedValue({ sleeping: true, since: SINCE });
    setSleep.mockResolvedValue({ sleeping: false, since: null });
    renderSettings({ sleeping: true, since: SINCE });

    const section = daemonSection();
    expect(within(section).getByText('sleeping')).toBeInTheDocument();
    expect(within(section).queryByText('stopped')).not.toBeInTheDocument();
    expect(within(section).getByText(/only scheduled messages go out/i)).toBeInTheDocument();
    // A restart would bring the daemon back while the app still says asleep.
    expect(within(section).queryByRole('button', { name: /restart daemon/i })).not.toBeInTheDocument();

    await user.click(within(section).getByRole('button', { name: /wake/i }));

    await waitFor(() => expect(setSleep).toHaveBeenCalledWith(false, 'settings wake'));
    expect(restartDaemon).not.toHaveBeenCalled();
  });

  it('says its readings are from before sleep, and does not offer a re-check it cannot run', () => {
    getSleep.mockResolvedValue({ sleeping: true, since: SINCE });
    renderSettings({ sleeping: true, since: SINCE });

    expect(screen.getByText(/diagnostics below are from before sleep/i)).toBeInTheDocument();
    // Health is not read while asleep, so a re-check would do nothing at all.
    expect(screen.getByRole('button', { name: /re-check/i })).toBeDisabled();
    expect(getHealth).not.toHaveBeenCalled();
  });

  it('re-checks while awake', () => {
    getSleep.mockResolvedValue({ sleeping: false, since: null });
    renderSettings({ sleeping: false, since: null });

    expect(screen.getByRole('button', { name: /re-check/i })).toBeEnabled();
    expect(screen.queryByText(/from before sleep/i)).not.toBeInTheDocument();
  });
});

describe('SettingsModal auto-doze', () => {
  beforeEach(() => {
    localStorage.clear();
    getSettings.mockResolvedValue({ currentLogFile: null });
    getMode.mockResolvedValue({ readOnly: false });
    getSleep.mockResolvedValue({ sleeping: false, since: null });
    useDozeStore.setState({ settings: { enabled: false, minutes: 5 }, dozingSince: null });
    useAppStore.setState({ activeModal: 'settings' });
  });

  it('is off by default, and switching it on is kept in this browser', async () => {
    const user = userEvent.setup();
    renderSettings({ sleeping: false, since: null });

    const toggle = screen.getByRole('button', { name: 'Auto-doze' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');

    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(JSON.parse(localStorage.getItem('wacli_auto_doze') ?? '{}')).toEqual({
      enabled: true,
      minutes: 5,
    });
  });

  it('keeps a typed number of minutes, and clamps one out of range when left', async () => {
    const user = userEvent.setup();
    renderSettings({ sleeping: false, since: null });

    const minutes = screen.getByRole('spinbutton', { name: /idle minutes/i });
    await user.clear(minutes);
    await user.type(minutes, '12');
    expect(useDozeStore.getState().settings.minutes).toBe(12);

    await user.clear(minutes);
    await user.type(minutes, '999');
    await user.tab();
    expect(minutes).toHaveValue(120);
    expect(useDozeStore.getState().settings.minutes).toBe(120);
  });
});

describe('SettingsModal desktop notifications', () => {
  const requestPermission = vi.fn();

  beforeEach(() => {
    localStorage.clear();
    requestPermission.mockReset();
    getSettings.mockResolvedValue({ currentLogFile: null });
    getMode.mockResolvedValue({ readOnly: false });
    getSleep.mockResolvedValue({ sleeping: false, since: null });
    useAppStore.setState({ activeModal: 'settings' });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function renderWith(permission: NotificationPermission, isSecureContext: boolean) {
    vi.stubGlobal('Notification', { permission, requestPermission });
    vi.stubGlobal('isSecureContext', isSecureContext);
    renderSettings({ sleeping: false, since: null });
    const row = screen.getByText('DESKTOP NOTIFICATIONS').closest('div.space-y-2') as HTMLElement;
    return within(row);
  }

  it('turns on once the browser grants permission', async () => {
    requestPermission.mockResolvedValue('granted');
    const row = renderWith('default', true);

    await userEvent.setup().click(row.getByRole('button', { name: 'OFF' }));

    expect(await row.findByRole('button', { name: 'ON' })).toBeInTheDocument();
    expect(notificationsEnabled()).toBe(true);
  });

  it('stays off when the operator declines', async () => {
    requestPermission.mockResolvedValue('denied');
    const row = renderWith('default', true);

    await userEvent.setup().click(row.getByRole('button', { name: 'OFF' }));

    expect(await row.findByText(/blocked in your browser settings/i)).toBeInTheDocument();
    expect(notificationsEnabled()).toBe(false);
  });

  it('blames the address, not the browser settings, on a plain-http custom name', () => {
    const row = renderWith('denied', false);

    expect(row.getByText(/only allows notifications on a secure address/i)).toBeInTheDocument();
    expect(row.queryByText(/blocked in your browser settings/i)).not.toBeInTheDocument();
    expect(row.getByRole('button', { name: 'OFF' })).toBeDisabled();
  });
});
