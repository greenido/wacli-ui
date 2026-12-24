import type { GroupRole, UnifiedMessage } from '../types.ts';

/**
 * What can be done to a message that already exists: change it, or (wacli
 * 0.28+) read what it said before an edit, or ask the phone for the messages
 * just before it, or (0.29+) pin it, or see who it reached, or (0.31+) answer
 * a group message in a direct chat with whoever wrote it.
 */
export type MessageActionKind = 'edit' | 'delete' | 'forward' | 'history' | 'fill-gap' | 'pin' | 'receipts' | 'reply-privately';

/**
 * How long WhatsApp lets you edit a text after sending it (whatsmeow's
 * `EditWindow`). wacli refuses an older one itself; the console hides the
 * button rather than offering something that can only fail.
 */
export const EDIT_WINDOW_MS = 20 * 60 * 1000;

/**
 * How long "Delete for everyone" works for, about two and a half days. wacli
 * does not check it, and WhatsApp past it can accept the request and leave the
 * message on the other phone anyway, so the console stops offering it here.
 */
export const UNSEND_WINDOW_MS = 60 * 60 * 60 * 1000;

/** A timestamp ahead of this clock (the phone's clock is not ours) counts as just sent. */
function ageMs(msg: UnifiedMessage, nowMs: number): number {
  const sent = Date.parse(msg.ts);
  return Number.isNaN(sent) ? Infinity : Math.max(0, nowMs - sent);
}

/** A real message that is still there: not a reaction, a deletion, or one still on its way out. */
function isActionable(msg: UnifiedMessage): boolean {
  return !msg.revoked && !msg.reactionToId && msg.deliveryStatus !== 'pending' && Boolean(msg.msgId);
}

export function canEdit(msg: UnifiedMessage, nowMs: number = Date.now()): boolean {
  return (
    isActionable(msg) &&
    msg.fromMe &&
    !msg.mediaType &&
    Boolean((msg.text || msg.displayText).trim()) &&
    ageMs(msg, nowMs) < EDIT_WINDOW_MS
  );
}

/** Minutes of the edit window left, rounded up so "1" means "hurry", not "gone". */
export function editMinutesLeft(msg: UnifiedMessage, nowMs: number = Date.now()): number {
  return Math.max(0, Math.ceil((EDIT_WINDOW_MS - ageMs(msg, nowMs)) / 60_000));
}

export function canUnsend(msg: UnifiedMessage, nowMs: number = Date.now()): boolean {
  return isActionable(msg) && msg.fromMe && ageMs(msg, nowMs) < UNSEND_WINDOW_MS;
}

/**
 * Another member's group message, which a group admin can delete for everyone
 * (wacli 0.30+). WhatsApp has the same window for it as for your own.
 */
export function canAdminDelete(
  msg: UnifiedMessage,
  chatJid: string,
  selfRole: GroupRole | null | undefined,
  nowMs: number = Date.now()
): boolean {
  return (
    isActionable(msg) &&
    !msg.fromMe &&
    chatJid.endsWith('@g.us') &&
    (selfRole === 'admin' || selfRole === 'superadmin') &&
    ageMs(msg, nowMs) < UNSEND_WINDOW_MS
  );
}

export function canDeleteForMe(msg: UnifiedMessage): boolean {
  return isActionable(msg);
}

/**
 * A message the local store holds, which `history backfill --before` can
 * anchor on. A reaction is stored too, but is no point in a thread to fill
 * before, and a pending send has no WhatsApp id yet.
 */
export function canFillGapBefore(msg: UnifiedMessage): boolean {
  return Boolean(msg.msgId) && !msg.reactionToId && msg.deliveryStatus !== 'pending';
}

/**
 * WhatsApp pins messages only in direct and group chats; wacli refuses a
 * channel, a broadcast list or a status.
 */
const PINNABLE_CHAT = /@(?:s\.whatsapp\.net|lid|g\.us)$/;

export function canPin(msg: UnifiedMessage): boolean {
  return isActionable(msg) && PINNABLE_CHAT.test(msg.chatJid);
}

/**
 * Someone else's group message, which wacli 0.31+ can quote in a direct chat
 * with its author. wacli also needs the author's linked ID. It saves that only
 * from 0.31 on, only in groups that address members by it, and does not report
 * it, so a message without one is refused on send.
 */
export function canReplyPrivately(msg: UnifiedMessage): boolean {
  return (
    isActionable(msg) &&
    !msg.fromMe &&
    msg.chatJid.endsWith('@g.us') &&
    /@(?:s\.whatsapp\.net|lid)$/.test(msg.senderJid)
  );
}

/** One of your own sent messages, the only kind recipients report on. */
export function canShowReceipts(msg: UnifiedMessage): boolean {
  return isActionable(msg) && msg.fromMe;
}

/** The media `messages forward --caption` can recaption (wacli 0.29+). */
const CAPTIONED_MEDIA = new Set(['image', 'video', 'gif', 'document']);

export function canRecaptionForward(msg: UnifiedMessage): boolean {
  return CAPTIONED_MEDIA.has(msg.mediaType ?? '');
}

/** Text, or media wacli still has the keys for; anything else it refuses itself. */
export function canForward(msg: UnifiedMessage): boolean {
  return isActionable(msg) && (Boolean(msg.mediaType) || Boolean((msg.text || msg.displayText).trim()));
}
