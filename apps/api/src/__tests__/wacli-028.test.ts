import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';

const execWacliMock = vi.hoisted(() => vi.fn());
const checkInstalledMock = vi.hoisted(() => vi.fn());

vi.mock('../wacli/commands.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../wacli/commands.js')>();
  return { ...actual, execWacli: execWacliMock, checkWacliInstalled: checkInstalledMock };
});

import { createApp } from '../index.js';
import { capabilitiesOf } from '../wacli/capabilities.js';
import { modeManager } from '../wacli/mode.js';
import { WacliProcessManager } from '../wacli/process-manager.js';
import { TransportHealthProbe, TRANSPORT_PROBE_TTL_MS } from '../wacli/transport-health.js';
import { mediaDownloads } from '../wacli/media-downloads.js';

const CHAT = '15550100001@s.whatsapp.net';

function installed(version: string) {
  checkInstalledMock.mockResolvedValue({ installed: true, version: `wacli ${version}`, binPath: 'wacli', error: null });
}

function argsOf(prefix: string): string[] | undefined {
  return execWacliMock.mock.calls.map(([args]) => args as string[]).find((args) => args.join(' ').startsWith(prefix));
}

const healthyDoctor = {
  store_dir: '/mock/.wacli',
  authenticated: true,
  connected: true,
  connection_state: 'connected',
  lock_held: false,
  store: {},
};

/** A manager pretending to own a live, connected daemon. */
function connectedManager() {
  const pm = new WacliProcessManager({ apiPort: 3002 });
  vi.spyOn(pm, 'getPid').mockReturnValue(4242);
  vi.spyOn(pm, 'isDaemonConnected').mockReturnValue(true);
  vi.spyOn(pm, 'getState').mockReturnValue('running');
  return pm;
}

beforeEach(() => {
  execWacliMock.mockReset();
  checkInstalledMock.mockReset();
  installed('0.28.0');
  modeManager.setReadOnly(false);
});

afterEach(() => {
  vi.useRealTimers();
  modeManager.setReadOnly(false);
});

describe('capabilitiesOf', () => {
  it('turns on the 0.28 features from 0.28.0 only', () => {
    expect(capabilitiesOf('wacli 0.28.0')).toMatchObject({
      syncHealth: true,
      editHistory: true,
      backfillBefore: true,
      largeMediaDownload: true,
      changeFeed: true,
    });
    expect(capabilitiesOf('wacli 0.27.0')).toMatchObject({
      syncHealth: false,
      editHistory: false,
      backfillBefore: false,
      largeMediaDownload: false,
      changeFeed: true,
    });
    expect(Object.values(capabilitiesOf(null)).every((on) => !on)).toBe(true);
  });
});

describe('TransportHealthProbe', () => {
  it('says nothing without a connected daemon, and probes nothing', async () => {
    const run = vi.fn();
    const probe = new TransportHealthProbe(run);

    expect(await probe.check({ daemonConnected: false })).toBeNull();
    expect(run).not.toHaveBeenCalled();
  });

  it('says nothing on a wacli without the probe', async () => {
    installed('0.27.0');
    const run = vi.fn();

    expect(await new TransportHealthProbe(run).check({ daemonConnected: true })).toBeNull();
    expect(run).not.toHaveBeenCalled();
  });

  it('reports a connection that answers', async () => {
    const run = vi.fn().mockResolvedValue({ connection_generation: 3, scope: 'transport' });
    const verdict = await new TransportHealthProbe(run).check({ daemonConnected: true });

    expect(run).toHaveBeenCalledWith(['sync', 'health']);
    expect(verdict).toMatchObject({ healthy: true, connectionGeneration: 3, error: null });
  });

  it('calls a connection dead only after two failures in a row', async () => {
    const run = vi.fn().mockRejectedValue(new Error('sync transport health failed: context deadline exceeded'));
    const probe = new TransportHealthProbe(run);

    const first = await probe.check({ daemonConnected: true, fresh: true });
    expect(first).toMatchObject({ healthy: true, error: expect.stringContaining('deadline') });

    const second = await probe.check({ daemonConnected: true, fresh: true });
    expect(second).toMatchObject({ healthy: false });

    // An answer starts the count over.
    run.mockResolvedValueOnce({ connection_generation: 4 });
    expect(await probe.check({ daemonConnected: true, fresh: true })).toMatchObject({ healthy: true, error: null });
  });

  it('reuses an answer for a while, and forgets failures across a reconnect', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const run = vi.fn().mockRejectedValue(new Error('no answer'));
    const probe = new TransportHealthProbe(run);

    await probe.check({ daemonConnected: true });
    await probe.check({ daemonConnected: true });
    expect(run).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(TRANSPORT_PROBE_TTL_MS + 1);
    expect(await probe.check({ daemonConnected: true })).toMatchObject({ healthy: false });

    await probe.check({ daemonConnected: false });
    expect(await probe.check({ daemonConnected: true })).toMatchObject({ healthy: true });
  });
});

