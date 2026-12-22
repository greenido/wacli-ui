import { execWacli } from './commands.js';
import { logger } from '../logger.js';
import type { GroupMember, GroupMembers, GroupRole } from '../types.js';

/**
 * A group's members and the operator's own role in it.
 *
 * `groups participants list` (wacli 0.18+) reads the roster wacli last saved,
 * without connecting, so it runs beside the sync daemon. The snapshot can be
 * stale; `groups info` fetches it live and saves it again (see the route).
 *
 * A roster lists each member by phone JID or by LID, whichever WhatsApp used,
 * and the operator can be either. `contacts resolve` maps both ways from local
 * state, so one call names every member and gives the operator's LID too.
 */

interface RawParticipant {
  group_jid?: string;
  user_jid?: string;
  role?: string | null;
  label?: string | null;
  updated_at?: string | null;
}

interface RawResolved {
  input?: string;
  jid?: string;
  lid?: string;
  name?: string;
  resolved?: boolean;
}

interface RawAuthStatus {
  linked_jid?: string;
}

/** wacli resolves this many identities per call (see mentions.ts). */
const RESOLVE_BATCH = 200;

const ROLE_ORDER: Record<GroupRole, number> = { superadmin: 0, admin: 1, member: 2 };

/** The account's own phone JID and LID; it does not change while the app runs. */
let self: { phoneJid: string; lid: string | null } | null = null;

/** Test seam: the operator's identity is module state. */
export function resetGroupMemberCache(): void {
  self = null;
}

/** The user part of a JID, without device or domain: `1555…:3@s.whatsapp.net` → `1555…`. */
function userOf(jid: string): string {
  return jid.split('@')[0].split(':')[0];
}

function roleOf(raw: string | null | undefined): GroupRole {
  return raw === 'superadmin' || raw === 'admin' ? raw : 'member';
}

async function resolve(inputs: string[]): Promise<Map<string, RawResolved>> {
  const out = new Map<string, RawResolved>();
  for (let i = 0; i < inputs.length; i += RESOLVE_BATCH) {
    const batch = inputs.slice(i, i + RESOLVE_BATCH);
    const rows = await execWacli<RawResolved[] | null>(['contacts', 'resolve', ...batch], { lockRetryAttempts: 1 });
    for (const row of rows ?? []) {
      if (row.input && row.resolved) out.set(row.input, row);
    }
  }
  return out;
}

async function selfIdentity(): Promise<{ phoneJid: string; lid: string | null } | null> {
  if (self) return self;
  const status = await execWacli<RawAuthStatus>(['auth', 'status']);
  const phoneJid = status?.linked_jid ? `${userOf(status.linked_jid)}@s.whatsapp.net` : '';
  if (!phoneJid) return null;
  let lid: string | null = null;
  try {
    lid = (await resolve([phoneJid])).get(phoneJid)?.lid ?? null;
  } catch (err) {
    logger.debug('api', 'Could not resolve the account LID', { err });
  }
  self = { phoneJid, lid };
  return self;
}

export async function fetchGroupMembers(groupJid: string): Promise<GroupMembers> {
  const raw = await execWacli<RawParticipant[] | null>(['groups', 'participants', 'list', '--jid', groupJid]);
  const rows = (Array.isArray(raw) ? raw : []).filter((row) => typeof row.user_jid === 'string' && row.user_jid);

  const me = await selfIdentity().catch((err) => {
    logger.debug('api', 'Could not read the linked account', { err });
    return null;
  });
  const mine = new Set([me?.phoneJid, me?.lid].filter((jid): jid is string => Boolean(jid)).map(userOf));

  // Names are a nicety: a roster without them still answers who is an admin.
  let names = new Map<string, RawResolved>();
  try {
    names = await resolve(rows.map((row) => row.user_jid as string));
  } catch (err) {
    logger.debug('api', 'Could not resolve group member names', { err });
  }

  const members: GroupMember[] = rows.map((row) => {
    const jid = row.user_jid as string;
    const hit = names.get(jid);
    return {
      jid,
      phoneJid: hit?.jid && hit.jid !== jid ? hit.jid : jid.endsWith('@s.whatsapp.net') ? jid : null,
      name: hit?.name?.trim() || null,
      role: roleOf(row.role),
      label: row.label?.trim() || null,
      isSelf: mine.has(userOf(jid)),
    };
  });

  members.sort(
    (a, b) =>
      Number(b.isSelf) - Number(a.isSelf) ||
      ROLE_ORDER[a.role] - ROLE_ORDER[b.role] ||
      (a.name ?? '\uffff').localeCompare(b.name ?? '\uffff') ||
      a.jid.localeCompare(b.jid)
  );

  const snapshotAt =
    rows
      .map((row) => row.updated_at ?? '')
      .filter(Boolean)
      .sort()
      .at(-1) ?? null;

  return {
    groupJid,
    members,
    selfRole: members.find((m) => m.isSelf)?.role ?? null,
    snapshotAt,
  };
}
