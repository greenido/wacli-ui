import type { MessageLocation, UnifiedMessage } from '../types.ts';

/** A shared location, static or live. It has no file, whatever its media type suggests. */
export function isLocationMessage(msg: UnifiedMessage): boolean {
  return msg.mediaType === 'location' || msg.mediaType === 'live_location';
}

/** Five decimals is about a metre, finer than a phone's own fix. */
export function formatCoordinates({ latitude, longitude }: MessageLocation): string {
  return `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
}

/** Google Maps' documented cross-platform link. Nothing is fetched until it is clicked. */
export function mapsUrl({ latitude, longitude }: MessageLocation): string {
  const query = `${latitude.toFixed(6)},${longitude.toFixed(6)}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}
