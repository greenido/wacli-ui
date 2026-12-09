import { execWacli } from './commands.js';
import { wacliSupports } from './capabilities.js';
import { logger } from '../logger.js';
import type { MessageMention, UnifiedMessage } from '../types.js';

/**
 * Names for the @mentions in message text.
 *
 * A group mention arrives as `@` and the person's LID digits ("@2084…") and the
 * thread showed exactly that. `wacli contacts resolve` maps a LID (or a phone
 * number) to the person and their name from local state only, without the store
 * lock, so it runs alongside the sync daemon. One call resolves every token on a
 * page, and the answers are cached: a thread asks about the same few people
 * over and over.
 */

/** `@` then 7–16 digits, not glued to a word or another `@` before, nor more digits after. */
const TOKEN = /(?<![\w@])@(\d{7,16})(?!\d)/g;

/** How long an answer is trusted; names change rarely, a new LID mapping sometimes. */
export const MENTION_CACHE_TTL_MS = 60 * 60_000;
/** Bounded, oldest out first: a scroll through years of groups should not grow it forever. */
const MENTION_CACHE_MAX = 5_000;
/** wacli takes them all as arguments; past this a page is resolved in several calls. */
const RESOLVE_BATCH = 200;

interface RawResolved {
  input?: string;
  jid?: string;
  phone?: string;
  lid?: string;
  name?: string;
  resolved?: boolean;
}

interface CachedMention {
  at: number;
  mention: Omit<MessageMention, 'token'> | null;
}

const cache = new Map<string, CachedMention>();

export function resetMentionCache(): void {
  cache.clear();
}

/** The digits of every @mention in `text`, once each, in order. */
export function mentionTokens(text: string | null | undefined): string[] {
  if (!text) return [];
  return [...new Set([...text.matchAll(TOKEN)].map((m) => m[1]))];
}

function userOf(jid: string): string {
  return jid.split('@')[0].split(':')[0];
}

function cached(key: string): CachedMention | undefined {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < MENTION_CACHE_TTL_MS) return hit;
  if (hit) cache.delete(key);
  return undefined;
}

function remember(key: string, mention: CachedMention['mention']): void {
  cache.delete(key);
  cache.set(key, { at: Date.now(), mention });
  while (cache.size > MENTION_CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

/**
 * Asks wacli about each of `inputs` (JIDs, or bare digits for a phone number)
 * and caches the answer under that input, resolved or not.
 */
async function resolveInto(inputs: string[]): Promise<void> {
  for (let i = 0; i < inputs.length; i += RESOLVE_BATCH) {
    const batch = inputs.slice(i, i + RESOLVE_BATCH);
    const rows = await execWacli<RawResolved[] | null>(['contacts', 'resolve', ...batch], { lockRetryAttempts: 1 });
    const byInput = new Map((rows ?? []).map((row) => [row.input ?? '', row]));
    for (const input of batch) {
      const row = byInput.get(input);
      if (!row?.resolved) {
        remember(input, null);
        continue;
      }
      remember(input, {
        jid: input.includes('@') ? input : (row.jid ?? input),
        phoneJid: row.jid ?? null,
        name: row.name?.trim() || null,
      });
    }
  }
}

/**
 * The candidate JIDs for a token: the exact one when WhatsApp's own mention
 * list names it, otherwise a LID first (what groups use) and then the same
 * digits as a phone number.
 */
function candidates(token: string, mentionedJids: string[]): string[] {
  const exact = mentionedJids.find((jid) => userOf(jid) === token);
  return exact ? [exact] : [`${token}@lid`, token];
}

/**
 * Sets `mentions` on every message whose text @mentions someone wacli can name.
 * A failure leaves the messages as they were: the digits still read, just badly.
 */
export async function attachMentions(messages: UnifiedMessage[]): Promise<void> {
  const wanted = messages
    .map((msg) => ({
      msg,
      tokens: mentionTokens([msg.text, msg.mediaCaption].filter(Boolean).join('\n')),
    }))
    .filter((entry) => entry.tokens.length > 0);
  if (wanted.length === 0) return;
  if (!(await wacliSupports('mentionNames'))) return;

  try {
    // First pass: every token's first candidate. Second: the fallback for the
    // ones the first left unresolved.
    for (const pass of [0, 1]) {
      const missing = new Set<string>();
      for (const { msg, tokens } of wanted) {
        for (const token of tokens) {
          const options = candidates(token, msg.mentionedJids ?? []);
          if (options.slice(0, pass).some((key) => cached(key)?.mention)) continue;
          const key = options[pass];
          if (key && !cached(key)) missing.add(key);
        }
      }
      if (missing.size > 0) await resolveInto([...missing]);
    }
  } catch (err) {
    logger.debug('api', 'Could not resolve message mentions', { err });
    return;
  }

  for (const { msg, tokens } of wanted) {
    const mentions: MessageMention[] = [];
    for (const token of tokens) {
      const options = candidates(token, msg.mentionedJids ?? []);
      const hit = options.map((key) => cached(key)?.mention).find(Boolean);
      if (hit) {
        mentions.push({ token, ...hit });
      } else if (msg.mentionedJids?.includes(options[0])) {
        // WhatsApp says who it is even if wacli has no name: an edit still
        // needs the JID to keep the mention.
        mentions.push({ token, jid: options[0], phoneJid: null, name: null });
      }
    }
    if (mentions.length > 0) msg.mentions = mentions;
  }
}
