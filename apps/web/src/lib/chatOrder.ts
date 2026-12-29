import type { UnifiedChat } from '../types.ts';

/**
 * The rail's order, as wacli lists it: pinned chats first, and within each
 * group the most recent message first.
 *
 * A fetched list already arrives in that order, and the render preserves it.
 * Every place that patches the cached list in place — a live message, a
 * pending send, an optimistic pin — has to re-apply the same order, or it
 * disagrees with the next fetch: sorting by recency alone drops the pinned
 * chats down the rail on every incoming message, and the following poll
 * lifts them back, so the rail visibly jumps every few seconds.
 */
export function compareChats(a: UnifiedChat, b: UnifiedChat): number {
  if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
  const tsA = a.lastMessageTs ? new Date(a.lastMessageTs).getTime() : 0;
  const tsB = b.lastMessageTs ? new Date(b.lastMessageTs).getTime() : 0;
  return tsB - tsA;
}

/** A copy of `chats` in rail order; the input is left as it was. */
export function sortChats(chats: UnifiedChat[]): UnifiedChat[] {
  return [...chats].sort(compareChats);
}
