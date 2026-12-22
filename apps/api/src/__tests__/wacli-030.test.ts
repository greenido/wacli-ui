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
import { resetGroupMemberCache } from '../wacli/group-members.js';
import { modeManager } from '../wacli/mode.js';
import { WacliProcessManager } from '../wacli/process-manager.js';

const GROUP = '120363000000000001@g.us';
const DM = '15550100001@s.whatsapp.net';
const ME_PHONE = '15550100000@s.whatsapp.net';
const ME_LID = '100000000000000@lid';
const ADA = '15550100002@s.whatsapp.net';
const GRACE_LID = '100000000000003@lid';

function installed(version: string) {
  checkInstalledMock.mockResolvedValue({ installed: true, version: `wacli ${version}`, binPath: 'wacli', error: null });
}

function callsOf(prefix: string): string[][] {
  return execWacliMock.mock.calls.map(([args]) => args as string[]).filter((args) => args.join(' ').startsWith(prefix));
}

const RESOLVED: Record<string, { jid: string; lid: string; name: string }> = {
  [ME_PHONE]: { jid: ME_PHONE, lid: ME_LID, name: 'Me' },
  [ME_LID]: { jid: ME_PHONE, lid: ME_LID, name: 'Me' },
  [ADA]: { jid: ADA, lid: '100000000000002@lid', name: 'Ada Lovelace' },
  [GRACE_LID]: { jid: '15550100003@s.whatsapp.net', lid: GRACE_LID, name: 'Grace Hopper' },
};

/** A roster with the operator in it by LID, which only `contacts resolve` can match to the account. */
function wacliWith(roster: Array<{ user_jid: string; role: string; label?: string | null; updated_at?: string }>) {
  execWacliMock.mockImplementation(async (args: string[]) => {
    const line = args.join(' ');
    if (line.startsWith('auth status')) return { authenticated: true, linked_jid: ME_PHONE };
    if (line.startsWith('groups participants list')) return roster.map((row) => ({ group_jid: GROUP, label: null, ...row }));
    if (line.startsWith('contacts resolve')) {
      return args.slice(2).map((input) =>
        RESOLVED[input] ? { input, resolved: true, ...RESOLVED[input] } : { input, resolved: false }
      );
    }
    return {};
  });
}

beforeEach(() => {
  execWacliMock.mockReset();
  checkInstalledMock.mockReset();
  installed('0.30.1');
  resetGroupMemberCache();
  modeManager.setReadOnly(false);
});

afterEach(() => {
  modeManager.setReadOnly(false);
});

describe('capabilitiesOf', () => {
  it('turns on admin delete from 0.30.0 and the roster from 0.18.0', () => {
    expect(capabilitiesOf('wacli 0.30.0')).toMatchObject({ adminDelete: true, groupMembers: true });
    expect(capabilitiesOf('wacli 0.29.0')).toMatchObject({ adminDelete: false, groupMembers: true });
    expect(capabilitiesOf('wacli 0.17.0')).toMatchObject({ adminDelete: false, groupMembers: false });
  });
});

