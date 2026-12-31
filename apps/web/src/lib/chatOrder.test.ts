import { describe, it, expect } from 'vitest';
import { compareChats, sortChats } from './chatOrder.ts';
import type { UnifiedChat } from '../types.ts';

function chat(overrides: Partial<UnifiedChat> = {}): UnifiedChat {
  return {
    jid: 'alice@s.whatsapp.net',
    kind: 'dm',
    name: 'Alice',
    lastMessageTs: '2026-09-01T10:00:00Z',
    lastMessage: 'earlier line',
    lastMessageFromMe: false,
    archived: false,
    pinned: false,
    mutedUntil: 0,
    unread: false,
    unreadCount: 0,
    ...overrides,
  };
}

describe('sortChats', () => {
  it('keeps a pinned chat above a newer unpinned one', () => {
    // The fetched order wacli hands the rail: pinned first, however old.
    const pinned = chat({ jid: 'pinned@s.whatsapp.net', pinned: true, lastMessageTs: '2026-08-01T10:00:00Z' });
    const busy = chat({ jid: 'busy@s.whatsapp.net', lastMessageTs: '2026-09-01T10:00:00Z' });
    expect(sortChats([busy, pinned]).map((c) => c.jid)).toEqual([
      'pinned@s.whatsapp.net',
      'busy@s.whatsapp.net',
    ]);
  });

  it('orders each group by its newest message', () => {
    const pinnedNew = chat({ jid: 'p-new@s.whatsapp.net', pinned: true, lastMessageTs: '2026-09-01T11:00:00Z' });
    const pinnedOld = chat({ jid: 'p-old@s.whatsapp.net', pinned: true, lastMessageTs: '2026-09-01T09:00:00Z' });
    const plainNew = chat({ jid: 'u-new@s.whatsapp.net', lastMessageTs: '2026-09-01T12:00:00Z' });
    const plainOld = chat({ jid: 'u-old@s.whatsapp.net', lastMessageTs: '2026-09-01T08:00:00Z' });
    expect(sortChats([plainOld, pinnedOld, plainNew, pinnedNew]).map((c) => c.jid)).toEqual([
      'p-new@s.whatsapp.net',
      'p-old@s.whatsapp.net',
      'u-new@s.whatsapp.net',
      'u-old@s.whatsapp.net',
    ]);
  });

  it('puts a chat with no message yet behind the ones that have messaged', () => {
    const silent = chat({ jid: 'silent@s.whatsapp.net', pinned: true, lastMessageTs: null });
    const spoken = chat({ jid: 'spoken@s.whatsapp.net', pinned: true, lastMessageTs: '2026-09-01T10:00:00Z' });
    expect(sortChats([silent, spoken]).map((c) => c.jid)).toEqual([
      'spoken@s.whatsapp.net',
      'silent@s.whatsapp.net',
    ]);
  });

  it('leaves the list it was given alone', () => {
    const before = [
      chat({ jid: 'busy@s.whatsapp.net', lastMessageTs: '2026-09-01T10:00:00Z' }),
      chat({ jid: 'pinned@s.whatsapp.net', pinned: true, lastMessageTs: '2026-08-01T10:00:00Z' }),
    ];
    const sorted = sortChats(before);
    expect(before.map((c) => c.jid)).toEqual(['busy@s.whatsapp.net', 'pinned@s.whatsapp.net']);
    expect(sorted.map((c) => c.jid)).toEqual(['pinned@s.whatsapp.net', 'busy@s.whatsapp.net']);
  });

  it('ranks a pinned chat ahead of an unpinned one in the comparator itself', () => {
    const pinned = chat({ pinned: true, lastMessageTs: '2026-08-01T10:00:00Z' });
    const busy = chat({ lastMessageTs: '2026-09-01T10:00:00Z' });
    expect(compareChats(pinned, busy)).toBeLessThan(0);
    expect(compareChats(busy, pinned)).toBeGreaterThan(0);
  });
});
