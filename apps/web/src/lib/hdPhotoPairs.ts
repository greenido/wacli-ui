import type { UnifiedMessage } from '../types.ts';

/** How far apart the two halves of an HD photo send land, at most. */
const HD_PAIR_WINDOW_MS = 10_000;

/** The caption an image would be paired on, or null when it cannot pair. */
function pairCaption(msg: UnifiedMessage): string | null {
  if (msg.mediaType !== 'image' || msg.revoked || msg.deliveryStatus === 'pending') return null;
  return msg.mediaCaption?.trim() || null;
}

/** Media that WhatsApp can send twice, as a standard and an HD copy. */
const HD_MEDIA = new Set(['image', 'video', 'gif']);

/**
 * Drops the second copy of a photo or video sent in HD.
 *
 * A phone sending in HD sends the media twice: a standard-quality message and,
 * a second or two later, the HD upload as a message of its own that WhatsApp
 * ties to the first. Phones fold the two into one bubble.
 *
 * wacli 0.29+ passes that tie on (`hdParentMsgId`), so a linked copy is dropped
 * whenever its standard copy is in the same list, captioned or not.
 *
 * Older history has no link. There the pair is recognised by what it shares:
 * the same sender, an image each, the same caption, seconds apart. The caption
 * is required. An album is also captionless images from one sender a second
 * apart, and nothing else tells the two apart.
 *
 * The first message stays: it is the one replies and reactions point at.
 *
 * @param messages Oldest first, as the thread draws them.
 */
export function collapseHdPhotoPairs(messages: UnifiedMessage[]): UnifiedMessage[] {
  const present = new Set(messages.map((m) => m.msgId));
  const paired = new Set<string>();
  const kept: UnifiedMessage[] = [];

  for (const msg of messages) {
    if (isLinkedHdCopy(msg, present)) {
      // Its standard copy must not also pair with a later lookalike.
      paired.add(msg.hdParentMsgId!);
      continue;
    }
    const caption = pairCaption(msg);
    let isSecondCopy = false;
    if (caption) {
      const at = new Date(msg.ts).getTime();
      // Another sender's message can land between the two halves in a group.
      for (let j = kept.length - 1; j >= 0; j--) {
        const prev = kept[j];
        if (at - new Date(prev.ts).getTime() > HD_PAIR_WINDOW_MS) break;
        if (
          !paired.has(prev.msgId) &&
          pairCaption(prev) === caption &&
          prev.chatJid === msg.chatJid &&
          prev.fromMe === msg.fromMe &&
          prev.senderJid === msg.senderJid
        ) {
          paired.add(prev.msgId);
          isSecondCopy = true;
          break;
        }
      }
    }
    if (!isSecondCopy) kept.push(msg);
  }

  // Unchanged, the same array, so nothing downstream recomputes for nothing.
  return kept.length === messages.length ? messages : kept;
}

/**
 * An HD copy wacli linked to a standard copy that is also in the list. When
 * the standard copy is on a page not loaded yet, the HD copy shows until it is,
 * rather than the media vanishing.
 */
function isLinkedHdCopy(msg: UnifiedMessage, present: Set<string>): boolean {
  const parent = msg.hdParentMsgId;
  return (
    !!parent &&
    parent !== msg.msgId &&
    present.has(parent) &&
    HD_MEDIA.has(msg.mediaType ?? '') &&
    !msg.revoked &&
    msg.deliveryStatus !== 'pending'
  );
}
