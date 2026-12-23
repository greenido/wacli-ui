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

const CHAT = '120363000000000001@g.us';
const DM = '15550100001@s.whatsapp.net';

function argsOf(prefix: string): string[] | undefined {
  return execWacliMock.mock.calls.map(([args]) => args as string[]).find((args) => args.join(' ').startsWith(prefix));
}

beforeEach(() => {
  execWacliMock.mockReset();
  execWacliMock.mockResolvedValue({});
  checkInstalledMock.mockResolvedValue({ installed: true, version: 'wacli 0.30.2', binPath: 'wacli', error: null });
  modeManager.setReadOnly(false);
});

afterEach(() => {
  modeManager.setReadOnly(false);
});

describe('blank values, which wacli 0.30.2 refuses', () => {
  const app = () => createApp(new WacliProcessManager({ apiPort: 3002 }));

  it('lists chats and groups unfiltered for a blank query', async () => {
    await request(app()).get('/api/chats').query({ query: '  ' }).expect(200);
    await request(app()).get('/api/groups').query({ query: '  ' }).expect(200);

    expect(argsOf('chats list')).not.toContain('--query');
    expect(argsOf('groups list')).not.toContain('--query');
  });

  it('sends a file with a blank caption as one without', async () => {
    await request(app())
      .post('/api/send/file')
      .field('to', DM)
      .field('caption', '  ')
      .field('confirm', 'true')
      .attach('file', Buffer.from('x'), 'note.txt')
      .expect(200);

    expect(argsOf('send file')).not.toContain('--caption');
  });

  it('forwards with a blank caption as removing it', async () => {
    await request(app())
      .post('/api/messages/forward')
      .send({ chat: CHAT, id: 'ABC', to: DM, caption: '  ', confirm: true })
      .expect(200);

    const args = argsOf('messages forward')!;
    expect(args[args.indexOf('--caption') + 1]).toBe('');
  });

  it('refuses a blank message before wacli does', async () => {
    await request(app()).post('/api/send/text').send({ to: DM, message: '  ', confirm: true }).expect(400);
    await request(app())
      .post('/api/send/schedule')
      .send({ to: DM, message: '  ', scheduledAt: '2099-01-01T00:00:00Z', confirm: true })
      .expect(400);

    expect(argsOf('send text')).toBeUndefined();
  });
});
