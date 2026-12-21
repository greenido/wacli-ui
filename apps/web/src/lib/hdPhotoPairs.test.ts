import { describe, it, expect } from 'vitest';
import { collapseHdPhotoPairs } from './hdPhotoPairs.ts';
import type { UnifiedMessage } from '../types.ts';

const ALICE = '15555550101@s.whatsapp.net';
const BOB = '15555550102@s.whatsapp.net';

function message(id: string, ts: string, over: Partial<UnifiedMessage> = {}): UnifiedMessage {
  return {
    chatJid: '120363000000000001@g.us',
    chatName: 'Test Group',
    msgId: id,
    senderJid: ALICE,
    senderName: 'Alice',
    ts,
    fromMe: false,
    text: '',
    displayText: '',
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
    ...over,
  };
}

const photo = (id: string, ts: string, caption: string | null, over: Partial<UnifiedMessage> = {}) =>
  message(id, ts, { mediaType: 'image', mediaCaption: caption, ...over });

const ids = (msgs: UnifiedMessage[]) => msgs.map((m) => m.msgId);

describe('collapseHdPhotoPairs', () => {
  it('keeps the first of a standard + HD pair sent seconds apart', () => {
    const thread = [
      photo('sd', '2026-11-28T10:00:00Z', 'At the beach'),
      photo('hd', '2026-11-28T10:00:02Z', 'At the beach'),
    ];
    expect(ids(collapseHdPhotoPairs(thread))).toEqual(['sd']);
  });

  it('pairs across another sender’s message landing in between', () => {
    const thread = [
      photo('sd', '2026-11-28T10:00:00Z', 'At the beach'),
      message('chat', '2026-11-28T10:00:01Z', { senderJid: BOB, text: 'nice' }),
      photo('hd', '2026-11-28T10:00:02Z', 'At the beach'),
    ];
    expect(ids(collapseHdPhotoPairs(thread))).toEqual(['sd', 'chat']);
  });

  it('leaves captionless photos alone: an album looks the same', () => {
    const thread = [
      photo('a1', '2026-11-28T10:00:00Z', null),
      photo('a2', '2026-11-28T10:00:01Z', null),
      photo('a3', '2026-11-28T10:00:01Z', null),
    ];
    const out = collapseHdPhotoPairs(thread);
    expect(out).toBe(thread);
  });

  it('does not pair different captions, senders, directions or a slow resend', () => {
    const thread = [
      photo('p1', '2026-11-28T10:00:00Z', 'One'),
      photo('p2', '2026-11-28T10:00:01Z', 'Two'),
      photo('p3', '2026-11-28T10:00:02Z', 'Two', { senderJid: BOB }),
      photo('p4', '2026-11-28T10:00:03Z', 'Two', { fromMe: true, senderJid: '' }),
      photo('p5', '2026-11-28T10:01:00Z', 'One'),
    ];
    expect(collapseHdPhotoPairs(thread)).toBe(thread);
  });

  it('pairs each photo once, so a third copy still shows', () => {
    const thread = [
      photo('sd', '2026-11-28T10:00:00Z', 'Same'),
      photo('hd', '2026-11-28T10:00:02Z', 'Same'),
      photo('again', '2026-11-28T10:00:04Z', 'Same'),
    ];
    expect(ids(collapseHdPhotoPairs(thread))).toEqual(['sd', 'again']);
  });

  it('never hides a pending send or pairs with a deleted photo', () => {
    const thread = [
      photo('gone', '2026-11-28T10:00:00Z', 'Same', { revoked: true }),
      photo('sd', '2026-11-28T10:00:01Z', 'Same'),
      photo('mine', '2026-11-28T10:00:02Z', 'Same', { deliveryStatus: 'pending' }),
    ];
    expect(collapseHdPhotoPairs(thread)).toBe(thread);
  });

  describe('with wacli 0.29’s HD link', () => {
    it('drops a linked captionless HD photo that the caption rule could not', () => {
      const thread = [
        photo('sd', '2026-11-28T10:00:00Z', null),
        photo('hd', '2026-11-28T10:00:02Z', null, { hdParentMsgId: 'sd' }),
      ];
      expect(ids(collapseHdPhotoPairs(thread))).toEqual(['sd']);
    });

    it('drops a linked HD video and GIF', () => {
      const thread = [
        message('v-sd', '2026-11-28T10:00:00Z', { mediaType: 'video' }),
        message('v-hd', '2026-11-28T10:00:03Z', { mediaType: 'video', hdParentMsgId: 'v-sd' }),
        message('g-sd', '2026-11-28T10:01:00Z', { mediaType: 'gif' }),
        message('g-hd', '2026-11-28T10:01:03Z', { mediaType: 'gif', hdParentMsgId: 'g-sd' }),
      ];
      expect(ids(collapseHdPhotoPairs(thread))).toEqual(['v-sd', 'g-sd']);
    });

    it('keeps an album of captionless photos that carry no link', () => {
      const thread = [
        photo('a1', '2026-11-28T10:00:00Z', null),
        photo('a2', '2026-11-28T10:00:01Z', null),
        photo('hd1', '2026-11-28T10:00:02Z', null, { hdParentMsgId: 'a1' }),
      ];
      expect(ids(collapseHdPhotoPairs(thread))).toEqual(['a1', 'a2']);
    });

    it('shows the HD copy while its standard copy is not loaded', () => {
      const thread = [photo('hd', '2026-11-28T10:00:02Z', null, { hdParentMsgId: 'older-page' })];
      expect(collapseHdPhotoPairs(thread)).toBe(thread);
    });

    it('folds the copies whatever order they arrive in', () => {
      const thread = [
        photo('hd', '2026-11-28T10:00:00Z', null, { hdParentMsgId: 'sd' }),
        photo('sd', '2026-11-28T10:00:00Z', null),
      ];
      expect(ids(collapseHdPhotoPairs(thread))).toEqual(['sd']);
    });

    it('does not let a linked pair’s standard copy pair again on caption', () => {
      const thread = [
        photo('sd', '2026-11-28T10:00:00Z', 'Same'),
        photo('hd', '2026-11-28T10:00:02Z', 'Same', { hdParentMsgId: 'sd' }),
        photo('again', '2026-11-28T10:00:04Z', 'Same'),
      ];
      expect(ids(collapseHdPhotoPairs(thread))).toEqual(['sd', 'again']);
    });

    it('never hides a deleted copy or a link to itself', () => {
      const thread = [
        photo('sd', '2026-11-28T10:00:00Z', null),
        photo('hd', '2026-11-28T10:00:02Z', null, { hdParentMsgId: 'sd', revoked: true }),
        photo('self', '2026-11-28T10:00:03Z', null, { hdParentMsgId: 'self' }),
      ];
      expect(collapseHdPhotoPairs(thread)).toBe(thread);
    });
  });
});
