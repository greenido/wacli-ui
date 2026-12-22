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

/** How far from a readable reply an empty row can still be its status signal. */
const STATUS_WINDOW_MS = 5 * 60_000;

/**
 * The empty rows that are only the bot's status signals ("working",
 * "responding") around a reply we can read.
 *
 * WhatsApp sends these around every Meta AI answer and wacli stores each as an
 * empty row. A reply wacli could not read left the very same rows, so on its
 * own a row does not say which it is. It is taken for a signal only when a bot
 * reply with content sits within the window, with none of your messages in
 * between: an answer to one prompt says nothing about the prompt before it.
 *
 * The window matters for old history. There a readable prompt can be followed
 * by days of lost replies, which must keep their label.
 */
function statusSignals(messages: UnifiedMessage[]): Set<UnifiedMessage> {
  const signals = new Set<UnifiedMessage>();

  const scan = (ordered: UnifiedMessage[]) => {
    let replyAt: number | null = null;
    for (const msg of ordered) {
      const at = new Date(msg.ts).getTime();
      if (!isEmptyPlaceholder(msg)) {
        replyAt = msg.fromMe || msg.revoked ? null : at;
      } else if (replyAt !== null && Math.abs(at - replyAt) <= STATUS_WINDOW_MS) {
        signals.add(msg);
      }
    }
  };

  scan(messages);
  scan([...messages].reverse());
  return signals;
}

/**
 * Hides a bot's status signals and folds each remaining run of empty
 * "(message)" rows in its chat into one row.
 *
 * Since 0.30 wacli reads what Meta AI answers, so the empty rows next to an
 * answer carry nothing and are dropped. Before that it could not
 * (openclaw/wacli#591), and one reply was stored as dozens of identical empty
 * rows. Their text is gone for good, so the thread shows one row per run, which
 * says how many it stands for.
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

  const signals = statusSignals(messages);
  const kept: UnifiedMessage[] = [];
  for (const msg of messages) {
    if (signals.has(msg)) continue;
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
