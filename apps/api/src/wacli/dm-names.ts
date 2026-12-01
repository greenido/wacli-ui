import { execWacli } from './commands.js';
import { fetchRecentMessages } from './recent-messages.js';
import { logger } from '../logger.js';
import type { RawChat, RawContact, UnifiedMessage } from '../types.js';

/**
 * How long one contact lookup is trusted. Long enough that the rail's 30s poll
 * costs nothing, short enough that saving someone as a contact shows within
 * minutes.
 */
const CONTACT_TTL_MS = 5 * 60_000;

/** How many `contacts show` run at once on a cold cache. */
const LOOKUP_CONCURRENCY = 4;

/** true: the contact has a name; false: it has none; null: unknown (lookup failed). */
type Named = boolean | null;

const lookups = new Map<string, { named: Promise<Named>; expiresAt: number }>();

/** Test seam: the cache is module state, so suites must be able to clear it. */
export function resetDmNameCache(): void {
  lookups.clear();
}

function isDm(jid: string): boolean {
  return jid.endsWith('@s.whatsapp.net') || jid.endsWith('@lid');
}

async function lookUp(jid: string): Promise<Named> {
  try {
    const raw = await execWacli<RawContact>(['contacts', 'show', '--jid', jid]);
    // A record without its own JID is not one wacli would write: don't act on it.
    if (!raw || typeof raw !== 'object' || !raw.jid) return null;
    return Boolean((raw.alias ?? '').trim() || (raw.name ?? '').trim() || (raw.system_name ?? '').trim());
  } catch (err) {
    // wacli's answer for a number it has never synced a contact for.
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes('no rows in result set')) return false;
    logger.debug('api', 'Contact lookup failed; keeping wacli chat name', { err });
    return null;
  }
}

function contactIsNamed(jid: string): Promise<Named> {
  const hit = lookups.get(jid);
  if (hit && Date.now() < hit.expiresAt) return hit.named;

  const named = lookUp(jid);
  lookups.set(jid, { named, expiresAt: Date.now() + CONTACT_TTL_MS });
  return named;
}

/**
 * The names wacli stamped on messages the other side sent, per chat. Such a
 * name came from them (their contact entry or their own push name), so a chat
 * row carrying it is named after the right person.
 */
function namesTheySent(messages: UnifiedMessage[]): Map<string, Set<string>> {
  const names = new Map<string, Set<string>>();
  for (const msg of messages) {
    if (msg.fromMe || !msg.chatName) continue;
    let set = names.get(msg.chatJid);
    if (!set) names.set(msg.chatJid, (set = new Set()));
    set.add(msg.chatName);
  }
  return names;
}

/**
 * Which of these DMs are wearing the operator's own name, by JID.
 *
 * wacli names a DM after the contact when it has one, and otherwise after the
 * push name on the latest message. On a message the operator sent, that push
 * name is the operator's: write to a number that is not a contact and the chat
 * row, and the message itself, come back named after yourself. Dropping the
 * name lets `chatDisplayName` fall back to the phone number.
 *
 * A name is left alone when it was stamped on a message the other side sent,
 * or the contact table has a name for the JID. Only the rest cost a (cached)
 * `contacts show`, and any doubt keeps wacli's name.
 */
export async function selfNamedDms(
  entries: ReadonlyArray<{ jid: string; name?: string | null }>
): Promise<Set<string>> {
  const unnamed = new Set<string>();
  const candidates = entries.filter((entry) => isDm(entry.jid) && (entry.name ?? '').trim());
  if (candidates.length === 0) return unnamed;

  let theirs = new Map<string, Set<string>>();
  try {
    theirs = namesTheySent(await fetchRecentMessages());
  } catch {
    // Without the scan nothing is confirmed, so every candidate is looked up.
  }

  const unconfirmed = [
    ...new Set(candidates.filter((entry) => !theirs.get(entry.jid)?.has(entry.name as string)).map((e) => e.jid)),
  ];
  for (let i = 0; i < unconfirmed.length; i += LOOKUP_CONCURRENCY) {
    const batch = unconfirmed.slice(i, i + LOOKUP_CONCURRENCY);
    const verdicts = await Promise.all(batch.map(contactIsNamed));
    batch.forEach((jid, j) => {
      if (verdicts[j] === false) unnamed.add(jid);
    });
  }
  return unnamed;
}

/** The chat rows, with the name dropped from every DM wearing the operator's own name. */
export async function withoutSelfNamedDms(rows: RawChat[]): Promise<RawChat[]> {
  const unnamed = await selfNamedDms(rows);
  if (unnamed.size === 0) return rows;
  return rows.map((row) => (unnamed.has(row.jid) ? { ...row, name: '' } : row));
}
