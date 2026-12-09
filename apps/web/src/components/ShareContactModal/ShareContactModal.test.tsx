import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ShareContactModal } from './ShareContactModal.tsx';
import { useAppStore } from '../../store/appStore.ts';
import type { SleepState, UnifiedChat } from '../../types.ts';

const getMode = vi.hoisted(() => vi.fn());
const getHealth = vi.hoisted(() => vi.fn());
const getSleep = vi.hoisted(() => vi.fn(async (): Promise<SleepState> => ({ sleeping: false, since: null })));
const getChats = vi.hoisted(() => vi.fn());
const sendContact = vi.hoisted(() => vi.fn());

vi.mock('../../api/client.ts', () => ({
  api: { getMode, getHealth, getSleep, getChats, sendContact },
  ApiClientError: class extends Error {},
}));

function chat(jid: string, name: string, kind: UnifiedChat['kind'] = 'dm'): UnifiedChat {
  return {
    jid,
    kind,
    name,
    lastMessageTs: null,
    lastMessage: null,
    lastMessageFromMe: false,
    archived: false,
    pinned: false,
    mutedUntil: 0,
    unread: false,
    unreadCount: 0,
  };
}

const RECIPIENT = chat('15550100001@s.whatsapp.net', 'Ada Lovelace');
const GRACE = chat('15550100003@s.whatsapp.net', 'Grace Hopper');
const CLUB = chat('120363000000000001@g.us', 'Analytical Engine Club', 'group');

function renderModal() {
  useAppStore.setState({ selectedChat: RECIPIENT, activeModal: 'share-contact' });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ShareContactModal />
    </QueryClientProvider>
  );
}

describe('ShareContactModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.removeItem('wacli_safe_mode');
    getMode.mockResolvedValue({ readOnly: false });
    getHealth.mockResolvedValue({ wacliInstalled: true, wacliWorking: true, processState: 'running', statusSummary: 'ok' });
    getChats.mockResolvedValue([GRACE, CLUB]);
    sendContact.mockResolvedValue({ sent: true, messageId: '3EB0CARD' });
  });

  afterEach(() => {
    useAppStore.setState({ selectedChat: null, activeModal: null });
    localStorage.removeItem('wacli_safe_mode');
  });

  it('fills the card from a one-to-one chat, shows it, and sends it to the open chat', async () => {
    const user = userEvent.setup();
    renderModal();
    await waitFor(() => expect(localStorage.getItem('wacli_safe_mode')).toBe('false'));

    // Groups have no number to put on a card.
    expect(await screen.findByText('Grace Hopper')).toBeInTheDocument();
    expect(screen.queryByText('Analytical Engine Club')).not.toBeInTheDocument();

    await user.click(screen.getByText('Grace Hopper'));
    await user.click(screen.getByRole('button', { name: 'SEND CARD' }));

    expect(sendContact).toHaveBeenCalledWith({
      to: RECIPIENT.jid,
      name: 'Grace Hopper',
      phones: ['+15550100003'],
      chatName: 'Ada Lovelace',
      confirm: true,
    });
  });

  it('will not send a number that is not one', async () => {
    const user = userEvent.setup();
    renderModal();
    await waitFor(() => expect(localStorage.getItem('wacli_safe_mode')).toBe('false'));

    await user.type(screen.getByLabelText('Name on the card'), 'Ada');
    await user.type(screen.getByLabelText('Phone (international)'), '+1 555');

    expect(screen.getByText(/7 to 15 digits/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'SEND CARD' })).toBeDisabled();
  });

  it('is disabled in safe mode', async () => {
    getMode.mockResolvedValue({ readOnly: true });
    renderModal();
    await waitFor(() => expect(localStorage.getItem('wacli_safe_mode')).toBe('true'));

    expect(screen.getByText(/Safe mode is on/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'SEND CARD' })).toBeDisabled();
  });
});
