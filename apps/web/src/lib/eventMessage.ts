import type { UnifiedMessage } from '../types.ts';

/** A WhatsApp event or event invite, read back from the text wacli stores for it. */
export interface EventDetails {
  /** `Event`, `Canceled event`, `Event invite`, or an invite with its status. */
  kind: string;
  title: string;
  canceled: boolean;
  start: Date;
  end: Date | null;
  /** Place, description and join link, as WhatsApp included them. */
  details: string;
}

const HEADING = /^\[(Event|Canceled event|Event invite(?:, [a-z ]+)?)\] ?/;
const UTC_TIME = String.raw`(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ)`;
const START = new RegExp(`\\nStart ${UTC_TIME}(?=\\n|$)`);
const END = new RegExp(`^\\nEnd ${UTC_TIME}(?=\\n|$)`);

/**
 * wacli (0.31+) has no event type: an event is a text message that opens with
 * `[Event] title`, then `Start` and `End` in UTC, then the rest, a line each.
 * Null for anything not of that shape, which is then shown as the text it is.
 */
export function eventDetails(msg: UnifiedMessage): EventDetails | null {
  if (msg.mediaType || msg.revoked) return null;
  const text = msg.displayText || msg.text;
  const heading = HEADING.exec(text);
  const startLine = heading && START.exec(text);
  if (!heading || !startLine) return null;

  const start = new Date(startLine[1]);
  if (Number.isNaN(start.getTime())) return null;
  let rest = text.slice(startLine.index + startLine[0].length);
  const endLine = END.exec(rest);
  if (endLine) rest = rest.slice(endLine[0].length);
  const end = endLine ? new Date(endLine[1]) : null;

  return {
    kind: heading[1],
    title: text.slice(heading[0].length, startLine.index).trim(),
    canceled: heading[1] === 'Canceled event',
    start,
    end: end && !Number.isNaN(end.getTime()) ? end : null,
    details: rest.trim(),
  };
}

/** When it is, in this machine's time zone; the end keeps its date only when it is another day. */
export function eventWhen({ start, end }: Pick<EventDetails, 'start' | 'end'>): string {
  const from = start.toLocaleString([], { dateStyle: 'full', timeStyle: 'short' });
  if (!end) return from;
  const sameDay = start.toDateString() === end.toDateString();
  return `${from} – ${end.toLocaleString([], sameDay ? { timeStyle: 'short' } : { dateStyle: 'full', timeStyle: 'short' })}`;
}
