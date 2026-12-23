import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { LocationCard } from './LocationCard.tsx';
import { messagePreviewText } from '../../lib/messagePreview.ts';
import type { UnifiedMessage } from '../../types.ts';

const PIN = { latitude: 51.5007, longitude: -0.1246, name: 'Example Tower', address: '1 Example Street', isLive: false };

function makeMessage(overrides: Partial<UnifiedMessage> = {}): UnifiedMessage {
  return { mediaType: 'location', displayText: 'Sent location', text: '', location: PIN, ...overrides } as UnifiedMessage;
}

describe('LocationCard', () => {
  it('names the place and links to it on a map', () => {
    render(<LocationCard msg={makeMessage()} />);

    expect(screen.getByText('Example Tower')).toBeInTheDocument();
    expect(screen.getByText('1 Example Street')).toBeInTheDocument();
    expect(screen.getByText('51.50070, -0.12460')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'Open Example Tower in Google Maps' });
    expect(link).toHaveAttribute('href', 'https://www.google.com/maps/search/?api=1&query=51.500700%2C-0.124600');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('says a live location is only the last stored position', () => {
    render(
      <LocationCard msg={makeMessage({ mediaType: 'live_location', location: { ...PIN, name: '', address: '', isLive: true } })} />
    );
    expect(screen.getByText('Live location')).toBeInTheDocument();
    expect(screen.getByText(/last stored position/)).toBeInTheDocument();
  });

  it('offers no link or download without coordinates (older wacli)', () => {
    render(<LocationCard msg={makeMessage({ location: undefined, mediaCaption: 'Example Cafe' })} />);
    expect(screen.getByText('Example Cafe')).toBeInTheDocument();
    expect(screen.getByText(/on your phone/)).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('previews as the place in the chat list', () => {
    expect(messagePreviewText(makeMessage())).toBe('\u{1F4CD} Example Tower');
    expect(messagePreviewText(makeMessage({ mediaType: 'live_location', location: undefined }))).toBe('\u{1F4CD} Live location');
  });
});
