import { CalendarDays, CalendarX2 } from 'lucide-react';
import { eventWhen, type EventDetails } from '../../lib/eventMessage.ts';
import { detectTextDirection } from '../../lib/textDirection.ts';
import { LinkifiedText } from './LinkifiedText.tsx';

/** A WhatsApp event: what, when in local time, and whatever else came with it. */
export function EventCard({ event }: { event: EventDetails }) {
  const title = event.title || 'Untitled event';
  const Icon = event.canceled ? CalendarX2 : CalendarDays;

  return (
    <div className="p-2.5 rounded-md bg-mc-bg/80 border border-mc-border flex items-start gap-2.5 font-mono text-xs max-w-sm">
      <div className="w-8 h-8 rounded bg-mc-surface border border-mc-border flex items-center justify-center text-mc-accent shrink-0">
        <Icon size={16} aria-hidden="true" />
      </div>
      <div className="min-w-0 space-y-0.5 select-text">
        <div className={`text-[10px] ${event.canceled ? 'text-mc-danger' : 'text-mc-textMuted'}`}>{event.kind}</div>
        <div
          dir={detectTextDirection(title)}
          className={`text-[11px] text-mc-text font-semibold break-words text-start ${event.canceled ? 'line-through' : ''}`}
        >
          {title}
        </div>
        <div className="text-[10px] text-mc-text">
          <time dateTime={event.start.toISOString()}>{eventWhen(event)}</time>
        </div>
        {event.details && (
          <div
            dir={detectTextDirection(event.details)}
            className="text-[10px] text-mc-textMuted whitespace-pre-wrap break-words text-start"
          >
            <LinkifiedText text={event.details} />
          </div>
        )}
      </div>
    </div>
  );
}
