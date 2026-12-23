import { describe, it, expect } from 'vitest';
import { messagePreviewText, normalizeMessage, normalizeWebhookMessage } from '../wacli/normalize.js';

const DM = '15550100001@s.whatsapp.net';
const PIN = { Latitude: 51.5007, Longitude: -0.1246, Name: ' Example Tower ', Address: '1 Example Street', IsLive: false };
const row = { ChatJID: DM, MsgID: 'LOC1', DisplayText: 'Sent location', MediaType: 'location' };
const event = { Chat: DM, ID: 'LOC1', Timestamp: '2026-12-23T10:00:00Z', FromMe: false };

describe('shared locations (wacli 0.30.2+)', () => {
  it('carries the place from a stored message', () => {
    const msg = normalizeMessage({ ...row, Location: PIN });
    expect(msg.location).toEqual({
      latitude: 51.5007,
      longitude: -0.1246,
      name: 'Example Tower',
      address: '1 Example Street',
      isLive: false,
    });
    expect(messagePreviewText(msg)).toBe('\u{1F4CD} Example Tower');
  });

  it('keeps zero coordinates, and claims nothing without usable ones', () => {
    expect(normalizeMessage({ ...row, Location: { Latitude: 0, Longitude: 0 } }).location).toMatchObject({
      latitude: 0,
      longitude: 0,
      name: '',
    });
    for (const Location of [undefined, null, {}, { Latitude: 91, Longitude: 0 }, { Latitude: 0, Longitude: NaN }]) {
      expect(normalizeMessage({ ...row, Location })).not.toHaveProperty('location');
    }
    expect(messagePreviewText(normalizeMessage(row))).toBe('\u{1F4CD} Location');
  });

  it('names the media type of a live event, which carries none', () => {
    expect(normalizeWebhookMessage({ ...event, Location: PIN })).toMatchObject({
      mediaType: 'location',
      location: { name: 'Example Tower' },
    });
    const live = normalizeWebhookMessage({ ...event, Location: { ...PIN, Name: '', IsLive: true } });
    expect(live.mediaType).toBe('live_location');
    expect(messagePreviewText(live)).toBe('\u{1F4CD} Live location');
    expect(normalizeWebhookMessage({ ...event, Text: 'hi' }).mediaType).toBeNull();
  });
});
