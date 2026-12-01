import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../index.js';
import { resetChatPreviewCache } from '../routes/chats.js';
import { resetGroupNameCache } from '../wacli/group-names.js';
import { WacliProcessManager } from '../wacli/process-manager.js';
import { EventBridge } from '../ws/event-bridge.js';
import type { UnifiedChat } from '../types.js';

/** A number the operator wrote to that is not a contact and never answered. */
const STRANGER = '15550100001@s.whatsapp.net';
/** A saved contact the operator wrote to last. */
const ADA = '15550100002@s.whatsapp.net';
/** A non-contact who wrote back, so wacli knows their push name. */
const GRACE = '15550100003@s.whatsapp.net';

const OPERATOR_PUSH_NAME = 'Me';

function msg(chat: string, chatName: string, fromMe: boolean, id: string) {
  return {
    ChatJID: chat,
    ChatName: chatName,
    MsgID: id,
    SenderJID: fromMe ? '' : chat,
    SenderName: fromMe ? 'Operator' : chatName,
    Timestamp: '2026-11-30T10:00:00Z',
    FromMe: fromMe,
    Text: 'hi',
  };
}

/**
 * wacli as it stands after the operator wrote to all three: each row named
 * after whatever the latest message resolved to, which for the stranger is
 * the operator's own push name.
 */
function wacli(args: string[]): unknown {
  const cmd = args.join(' ');
  if (cmd.startsWith('chats list')) {
    return [
      { jid: STRANGER, kind: 'dm', name: OPERATOR_PUSH_NAME },
      { jid: ADA, kind: 'dm', name: 'Ada Lovelace' },
      { jid: GRACE, kind: 'dm', name: 'Grace' },
    ];
  }
  if (cmd.startsWith('messages list')) {
    return {
      messages: [
        msg(STRANGER, OPERATOR_PUSH_NAME, true, 'M1'),
        msg(ADA, 'Ada Lovelace', true, 'M2'),
        msg(GRACE, 'Grace', false, 'M3'),
      ],
    };
  }
  if (cmd.startsWith('contacts show')) {
    const jid = args[args.indexOf('--jid') + 1];
    if (jid === ADA) return { jid, phone: '15550100002', name: 'Ada Lovelace', alias: '', system_name: '' };
    if (jid === STRANGER) return { jid, phone: '15550100001', name: '', alias: '', system_name: '' };
    throw new Error('sql: no rows in result set');
  }
  if (cmd.startsWith('groups list')) return [];
  return { messages: [] };
}

const execWacli = vi.hoisted(() => vi.fn());

vi.mock('../wacli/commands.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../wacli/commands.js')>();
  return { ...actual, execWacli };
});

function contactLookups(): string[] {
  return execWacli.mock.calls
    .map(([args]) => args as string[])
    .filter((args) => args[0] === 'contacts' && args[1] === 'show')
    .map((args) => args[args.indexOf('--jid') + 1]);
}

function nameOf(chats: UnifiedChat[], jid: string): string | undefined {
  return chats.find((chat) => chat.jid === jid)?.name;
}

describe('DM names', () => {
  const app = createApp(new WacliProcessManager({ apiPort: 3002 }), new EventBridge());

  beforeEach(() => {
    resetChatPreviewCache();
    resetGroupNameCache();
    execWacli.mockReset();
    execWacli.mockImplementation(async (args: string[]) => wacli(args));
  });

  it("shows the number, not the operator's own name, for a non-contact they wrote to", async () => {
    const res = await request(app).get('/api/chats');

    expect(res.status).toBe(200);
    expect(nameOf(res.body.data, STRANGER)).toBe('15550100001');
  });

  it('shows the number when wacli has no contact record at all', async () => {
    execWacli.mockImplementation(async (args: string[]) => {
      if (args[0] === 'contacts') throw new Error('sql: no rows in result set');
      return wacli(args);
    });

    const res = await request(app).get('/api/chats');
    expect(nameOf(res.body.data, STRANGER)).toBe('15550100001');
  });

  it('keeps a saved contact named, and a name the other side sent, without asking about the latter', async () => {
    const res = await request(app).get('/api/chats');

    expect(nameOf(res.body.data, ADA)).toBe('Ada Lovelace');
    expect(nameOf(res.body.data, GRACE)).toBe('Grace');
    expect(contactLookups()).not.toContain(GRACE);
  });

  it("keeps wacli's name when the contact lookup fails for another reason", async () => {
    execWacli.mockImplementation(async (args: string[]) => {
      if (args[0] === 'contacts') throw new Error('store is locked by another process');
      return wacli(args);
    });

    const res = await request(app).get('/api/chats');
    expect(res.status).toBe(200);
    expect(nameOf(res.body.data, STRANGER)).toBe(OPERATOR_PUSH_NAME);
  });

  it('looks each contact up once for a burst of chat-list requests', async () => {
    for (let i = 0; i < 3; i++) {
      await request(app).get('/api/chats');
    }

    expect(contactLookups().filter((jid) => jid === STRANGER)).toHaveLength(1);
  });
});
