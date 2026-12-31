import { describe, it, expect, vi, afterEach } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { paintPendingSend } from './pendingSend.ts';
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

describe('paintPendingSend rail order', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('does not put an unpinned send above a pinned chat', () => {
    // The send makes its chat the newest in its group — but the fetched
    // order (and the next poll) keeps pinned chats above it, so painting it
    // first would just jump back down when the poll lands.
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-09-02T00:00:00Z'));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(['chats', '', 'all'], [
      chat({ jid: 'pinned@s.whatsapp.net', name: 'Pinned', pinned: true, lastMessageTs: '2026-08-01T10:00:00Z' }),
      chat({ jid: 'bob@s.whatsapp.net', name: 'Bob', lastMessageTs: '2026-09-01T09:00:00Z' }),
    ]);

    paintPendingSend(client, 'pending-1', { chatJid: 'bob@s.whatsapp.net', chatName: 'Bob', text: 'hi' });

    const rail = client.getQueryData<UnifiedChat[]>(['chats', '', 'all'])!;
    expect(rail.map((c) => c.jid)).toEqual(['pinned@s.whatsapp.net', 'bob@s.whatsapp.net']);
    expect(rail[1].lastMessageTs).toBe('2026-09-02T00:00:00.000Z');
    expect(rail[1].lastMessage).toBe('hi');
  });

  it('puts a send to a pinned chat at the top of the pinned group only', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-09-01T13:00:00Z'));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(['chats', '', 'all'], [
      chat({ jid: 'pinned-a@s.whatsapp.net', name: 'Pinned A', pinned: true, lastMessageTs: '2026-09-01T10:00:00Z' }),
      chat({ jid: 'pinned-b@s.whatsapp.net', name: 'Pinned B', pinned: true, lastMessageTs: '2026-09-01T09:00:00Z' }),
      chat({ jid: 'bob@s.whatsapp.net', name: 'Bob', lastMessageTs: '2026-09-01T12:00:00Z' }),
    ]);

    paintPendingSend(client, 'pending-1', {
      chatJid: 'pinned-b@s.whatsapp.net',
      chatName: 'Pinned B',
      text: 'hi',
    });

    const rail = client.getQueryData<UnifiedChat[]>(['chats', '', 'all'])!;
    expect(rail.map((c) => c.jid)).toEqual([
      'pinned-b@s.whatsapp.net',
      'pinned-a@s.whatsapp.net',
      'bob@s.whatsapp.net',
    ]);
  });
});
