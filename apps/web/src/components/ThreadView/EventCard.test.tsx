import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { EventCard } from './EventCard.tsx';
import { eventDetails, eventWhen } from '../../lib/eventMessage.ts';
import { formatTranscript } from '../../lib/conversationExport.ts';
import { messagePreviewText } from '../../lib/messagePreview.ts';
import type { ConversationExport, UnifiedMessage } from '../../types.ts';

const TEXT = [
  '[Event] Engine demo',
  'Start 2026-12-28T17:00:00Z',
  'End 2026-12-28T18:30:00Z',
  'Example Hall, 1 Example Street',
  'https://call.example.com/abc',
].join('\n');

function message(text: string, overrides: Partial<UnifiedMessage> = {}): UnifiedMessage {
  return { text, displayText: text, mediaType: null, revoked: false, ...overrides } as UnifiedMessage;
}

describe('eventDetails', () => {
  it('reads back what wacli wrote', () => {
    expect(eventDetails(message(TEXT))).toEqual({
      kind: 'Event',
      title: 'Engine demo',
      canceled: false,
      start: new Date('2026-12-28T17:00:00Z'),
      end: new Date('2026-12-28T18:30:00Z'),
      details: 'Example Hall, 1 Example Street\nhttps://call.example.com/abc',
    });
  });

  it('manages with a start alone, and with no title', () => {
    expect(eventDetails(message('[Event]\nStart 2026-12-28T17:00:00Z'))).toMatchObject({ title: '', end: null, details: '' });
  });

  it('keeps the status of an invite', () => {
    const invite = message('[Event invite, left event] Demo\nStart 2026-12-28T17:00:00Z');
    expect(eventDetails(invite)).toMatchObject({ kind: 'Event invite, left event', title: 'Demo' });
  });

  it('leaves anything else as text', () => {
    expect(eventDetails(message('[Event] is what I typed'))).toBeNull();
    expect(eventDetails(message('Start 2026-12-28T17:00:00Z'))).toBeNull();
    expect(eventDetails(message('[Event] x\nStart 2026-99-99T17:00:00Z'))).toBeNull();
    expect(eventDetails(message(TEXT, { revoked: true }))).toBeNull();
    expect(eventDetails(message(TEXT, { mediaType: 'image' }))).toBeNull();
  });
});

describe('eventWhen', () => {
  it('repeats the date only when it ends on another day', () => {
    const start = new Date(2026, 11, 28, 17, 0);
    expect(eventWhen({ start, end: new Date(2026, 11, 28, 18, 30) }).match(/2026/g)).toHaveLength(1);
    expect(eventWhen({ start, end: new Date(2026, 11, 29, 18, 30) }).match(/2026/g)).toHaveLength(2);
    expect(eventWhen({ start, end: null })).not.toContain('–');
  });
});

describe('EventCard', () => {
  it('shows the time locally and the join link as a link', () => {
    const event = eventDetails(message(TEXT))!;
    render(<EventCard event={event} />);
    expect(screen.getByText('Engine demo')).toBeInTheDocument();
    expect(screen.getByText(eventWhen(event))).toHaveAttribute('datetime', '2026-12-28T17:00:00.000Z');
    expect(screen.queryByText(/T17:00:00Z/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'https://call.example.com/abc' })).toBeInTheDocument();
  });

  it('says so when it is canceled', () => {
    render(<EventCard event={eventDetails(message(TEXT.replace('[Event]', '[Canceled event]')))!} />);
    expect(screen.getByText('Canceled event')).toBeInTheDocument();
  });

  it('previews as its title, but exports whole', () => {
    expect(messagePreviewText(message(TEXT))).toBe('\u{1F4C5} Engine demo');
    expect(messagePreviewText(message('[Event] is what I typed'))).toBe('[Event] is what I typed');
    const transcript = formatTranscript({
      chatName: 'Ada', chatJid: 'x', exportedAt: '', count: 1, truncated: false,
      messages: [message(TEXT, { ts: '2026-12-24T10:00:00Z', senderName: 'Ada', senderJid: 'x' })],
    } as unknown as ConversationExport);
    expect(transcript).toContain('Start 2026-12-28T17:00:00Z');
  });
});
