import type { MessageMention, UnifiedMessage } from '../types.ts';

/** The user part of a JID: `15550100001` from `15550100001:3@s.whatsapp.net`. */
export function jidUser(jid: string | null | undefined): string {
  return (jid ?? '').split('@')[0].split(':')[0];
}

export type MentionPart = { kind: 'text'; text: string } | { kind: 'mention'; text: string; mention: MessageMention };

/** Same rule as the API's: `@` and 7–16 digits, not inside a word. */
const TOKEN = /(?<![\w@])@(\d{7,16})(?!\d)/g;

/**
 * Splits text around the @mentions the server could resolve. A token with no
 * resolved mention stays text, digits and all.
 */
export function splitMentions(text: string, mentions: MessageMention[] | undefined): MentionPart[] {
  if (!mentions?.length) return [{ kind: 'text', text }];
  const byToken = new Map(mentions.map((m) => [m.token, m]));
  const parts: MentionPart[] = [];
  let last = 0;
  for (const match of text.matchAll(TOKEN)) {
    const mention = byToken.get(match[1]);
    if (!mention || match.index === undefined) continue;
    if (match.index > last) parts.push({ kind: 'text', text: text.slice(last, match.index) });
    parts.push({ kind: 'mention', text: match[0], mention });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push({ kind: 'text', text: text.slice(last) });
  return parts;
}

/** Whether `mention` names the account this console runs as. */
export function isSelfMention(mention: MessageMention, selfUser: string | null): boolean {
  if (!selfUser) return false;
  return jidUser(mention.phoneJid) === selfUser || jidUser(mention.jid) === selfUser;
}

/** Whether someone else's message @mentions this account. */
export function mentionsSelf(msg: UnifiedMessage, selfUser: string | null): boolean {
  return !msg.fromMe && Boolean(msg.mentions?.some((m) => isSelfMention(m, selfUser)));
}

/** What a mention reads as: the name, else the phone number, else the digits as written. */
export function mentionLabel(mention: MessageMention): string {
  if (mention.name) return `@${mention.name}`;
  const phone = jidUser(mention.phoneJid);
  return phone ? `@+${phone}` : `@${mention.token}`;
}

/**
 * The JIDs an edit should keep mentioning: those whose `@token` is still in
 * the new text. wacli drops a message's mentions on edit unless named again.
 */
export function mentionsKeptBy(draft: string, mentions: MessageMention[] | undefined): MessageMention[] {
  if (!mentions?.length) return [];
  const tokens = new Set([...draft.matchAll(TOKEN)].map((m) => m[1]));
  return mentions.filter((m) => tokens.has(m.token));
}