describe('GET /api/groups/members', () => {
  const app = createApp(new WacliProcessManager({ apiPort: 3002 }));

  it('names every member, finds the operator by LID, and sorts self, admins, then names', async () => {
    wacliWith([
      { user_jid: ADA, role: 'member', updated_at: '2026-12-20T10:00:00Z' },
      { user_jid: GRACE_LID, role: 'superadmin', label: 'Organizer', updated_at: '2026-12-22T10:00:00Z' },
      { user_jid: ME_LID, role: 'admin', updated_at: '2026-12-21T10:00:00Z' },
      { user_jid: '100000000000009@lid', role: 'member' },
    ]);

    const res = await request(app).get('/api/groups/members').query({ jid: GROUP });

    expect(res.status).toBe(200);
    expect(res.body.data.selfRole).toBe('admin');
    expect(res.body.data.snapshotAt).toBe('2026-12-22T10:00:00Z');
    expect(res.body.data.members).toEqual([
      { jid: ME_LID, phoneJid: ME_PHONE, name: 'Me', role: 'admin', label: null, isSelf: true },
      {
        jid: GRACE_LID,
        phoneJid: '15550100003@s.whatsapp.net',
        name: 'Grace Hopper',
        role: 'superadmin',
        label: 'Organizer',
        isSelf: false,
      },
      { jid: ADA, phoneJid: ADA, name: 'Ada Lovelace', role: 'member', label: null, isSelf: false },
      { jid: '100000000000009@lid', phoneJid: null, name: null, role: 'member', label: null, isSelf: false },
    ]);
    expect(callsOf('groups participants list')[0]).toEqual(['groups', 'participants', 'list', '--jid', GROUP]);
  });

  it('answers a null role when the roster does not list the operator', async () => {
    wacliWith([{ user_jid: ADA, role: 'admin' }]);

    const res = await request(app).get('/api/groups/members').query({ jid: GROUP });

    expect(res.body.data.selfRole).toBeNull();
  });

  it('still answers roles when names cannot be resolved', async () => {
    execWacliMock.mockImplementation(async (args: string[]) => {
      const line = args.join(' ');
      if (line.startsWith('auth status')) return { linked_jid: ME_PHONE };
      if (line.startsWith('groups participants list')) return [{ user_jid: ME_PHONE, role: 'superadmin' }];
      throw new Error('resolve failed');
    });

    const res = await request(app).get('/api/groups/members').query({ jid: GROUP });

    expect(res.status).toBe(200);
    expect(res.body.data.selfRole).toBe('superadmin');
    expect(res.body.data.members[0]).toMatchObject({ name: null, isSelf: true });
  });

  it.each([
    ['no jid', {}],
    ['a direct chat', { jid: DM }],
    ['a flag', { jid: '--jid' }],
  ])('refuses %s', async (_label, query) => {
    const res = await request(app).get('/api/groups/members').query(query);
    expect(res.status).toBe(400);
    expect(execWacliMock).not.toHaveBeenCalled();
  });

  it('says a wacli before 0.18 has no roster', async () => {
    installed('0.17.0');
    const res = await request(app).get('/api/groups/members').query({ jid: GROUP });
    expect(res.status).toBe(501);
  });
});

describe('POST /api/groups/members/refresh', () => {
  const app = createApp(new WacliProcessManager({ apiPort: 3002 }));

  it('fetches the roster live, then answers with the saved one', async () => {
    wacliWith([{ user_jid: ME_PHONE, role: 'admin' }]);

    const res = await request(app).post('/api/groups/members/refresh').send({ jid: GROUP });

    expect(res.status).toBe(200);
    expect(res.body.data.selfRole).toBe('admin');
    const info = execWacliMock.mock.calls.find(([args]) => (args as string[]).join(' ').startsWith('groups info'));
    expect(info?.[0]).toEqual(['groups', 'info', '--jid', GROUP]);
    expect(info?.[1]).toMatchObject({ allowMutation: true });
  });

  it('is refused in safe read-only mode', async () => {
    modeManager.setReadOnly(true);
    const res = await request(app).post('/api/groups/members/refresh').send({ jid: GROUP });
    expect(res.status).toBe(403);
    expect(execWacliMock).not.toHaveBeenCalled();
  });

  it('refuses a JID that is not a group', async () => {
    const res = await request(app).post('/api/groups/members/refresh').send({ jid: DM });
    expect(res.status).toBe(400);
  });
});

describe('POST /api/messages/delete as a group admin', () => {
  const app = createApp(new WacliProcessManager({ apiPort: 3002 }));
  const body = { chat: GROUP, id: '3EB0THEIRS', forEveryone: true, asAdmin: true, confirm: true };

  beforeEach(() => execWacliMock.mockResolvedValue({ revoked: true }));

  it('revokes with the stored sender, as wacli 0.30 takes it', async () => {
    const res = await request(app).post('/api/messages/delete').send(body);

    expect(res.status).toBe(200);
    expect(callsOf('messages revoke')[0].slice(0, 6)).toEqual(['messages', 'revoke', '--chat', GROUP, '--id', '3EB0THEIRS']);
    expect(callsOf('messages revoke')[0]).not.toContain('--sender');
  });

  it('says an older wacli cannot, rather than reporting a revoke WhatsApp ignores', async () => {
    installed('0.29.0');
    const res = await request(app).post('/api/messages/delete').send(body);
    expect(res.status).toBe(501);
    expect(callsOf('messages revoke')).toHaveLength(0);
  });

  it.each([
    ['for me only', { ...body, forEveryone: false }],
    ['outside a group', { ...body, chat: DM }],
    ['a flag that is not a boolean', { ...body, asAdmin: 'yes' }],
  ])('refuses %s', async (_label, payload) => {
    const res = await request(app).post('/api/messages/delete').send(payload);
    expect(res.status).toBe(400);
    expect(callsOf('messages')).toHaveLength(0);
  });
});
