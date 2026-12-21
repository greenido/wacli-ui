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
import { normalizeMessage } from '../wacli/normalize.js';
import { WacliProcessManager } from '../wacli/process-manager.js';

const CHAT = '120363000000000001@g.us';
const DM = '15550100001@s.whatsapp.net';

function installed(version: string) {
  checkInstalledMock.mockResolvedValue({ installed: true, version: `wacli ${version}`, binPath: 'wacli', error: null });
}

function argsOf(prefix: string): string[] | undefined {
  return execWacliMock.mock.calls.map(([args]) => args as string[]).find((args) => args.join(' ').startsWith(prefix));
}

/** wacli refuses one command; the app's background reads still answer. */
function rejectOnly(prefix: string, message: string) {
  execWacliMock.mockImplementation(async (args: string[]) => {
    if (Array.isArray(args) && args.join(' ').startsWith(prefix)) throw new Error(message);
    return {};
  });
}

beforeEach(() => {
  execWacliMock.mockReset();
  checkInstalledMock.mockReset();
  installed('0.29.0');
  modeManager.setReadOnly(false);
});

afterEach(() => {
  modeManager.setReadOnly(false);
});

describe('capabilitiesOf', () => {
  it('turns on the 0.29 features from 0.29.0 only', () => {
    expect(capabilitiesOf('wacli 0.29.0')).toMatchObject({ receiptDetails: true, pinMessage: true, forwardCaption: true });
    expect(capabilitiesOf('wacli 0.28.0')).toMatchObject({
      receiptDetails: false,
      pinMessage: false,
      forwardCaption: false,
      editHistory: true,
    });
  });
});

describe('per-recipient receipts', () => {
  const sent = {
    MsgID: '3EB0SENT',
    ChatJID: CHAT,
    FromMe: true,
    DeliveredTo: 2,
    ReadBy: 1,
    Receipts: [
      { RecipientJID: '15550100002@s.whatsapp.net', RecipientName: 'Ada Lovelace', Status: 'read', Timestamp: '2026-12-21T10:01:00Z' },
      { RecipientJID: '100000000000003@lid', Status: 'delivered', Timestamp: '2026-12-21T10:00:30Z' },
      { RecipientJID: '', Status: 'read' },
    ],
  };

  it('carries each recipient from `messages show`', () => {
    expect(normalizeMessage(sent).receipts).toEqual([
      { jid: '15550100002@s.whatsapp.net', name: 'Ada Lovelace', status: 'read', at: '2026-12-21T10:01:00Z' },
      { jid: '100000000000003@lid', name: '', status: 'delivered', at: '2026-12-21T10:00:30Z' },
    ]);
  });

  it('adds nothing for an incoming message or an older wacli', () => {
    expect(normalizeMessage({ ...sent, FromMe: false })).not.toHaveProperty('receipts');
    expect(normalizeMessage({ ...sent, Receipts: undefined })).not.toHaveProperty('receipts');
  });

  it('reads Go’s zero time as no time', () => {
    const zero = normalizeMessage({
      ...sent,
      Receipts: [{ RecipientJID: DM, Status: 'delivered', Timestamp: '0001-01-01T00:00:00Z' }],
    });
    expect(zero.receipts?.[0].at).toBeNull();
  });

  it('comes back through GET /api/messages/show', async () => {
    execWacliMock.mockImplementation(async (args: string[]) => (args[1] === 'show' ? sent : {}));
    const app = createApp(new WacliProcessManager({ apiPort: 3002 }));

    const res = await request(app).get('/api/messages/show').query({ chat: CHAT, id: '3EB0SENT' });

    expect(res.status).toBe(200);
    expect(res.body.data.receipts).toHaveLength(2);
  });
});

