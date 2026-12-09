import { execWacli } from './commands.js';
import type { WhatsAppList } from '../types.js';

/**
 * The operator's own WhatsApp Lists ("Close", "Travel"...), read with
 * `wacli labels list` and `labels show` (0.28+).
 *
 * Read only: wacli records Lists as it sees them change and cannot edit them,
 * so they are edited on the phone. Only custom Lists are returned. The
 * built-in ones (Unread, Favorites, Groups, Channels, Communities) carry no
 * chats of their own, because WhatsApp works their members out on the fly, and
 * the rail already has its own unread and group filters.
 *
 * One read is a `labels list` plus a `labels show` per List, so the answer is
 * cached briefly and simultaneous askers share one read. Lists change on the
 * phone, rarely, and the daemon records the change whenever it happens.
 */

export const LISTS_CACHE_TTL_MS = 60_000;

interface RawLabel {
  id?: string;
  name?: string;
  color?: number;
  type?: string;
  active?: boolean;
  deleted?: boolean;
}

interface RawAssociation {
  chat_jid?: string;
  message_id?: string;
}

/** WhatsApp prefixes its built-in names with a direction mark; nothing to show. */
function cleanName(name: string): string {
  return name.replace(/^[‎‏‪-‮⁦-⁩]+/, '').trim();
}

let cache: { at: number; lists: WhatsAppList[] } | null = null;
let inFlight: Promise<WhatsAppList[]> | null = null;

export function resetWhatsAppListsCache(): void {
  cache = null;
  inFlight = null;
}

async function read(): Promise<WhatsAppList[]> {
  const listed = await execWacli<{ labels?: RawLabel[] | null }>(['labels', 'list']);
  const custom = (listed?.labels ?? []).filter(
    (label) => label.type === 'CUSTOM' && label.active !== false && !label.deleted && typeof label.id === 'string'
  );

  const lists: WhatsAppList[] = [];
  for (const label of custom) {
    const shown = await execWacli<{ associations?: RawAssociation[] | null }>(['labels', 'show', '--id', label.id!]);
    // Chats only: a List can hold single messages too, which the rail does not show.
    const chatJids = [
      ...new Set(
        (shown?.associations ?? [])
          .filter((a) => !a.message_id && typeof a.chat_jid === 'string' && a.chat_jid)
          .map((a) => a.chat_jid!)
      ),
    ];
    lists.push({
      id: label.id!,
      name: cleanName(label.name ?? '') || `List ${label.id}`,
      color: typeof label.color === 'number' ? label.color : 0,
      chatJids,
    });
  }
  return lists;
}

export async function fetchWhatsAppLists(options: { fresh?: boolean } = {}): Promise<WhatsAppList[]> {
  if (!options.fresh && cache && Date.now() - cache.at < LISTS_CACHE_TTL_MS) return cache.lists;
  if (inFlight) return inFlight;
  inFlight = read()
    .then((lists) => {
      cache = { at: Date.now(), lists };
      return lists;
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}
