import { describe, it, expect } from 'vitest';
import { botPlaceholderLabel, collapseBotPlaceholders, isBotChat } from './botPlaceholders.ts';
import type { UnifiedMessage } from '../types.ts';

const BOT = '1000000000000001@bot';
const ADA = '15555550101@s.whatsapp.net';

function message(id: string, over: Partial<UnifiedMessage> = {}): UnifiedMessage {
  return {
    chatJid: BOT,
    chatName: 'Meta AI',
    msgId: id,
    senderJid: BOT,
    senderName: 'Meta AI',
    ts: '2026-12-01T10:00:00Z',
    fromMe: false,
    text: '',
    displayText: '(message)',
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

const mine = (id: string, over: Partial<UnifiedMessage> = {}) => message(id, { fromMe: true, senderJid: ADA, ...over });
const said = (id: string, text: string, over: Partial<UnifiedMessage> = {}) =>
  message(id, { text, displayText: text, ...over });

const summary = (msgs: UnifiedMessage[]) => msgs.map((m) => `${m.msgId}${m.placeholderRun ? `×${m.placeholderRun}` : ''}`);

describe('isBotChat', () => {
  it('recognises @bot JIDs only', () => {
    expect(isBotChat(BOT)).toBe(true);
    expect(isBotChat(ADA)).toBe(false);
    expect(isBotChat('120363000000000001@g.us')).toBe(false);
    expect(isBotChat(null)).toBe(false);
  });
});

describe('collapseBotPlaceholders', () => {
  it('folds a streamed reply into its first row, counting the parts', () => {
    const thread = [said('q', 'Track my flight', { fromMe: true }), message('r1'), message('r2'), message('r3')];
    expect(summary(collapseBotPlaceholders(BOT, thread))).toEqual(['q', 'r1×3']);
  });

  it('keeps runs from each side apart', () => {
    const thread = [mine('p1'), mine('p2'), message('r1'), message('r2'), mine('p3'), message('r3')];
    expect(summary(collapseBotPlaceholders(BOT, thread))).toEqual(['p1×2', 'r1×2', 'p3×1', 'r3×1']);
  });

  it('breaks a run at a message with content', () => {
    const thread = [message('r1'), said('t', 'Done'), message('r2')];
    expect(summary(collapseBotPlaceholders(BOT, thread))).toEqual(['r1×1', 't', 'r2×1']);
  });

  it('does not fold media, deletions or pending sends', () => {
    const thread = [
      message('doc', { mediaType: 'document' }),
      message('gone', { revoked: true }),
      mine('pending', { deliveryStatus: 'pending' }),
    ];
    expect(collapseBotPlaceholders(BOT, thread)).toBe(thread);
  });

  it('leaves other chats untouched, the same array', () => {
    const thread = [message('a', { chatJid: ADA }), message('b', { chatJid: ADA })];
    expect(collapseBotPlaceholders(ADA, thread)).toBe(thread);
  });

  it('returns the same array when a bot chat has nothing to fold', () => {
    const thread = [said('a', 'Hi'), said('b', 'Hello', { fromMe: true })];
    expect(collapseBotPlaceholders(BOT, thread)).toBe(thread);
  });

  it('does not mutate the input', () => {
    const thread = [message('r1'), message('r2')];
    collapseBotPlaceholders(BOT, thread);
    expect(thread[0].placeholderRun).toBeUndefined();
  });
});

describe('botPlaceholderLabel', () => {
  it('says whose message it is and how many parts it stands for', () => {
    expect(botPlaceholderLabel(message('r', { placeholderRun: 40 }))).toBe(
      'Bot reply — text not readable by wacli yet · 40 parts'
    );
    expect(botPlaceholderLabel(mine('p', { placeholderRun: 1 }))).toBe('Your message — text not readable by wacli yet');
  });
});
