import { ExternalLink, MapPin } from 'lucide-react';
import { formatCoordinates, mapsUrl } from '../../lib/location.ts';
import { detectTextDirection } from '../../lib/textDirection.ts';
import type { UnifiedMessage } from '../../types.ts';

/**
 * A shared location: what it is called, where it is, and a way to open it. No
 * map preview, because drawing one would tell a map service where the
 * operator's contacts are every time the thread is opened.
 */
export function LocationCard({ msg }: { msg: UnifiedMessage }) {
  const { location } = msg;
  const isLive = location?.isLive ?? msg.mediaType === 'live_location';
  const kind = isLive ? 'Live location' : 'Location';
  const title = location?.name || (msg.mediaCaption ?? '').trim() || kind;
  const address = location?.address;

  return (
    <div className="mb-2 p-2.5 rounded-md bg-mc-bg/80 border border-mc-border flex items-center justify-between gap-3 font-mono text-xs max-w-sm">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-8 h-8 rounded bg-mc-surface border border-mc-border flex items-center justify-center text-mc-accent shrink-0">
          <MapPin size={16} aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <div
            dir={detectTextDirection(title)}
            className="text-mc-text font-semibold break-words text-[11px] text-start select-text"
          >
            {title}
          </div>
          {address && address !== title && (
            <div
              dir={detectTextDirection(address)}
              className="text-[10px] text-mc-textMuted break-words text-start select-text"
            >
              {address}
            </div>
          )}
          <div className="text-[10px] text-mc-textMuted select-text">
            {location ? formatCoordinates(location) : 'Open it on your phone to see where'}
          </div>
          {isLive && location && (
            <div className="text-[10px] text-mc-textMuted">Live location, last stored position</div>
          )}
        </div>
      </div>

      {location && (
        <a
          href={mapsUrl(location)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Open ${title} in Google Maps`}
          title="Open in Google Maps"
          className="flex items-center gap-1 px-2.5 py-1 rounded bg-mc-surface hover:bg-mc-surfaceHover border border-mc-border text-mc-accent text-[11px] font-bold transition-colors shrink-0"
        >
          <ExternalLink size={12} aria-hidden="true" />
          <span>MAP</span>
        </a>
      )}
    </div>
  );
}
