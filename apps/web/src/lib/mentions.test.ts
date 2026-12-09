import { describe, it, expect } from 'vitest';
import { isSelfMention, jidUser, mentionLabel, mentionsKeptBy, splitMentions } from './mentions.ts';
import type { MessageMention } from '../types.ts';

// Invented LIDs and numbers; 555-01xx is reserved for fiction.
const ADA: MessageMention = {
  token: '100000000000001',
  jid: '100000000000001@lid',
  phoneJid: '15550100001@s.whatsapp.net',
  name: 'Ada Lovelace',
};

describe('mentions', () => {
  it('reads the user out of a JID with a device suffix', () => {
    expect(jidUser('15550100001:12@s.whatsapp.net')).toBe('15550100001');
    expect(jidUser(null)).toBe('');
  });

  it('splits text around resolved mentions only', () => {
    expect(splitMentions('hi @100000000000001 and @100000000000009', [ADA])).toEqual([
      { kind: 'text', text: 'hi ' },
      { kind: 'mention', text: '@100000000000001', mention: ADA },
      { kind: 'text', text: ' and @100000000000009' },
    ]);
  });

  it('labels a mention by name, then phone, then the digits', () => {
    expect(mentionLabel(ADA)).toBe('@Ada Lovelace');
    expect(mentionLabel({ ...ADA, name: null })).toBe('@+15550100001');
    expect(mentionLabel({ ...ADA, name: null, phoneJid: null })).toBe('@100000000000001');
  });

  it('knows a mention of this account', () => {
    expect(isSelfMention(ADA, '15550100001')).toBe(true);
    expect(isSelfMention(ADA, '15550100002')).toBe(false);
    expect(isSelfMention(ADA, null)).toBe(false);
  });

  it('keeps only the mentions still written into an edit', () => {
    expect(mentionsKeptBy('@100000000000001 at 10', [ADA])).toEqual([ADA]);
    expect(mentionsKeptBy('at 10', [ADA])).toEqual([]);
  });
});