describe('GET /api/health with wacli 0.28', () => {
  it('reports a daemon whose connection stopped answering', async () => {
    execWacliMock.mockImplementation(async (args: string[]) => {
      if (args[0] === 'doctor') return healthyDoctor;
      if (args.join(' ') === 'sync health') throw new Error('sync transport health failed: timeout');
      return null;
    });
    const app = createApp(connectedManager());

    const first = await request(app).get('/api/health?fresh=1');
    expect(first.body.data.statusSummary).toBe('ok');

    const second = await request(app).get('/api/health?fresh=1');
    expect(second.body.data.statusSummary).toBe('sync_unresponsive');
    expect(second.body.data.wacliWorking).toBe(true);
    expect(second.body.data.syncTransport).toMatchObject({ healthy: false });
    expect(second.body.data.wacliCapabilities.syncHealth).toBe(true);
  });

  it('stays ok when the connection answers', async () => {
    execWacliMock.mockImplementation(async (args: string[]) => {
      if (args[0] === 'doctor') return healthyDoctor;
      if (args.join(' ') === 'sync health') return { connection_generation: 1, scope: 'transport' };
      return null;
    });

    const res = await request(createApp(connectedManager())).get('/api/health?fresh=1');

    expect(res.body.data.statusSummary).toBe('ok');
    expect(res.body.data.syncTransport).toMatchObject({ healthy: true, connectionGeneration: 1 });
  });
});

describe('GET /api/messages/edits', () => {
  const app = createApp(new WacliProcessManager({ apiPort: 3002 }));

  it('returns earlier versions, newest first, with times in ISO', async () => {
    execWacliMock.mockResolvedValue([
      { revision: 7, version_at: 1765200000, replaced_at: 1765200060, text: 'second try', media_caption: '', truncated: false },
      { revision: 6, version_at: 1765199940, replaced_at: 1765200000, text: 'first try', media_caption: '', truncated: true },
    ]);

    const res = await request(app).get(`/api/messages/edits?chat=${CHAT}&id=3EB0ABC`);

    expect(res.status).toBe(200);
    expect(argsOf('messages edits')).toEqual(['messages', 'edits', '--chat', CHAT, '--id', '3EB0ABC']);
    expect(res.body.data).toEqual([
      {
        revision: 7,
        writtenAt: new Date(1765200000 * 1000).toISOString(),
        replacedAt: new Date(1765200060 * 1000).toISOString(),
        text: 'second try',
        mediaCaption: '',
        truncated: false,
      },
      expect.objectContaining({ revision: 6, text: 'first try', truncated: true }),
    ]);
  });

  it('answers an empty list when wacli has none', async () => {
    execWacliMock.mockResolvedValue(null);
    const res = await request(app).get(`/api/messages/edits?chat=${CHAT}&id=3EB0ABC`);
    expect(res.body.data).toEqual([]);
  });

  it('says which wacli it needs, and runs nothing, before 0.28', async () => {
    installed('0.27.0');
    const res = await request(app).get(`/api/messages/edits?chat=${CHAT}&id=3EB0ABC`);
    expect(res.status).toBe(501);
    expect(execWacliMock).not.toHaveBeenCalled();
  });
});

describe('POST /api/history/backfill with before', () => {
  const app = createApp(new WacliProcessManager({ apiPort: 3002 }));

  beforeEach(() => {
    execWacliMock.mockResolvedValue({ chat: CHAT, requests_sent: 1, messages_added: 12 });
  });

  it('anchors the request on the given message', async () => {
    const res = await request(app).post('/api/history/backfill').send({ chat: CHAT, count: 100, before: '3EB0ABC' });

    expect(res.status).toBe(200);
    const args = argsOf('history backfill');
    expect(args?.slice(args.indexOf('--before'), args.indexOf('--before') + 2)).toEqual(['--before', '3EB0ABC']);
    expect(res.body.data.details.messages_added).toBe(12);
  });

  it('leaves the anchor out without one', async () => {
    await request(app).post('/api/history/backfill').send({ chat: CHAT });
    expect(argsOf('history backfill')).not.toContain('--before');
  });

  it('refuses an id that is not one', async () => {
    const res = await request(app).post('/api/history/backfill').send({ chat: CHAT, before: '--chat x' });
    expect(res.status).toBe(400);
    expect(execWacliMock).not.toHaveBeenCalled();
  });

  it('says which wacli it needs before 0.28', async () => {
    installed('0.27.0');
    const res = await request(app).post('/api/history/backfill').send({ chat: CHAT, before: '3EB0ABC' });
    expect(res.status).toBe(501);
    expect(execWacliMock).not.toHaveBeenCalled();
  });
});

describe('media download size cap', () => {
  const app = createApp(new WacliProcessManager({ apiPort: 3002 }));

  beforeEach(() => {
    mediaDownloads.forget(`${CHAT}:BIGVIDEO`);
    execWacliMock.mockResolvedValue({ path: '/nowhere/video.mp4', source: 'server' });
  });

  it('raises the cap for a download the operator asked for', async () => {
    const res = await request(app).post('/api/media/download').send({ chat: CHAT, id: 'BIGVIDEO' });

    expect(res.status).toBe(200);
    const [args, options] = execWacliMock.mock.calls[0] as [string[], { timeoutMs: number }];
    expect(args.slice(-2)).toEqual(['--max-size-mb', '2048']);
    expect(options.timeoutMs).toBeGreaterThan(60_000);
  });

  it('keeps wacli’s default for a thread loading its own media', async () => {
    await request(app).get(`/api/media/content?chat=${CHAT}&id=BIGVIDEO`);

    const [args, options] = execWacliMock.mock.calls[0] as [string[], { timeoutMs: number }];
    expect(args).not.toContain('--max-size-mb');
    expect(options.timeoutMs).toBe(60_000);
  });

  it('raises it for a Download link', async () => {
    await request(app).get(`/api/media/content?chat=${CHAT}&id=BIGVIDEO&download=1`);
    expect(execWacliMock.mock.calls[0][0]).toContain('--max-size-mb');
  });

  it('leaves the flag off a wacli that would refuse it', async () => {
    installed('0.27.0');
    await request(app).post('/api/media/download').send({ chat: CHAT, id: 'BIGVIDEO' });
    expect(execWacliMock.mock.calls[0][0]).not.toContain('--max-size-mb');
  });
});
