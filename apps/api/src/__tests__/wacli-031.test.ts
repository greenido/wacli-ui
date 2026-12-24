import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';

const execWacliMock = vi.hoisted(() => vi.fn());
const checkInstalledMock = vi.hoisted(() => vi.fn());

vi.mock('../wacli/commands.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../wacli/commands.js')>();
  return { ...actual, execWacli: execWacliMock, checkWacliInstalled: checkInstalledMock };
});

import { createApp } from '../index.js';
import { modeManager } from '../wacli/mode.js';
import { WacliProcessManager } from '../wacli/process-manager.js';

const GROUP = '120363000000000001@g.us';
const GRACE = '15550100003@s.whatsapp.net';
const REPLY = { to: GRACE, message: 'just us', replyTo: 'MSG1', replyToChat: GROUP, confirm: true };

const post = (body: object) =>
  request(createApp(new WacliProcessManager({ apiPort: 3002 }))).post('/api/send/text').send(body);

function installed(version: string) {
  checkInstalledMock.mockResolvedValue({ installed: true, version: `wacli ${version}`, binPath: 'wacli', error: null });
}

beforeEach(() => {
  execWacliMock.mockReset();
  execWacliMock.mockResolvedValue({ sent: true, id: 'SENT1' });
  installed('0.31.0');
  modeManager.setReadOnly(false);
});

afterEach(() => {
  modeManager.setReadOnly(false);
});

describe('a private reply to a group message (wacli 0.31+)', () => {
  it('quotes the message from its group in a direct send', async () => {
    await post(REPLY).expect(200);

    const [args] = execWacliMock.mock.calls[0] as [string[]];
    expect(args.slice(0, 10)).toEqual([
      'send', 'text', '--to', GRACE, '--message', 'just us', '--reply-to', 'MSG1', '--reply-to-chat', GROUP,
    ]);
  });

  it('adds no group to an ordinary reply', async () => {
    await post({ ...REPLY, replyToChat: undefined }).expect(200);
    expect(execWacliMock.mock.calls[0][0]).not.toContain('--reply-to-chat');
  });

  it.each([
    ['no message to quote', { replyTo: undefined }],
    ['a source that is not a group', { replyToChat: GRACE }],
    ['a source that is not text', { replyToChat: [GROUP] }],
    ['a group as the recipient', { to: GROUP }],
  ])('refuses %s', async (_name, change) => {
    await post({ ...REPLY, ...change }).expect(400);
    expect(execWacliMock).not.toHaveBeenCalled();
  });

  it('answers 501 on an older wacli, and sends nothing', async () => {
    installed('0.30.2');
    await post(REPLY).expect(501);
    expect(execWacliMock).not.toHaveBeenCalled();
  });

  it('is blocked in safe mode', async () => {
    modeManager.setReadOnly(true);
    await post(REPLY).expect(403);
  });

  it('explains a message whose author wacli cannot confirm', async () => {
    execWacliMock.mockRejectedValue(
      new Error('cannot verify the original author of quoted message MSG1 without a stored linked ID')
    );
    const res = await post(REPLY).expect(409);
    expect(res.body.error).toMatch(/before wacli 0\.31, and in groups that still use phone numbers\. Nothing was sent/);
  });

  it('does not claim nothing was sent when the reply from sync was lost', async () => {
    execWacliMock.mockRejectedValue(
      new Error('lost reply from the running sync process; the text_private_reply may still have gone through, so check before retrying: EOF')
    );
    const res = await post(REPLY).expect(500);
    expect(res.body.error).toMatch(/may still have gone through/);
  });
});