describe('POST /api/messages/pin', () => {
  const app = createApp(new WacliProcessManager({ apiPort: 3002 }));
  const body = { chat: CHAT, id: '3EB0PIN', confirm: true };

  beforeEach(() => execWacliMock.mockResolvedValue({ pinned: true }));

  it('pins for 7 days unless told otherwise', async () => {
    const res = await request(app).post('/api/messages/pin').send(body);

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ pinned: true, duration: '7d' });
    expect(argsOf('messages pin')?.slice(0, 8)).toEqual(['messages', 'pin', '--chat', CHAT, '--id', '3EB0PIN', '--for', '7d']);
  });

  it('pins for the lifetime asked', async () => {
    await request(app).post('/api/messages/pin').send({ ...body, duration: '30d' });
    expect(argsOf('messages pin')).toContain('30d');
  });

  it('unpins', async () => {
    const res = await request(app).post('/api/messages/pin').send({ ...body, unpin: true });

    expect(res.body.data).toMatchObject({ pinned: false, duration: null });
    const args = argsOf('messages pin') ?? [];
    expect(args).toContain('--unpin');
    expect(args).not.toContain('--for');
  });

  it.each([
    ['no confirm', { ...body, confirm: undefined }],
    ['a lifetime WhatsApp does not offer', { ...body, duration: '1h' }],
    ['a flag for a lifetime', { ...body, duration: '--unpin' }],
    ['an unpin with a lifetime', { ...body, unpin: true, duration: '7d' }],
    ['an unpin that is not a boolean', { ...body, unpin: 'yes' }],
    ['no id', { ...body, id: '' }],
  ])('refuses %s', async (_label, payload) => {
    const res = await request(app).post('/api/messages/pin').send(payload);
    expect(res.status).toBe(400);
    expect(execWacliMock).not.toHaveBeenCalled();
  });

  it('is refused in safe mode', async () => {
    modeManager.setReadOnly(true);
    const res = await request(app).post('/api/messages/pin').send(body);
    expect(res.status).toBe(403);
    expect(execWacliMock).not.toHaveBeenCalled();
  });

  it('says which wacli it needs before 0.29', async () => {
    installed('0.28.0');
    const res = await request(app).post('/api/messages/pin').send(body);
    expect(res.status).toBe(501);
    expect(execWacliMock).not.toHaveBeenCalled();
  });

  it('passes on wacli’s refusal of a chat that cannot hold pins', async () => {
    rejectOnly('messages pin', 'message pinning requires a direct or group chat');
    const res = await request(app).post('/api/messages/pin').send(body);
    expect(res.status).toBe(409);
    expect(res.body.error).toContain('direct or group chat');
  });
});

describe('POST /api/messages/forward with a caption', () => {
  const app = createApp(new WacliProcessManager({ apiPort: 3002 }));
  const body = { chat: CHAT, id: '3EB0PHOTO', to: DM, confirm: true };

  beforeEach(() => execWacliMock.mockResolvedValue({ sent: true, id: '3EB0FWD' }));

  it('replaces the caption', async () => {
    const res = await request(app).post('/api/messages/forward').send({ ...body, caption: 'For you' });

    expect(res.status).toBe(200);
    const args = argsOf('messages forward') ?? [];
    const at = args.indexOf('--caption');
    expect(args.slice(at, at + 2)).toEqual(['--caption', 'For you']);
  });

  it('removes it with an empty caption', async () => {
    await request(app).post('/api/messages/forward').send({ ...body, caption: '' });
    const args = argsOf('messages forward') ?? [];
    expect(args[args.indexOf('--caption') + 1]).toBe('');
  });

  it('keeps the original without one, on any wacli', async () => {
    installed('0.28.0');
    const res = await request(app).post('/api/messages/forward').send(body);
    expect(res.status).toBe(200);
    expect(argsOf('messages forward')).not.toContain('--caption');
  });

  it('refuses a caption that is not text', async () => {
    const res = await request(app).post('/api/messages/forward').send({ ...body, caption: 42 });
    expect(res.status).toBe(400);
    expect(execWacliMock).not.toHaveBeenCalled();
  });

  it('says which wacli a new caption needs before 0.29', async () => {
    installed('0.28.0');
    const res = await request(app).post('/api/messages/forward').send({ ...body, caption: 'For you' });
    expect(res.status).toBe(501);
    expect(execWacliMock).not.toHaveBeenCalled();
  });

  it('passes on wacli’s refusal of a caption on a text message', async () => {
    rejectOnly('messages forward', '--caption requires an image, video, GIF or document');
    const res = await request(app).post('/api/messages/forward').send({ ...body, caption: 'x' });
    expect(res.status).toBe(409);
  });
});
