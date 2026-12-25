import { describe, it, expect, beforeEach } from 'vitest';
import {
  NOTIFICATIONS_STORAGE_KEY,
  messageNotificationContent,
  notificationsEnabled,
  setNotificationsEnabled,
  shouldNotify,
} from './notifications.ts';
import type { UnifiedChat, UnifiedMessage } from '../types.ts';

function message(overrides: Partial<UnifiedMessage> = {}): UnifiedMessage {
  return {
    chatJid: 'alice@s.whatsapp.net',
    chatName: 'Alice',
    msgId: 'MSG-1',
    senderJid: 'alice@s.whatsapp.net',
    senderName: 'Alice',
    ts: '2026-09-01T11:00:00Z',
    fromMe: false,
    text: 'ping',
    displayText: 'ping',
    isForwarded: false,
    reactionToId: null,
    reactionEmoji: null,
    mediaType: null,
    mediaCaption: null,
    filename: null,
    mimeType: null,
    localPath: null,
    starred: false,
    bookmarked: false,
    edited: false,
    revoked: false,
    ...overrides,
  };
}

function chat(overrides: Partial<UnifiedChat> = {}): UnifiedChat {
  return {
    jid: 'alice@s.whatsapp.net',
    kind: 'dm',
    name: 'Alice',
    lastMessageTs: null,
    lastMessage: null,
    lastMessageFromMe: false,
    archived: false,
    pinned: false,
    mutedUntil: 0,
    unread: false,
    unreadCount: 0,
    ...overrides,
  };
}

/** The happy path every case below varies one field of. */
const ALLOWED = {
  msg: message(),
  chat: chat(),
  isViewingChat: false,
  documentVisible: true,
  enabled: true,
  supported: true,
  permission: 'granted' as NotificationPermission,
};

describe('shouldNotify', () => {
  it('notifies for an incoming message in a chat the operator is not watching', () => {
    expect(shouldNotify(ALLOWED)).toEqual({ show: true });
  });

  it('stays silent until the operator opts in', () => {
    expect(shouldNotify({ ...ALLOWED, enabled: false })).toEqual({ show: false, reason: 'disabled' });
  });

  it('stays silent without browser permission', () => {
    expect(shouldNotify({ ...ALLOWED, permission: 'default' })).toEqual({ show: false, reason: 'permission' });
    expect(shouldNotify({ ...ALLOWED, permission: 'denied' })).toEqual({ show: false, reason: 'permission' });
  });

  it('never notifies the operator about their own message', () => {
    expect(shouldNotify({ ...ALLOWED, msg: message({ fromMe: true }) })).toEqual({
      show: false,
      reason: 'own-message',
    });
  });

  it('ignores reactions, as every other surface in the app does', () => {
    expect(shouldNotify({ ...ALLOWED, msg: message({ reactionToId: 'MSG-0', reactionEmoji: '👍' }) })).toEqual({
      show: false,
      reason: 'reaction',
    });
  });

  it('respects a muted chat', () => {
    expect(shouldNotify({ ...ALLOWED, chat: chat({ mutedUntil: 1893456000 }) })).toEqual({
      show: false,
      reason: 'muted',
    });
  });

  // wacli stores "muted always" as -1, which a `> 0` test let through.
  it('respects a chat muted for always', () => {
    expect(shouldNotify({ ...ALLOWED, chat: chat({ mutedUntil: -1 }) })).toEqual({
      show: false,
      reason: 'muted',
    });
  });

  it('pings again once a timed mute has run out', () => {
    expect(shouldNotify({ ...ALLOWED, chat: chat({ mutedUntil: 1_000_000_000 }) })).toEqual({
      show: true,
    });
  });

  it('does not ping for a message the operator is watching land', () => {
    expect(shouldNotify({ ...ALLOWED, isViewingChat: true })).toEqual({
      show: false,
      reason: 'already-watching',
    });
  });

  it('still pings for the open chat when the window is in the background', () => {
    expect(shouldNotify({ ...ALLOWED, isViewingChat: true, documentVisible: false })).toEqual({ show: true });
  });

  it('notifies for a chat the rail has never listed', () => {
    expect(shouldNotify({ ...ALLOWED, chat: undefined })).toEqual({ show: true });
  });
});

describe('messageNotificationContent', () => {
  it('titles a direct message with the sender', () => {
    const content = messageNotificationContent(message());
    expect(content.title).toBe('Alice');
    expect(content.body).toBe('ping');
  });

  it('titles a group with the group and names the speaker in the body', () => {
    const content = messageNotificationContent(
      message({ chatJid: 'team@g.us', chatName: 'Ops Team', senderName: 'Bob' })
    );
    expect(content.title).toBe('Ops Team');
    expect(content.body).toBe('Bob: ping');
  });

  it('prefers the saved contact name over the name the sender chose', () => {
    const content = messageNotificationContent(message({ chatName: 'Ada Lovelace', senderName: 'ada_l' }));
    expect(content.title).toBe('Ada Lovelace');
  });

  it("uses the sender's WhatsApp name for an unsaved number, which wacli names by its digits", () => {
    const jid = '15550100001@s.whatsapp.net';
    for (const chatName of ['15550100001', jid, '']) {
      const unsaved = message({ chatJid: jid, senderJid: jid, chatName, senderName: 'Ada' });
      expect(messageNotificationContent(unsaved).title).toBe('Ada');
    }
  });

  it('falls back to the number only when there is no name at all', () => {
    const jid = '15550100001@s.whatsapp.net';
    const nameless = message({ chatJid: jid, senderJid: jid, chatName: '', senderName: '' });
    expect(messageNotificationContent(nameless).title).toBe('15550100001');
  });

  it("names a group's speaker by the saved name when there is one", () => {
    const inGroup = message({ chatJid: 'team@g.us', chatName: 'Ops Team', senderName: 'bobby' });
    expect(messageNotificationContent(inGroup, 'Bob Example').body).toBe('Bob Example: ping');
    // A rail row that is itself only a number is no better than the push name.
    expect(messageNotificationContent(inGroup, 'alice').body).toBe('bobby: ping');
  });

  it('describes media instead of showing an empty body', () => {
    const content = messageNotificationContent(
      message({ text: '', displayText: '', mediaType: 'audio' })
    );
    expect(content.body).toBe('\u{1F3A4} Voice message');
  });

  it('tags per message, so tabs share one notification but a new message gets its own banner', () => {
    expect(messageNotificationContent(message()).tag).toBe(messageNotificationContent(message()).tag);
    expect(messageNotificationContent(message({ msgId: 'MSG-2' })).tag).not.toBe(
      messageNotificationContent(message()).tag
    );
    expect(messageNotificationContent(message({ chatJid: 'bob@s.whatsapp.net' })).tag).not.toBe(
      messageNotificationContent(message()).tag
    );
  });
});

describe('the stored preference', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('defaults to off', () => {
    expect(notificationsEnabled()).toBe(false);
  });

  it('round-trips', () => {
    setNotificationsEnabled(true);
    expect(localStorage.getItem(NOTIFICATIONS_STORAGE_KEY)).toBe('true');
    expect(notificationsEnabled()).toBe(true);

    setNotificationsEnabled(false);
    expect(notificationsEnabled()).toBe(false);
  });
});
