import type { UnifiedMessage } from '../types.ts';

/** A chat with one of WhatsApp's AI bots (Meta AI and friends). */
export function isBotChat(jid: string | null | undefined): boolean {
  return Boolean(jid?.endsWith('@bot'));
}

/**
 * A row wacli stored without any content: no text, no media, nothing but its
 * own "(message)" placeholder.
 */
function isEmptyPlaceholder(msg: UnifiedMessage): boolean {
  return (
    msg.displayText === '(message)' &&
    !msg.text.trim() &&
    !msg.mediaType &&
    !msg.revoked &&
    !msg.reactionToId &&
    msg.deliveryStatus !== 'pending'
  );
}

/**
 * Folds each run of empty "(message)" rows in a bot chat into one row.
 *
 * wacli 0.26 cannot read the payloads Meta AI answers with (rich responses),
 * and it stores every streamed chunk of an answer as a message of its own, so
 * one reply arrived as dozens of identical empty bubbles. Upstream fix:
 * openclaw/wacli#582 (issue #591). Until it ships, and for the rows already
 * stored without text, the thread shows one row per run, which says how many it
 * stands for.
 *
 * A run is consecutive placeholders from the same side. The first row stays:
 * it is the one the bot's later chunks edit and its reactions point at.
 *
 * @param messages Oldest first, as the thread draws them.
 */
export function collapseBotPlaceholders(
  chatJid: string | null | undefined,
  messages: UnifiedMessage[]
): UnifiedMessage[] {
  if (!isBotChat(chatJid)) return messages;

  if (!messages.some(isEmptyPlaceholder)) return messages;

  const kept: UnifiedMessage[] = [];
  for (const msg of messages) {
    if (!isEmptyPlaceholder(msg)) {
      kept.push(msg);
      continue;
    }
    const prev = kept[kept.length - 1];
    if (prev?.placeholderRun && prev.fromMe === msg.fromMe) {
      kept[kept.length - 1] = { ...prev, placeholderRun: prev.placeholderRun + 1 };
    } else {
      kept.push({ ...msg, placeholderRun: 1 });
    }
  }
  return kept;
}

/** What a folded placeholder row says in place of "(message)". */
export function botPlaceholderLabel(msg: UnifiedMessage): string {
  const who = msg.fromMe ? 'Your message' : 'Bot reply';
  const parts = (msg.placeholderRun ?? 1) > 1 ? ` · ${msg.placeholderRun} parts` : '';
  return `${who} — text not readable by wacli yet${parts}`;
}
