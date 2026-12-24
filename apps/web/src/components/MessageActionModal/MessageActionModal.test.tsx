import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MessageActionModal } from './MessageActionModal.tsx';
import { useAppStore } from '../../store/appStore.ts';
import type { MessageActionKind } from '../../lib/messageActions.ts';
import type { SleepState, UnifiedChat, UnifiedMessage } from '../../types.ts';

const getMode = vi.hoisted(() => vi.fn());
const getHealth = vi.hoisted(() => vi.fn());
const getSleep = vi.hoisted(() => vi.fn(async (): Promise<SleepState> => ({ sleeping: false, since: null })));
const getChats = vi.hoisted(() => vi.fn());
const editMessage = vi.hoisted(() => vi.fn());
const deleteMessage = vi.hoisted(() => vi.fn());
const forwardMessage = vi.hoisted(() => vi.fn());
const getMessageEdits = vi.hoisted(() => vi.fn());
const backfillHistory = vi.hoisted(() => vi.fn());
const pinMessage = vi.hoisted(() => vi.fn());
const getMessage = vi.hoisted(() => vi.fn());
const sendText = vi.hoisted(() => vi.fn());
const getGroupMembers = vi.hoisted(() => vi.fn());

vi.mock('../../api/client.ts', () => ({
  api: {
    getMode,
    getHealth,
    getSleep,
    getChats,
    editMessage,
    deleteMessage,
    forwardMessage,
    getMessageEdits,
    backfillHistory,
    pinMessage,
    getMessage,
    getGroupMembers,
    sendText,
  },
  ApiClientError: class extends Error {},
}));

const ADA = '15550100001@s.whatsapp.net';
const CHARLES: UnifiedChat = {
  jid: '15550100002@s.whatsapp.net',
  kind: 'dm',
  name: 'Charles Babbage',
  lastMessageTs: null,
  lastMessage: null,
  lastMessageFromMe: false,
  archived: false,
  pinned: false,
  mutedUntil: 0,
  unread: false,
  unreadCount: 0,
};

function msg(overrides: Partial<UnifiedMessage> = {}): UnifiedMessage {
  return {
    chatJid: ADA,
    chatName: 'Ada Lovelace',
    msgId: 'MSG000001',
    senderJid: '15550100000@s.whatsapp.net',
    senderName: 'Me',
    ts: new Date(Date.now() - 5 * 60_000).toISOString(),
    fromMe: true,
    text: 'see you at 9',
    displayText: 'see you at 9',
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
    deliveryStatus: 'read',
    ...overrides,
  };
}

function open(kind: MessageActionKind, message: UnifiedMessage = msg(), chatJid: string = ADA) {
  useAppStore.getState().openMessageAction({ kind, msg: message, chatJid, chatName: 'Ada Lovelace' });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MessageActionModal />
    </QueryClientProvider>
  );
}

/** Live mode, as the server has confirmed it. */
async function live() {
  await waitFor(() => expect(localStorage.getItem('wacli_safe_mode')).toBe('false'));
}

describe('MessageActionModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.removeItem('wacli_safe_mode');
    getMode.mockResolvedValue({ readOnly: false });
    getHealth.mockResolvedValue({ wacliInstalled: true, wacliWorking: true, processState: 'running', statusSummary: 'ok' });
    getChats.mockResolvedValue([CHARLES]);
    editMessage.mockResolvedValue({ edited: true });
    deleteMessage.mockResolvedValue({ deleted: true });
    forwardMessage.mockResolvedValue({ forwarded: true, to: CHARLES.jid, messageId: 'MSG000099' });
    pinMessage.mockResolvedValue({ pinned: true, duration: '7d' });
  });

  afterEach(() => {
    useAppStore.getState().openMessageAction(null);
    localStorage.removeItem('wacli_safe_mode');
  });

  describe('edit', () => {
    it('shows the text as it stands, and saves only a real change', async () => {
      const user = userEvent.setup();
      open('edit');
      await live();

      const save = screen.getByRole('button', { name: 'SAVE EDIT' });
      expect(save).toBeDisabled();
      expect(screen.getByText(/min left to edit/)).toBeInTheDocument();

      const box = screen.getByRole('textbox');
      await user.clear(box);
      await user.type(box, 'see you at 10');
      await user.click(save);

      expect(editMessage).toHaveBeenCalledWith({
        chat: ADA,
        id: 'MSG000001',
        message: 'see you at 10',
        chatName: 'Ada Lovelace',
        confirm: true,
      });
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    });

    it('says when the window has passed, and will not save', async () => {
      const user = userEvent.setup();
      open('edit', msg({ ts: new Date(Date.now() - 30 * 60_000).toISOString() }));
      await live();

      await user.type(screen.getByRole('textbox'), '!');

      expect(screen.getByText(/only allows edits for 20 minutes/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'SAVE EDIT' })).toBeDisabled();
    });

    it('keeps the dialog open with the reason when WhatsApp refuses', async () => {
      const user = userEvent.setup();
      editMessage.mockRejectedValue(new Error("older than WhatsApp's 20m0s edit window"));
      open('edit');
      await live();

      await user.type(screen.getByRole('textbox'), '!');
      await user.click(screen.getByRole('button', { name: 'SAVE EDIT' }));

      expect(await screen.findByText(/edit window/)).toBeInTheDocument();
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });
  });

  describe('delete', () => {
    it('offers both on your own recent message', async () => {
      const user = userEvent.setup();
      open('delete');
      await live();

      await user.click(screen.getByRole('button', { name: 'DELETE FOR EVERYONE' }));

      expect(deleteMessage).toHaveBeenCalledWith(
        expect.objectContaining({ chat: ADA, id: 'MSG000001', forEveryone: true, preview: 'see you at 9', confirm: true })
      );
    });

    it('says sync pauses while a for-me delete runs on an older wacli, and only then', async () => {
      const user = userEvent.setup();
      deleteMessage.mockReturnValue(new Promise(() => {}));
      open('delete');
      await live();
      expect(screen.queryByRole('status')).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'DELETE FOR ME' }));

      expect(await screen.findByRole('status')).toHaveTextContent(/sync pauses for a few seconds/i);
    });

    it('says nothing of a pause when wacli deletes through the running sync (0.31+)', async () => {
      const user = userEvent.setup();
      getHealth.mockResolvedValue({
        wacliInstalled: true,
        wacliWorking: true,
        readOnly: false,
        wacliCapabilities: { delegatedDeleteForMe: true },
      });
      deleteMessage.mockReturnValue(new Promise(() => {}));
      open('delete');
      await live();
      await waitFor(() => expect(getHealth).toHaveBeenCalled());

      await user.click(screen.getByRole('button', { name: 'DELETE FOR ME' }));

      await waitFor(() => expect(deleteMessage).toHaveBeenCalled());
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it('offers only for-me on someone else’s message', async () => {
      const user = userEvent.setup();
      open('delete', msg({ fromMe: false }));
      await live();

      expect(screen.queryByRole('button', { name: 'DELETE FOR EVERYONE' })).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'DELETE FOR ME' }));

      expect(deleteMessage).toHaveBeenCalledWith(expect.objectContaining({ forEveryone: false }));
    });

    it('stays open to say the local copy could not be updated', async () => {
      const user = userEvent.setup();
      deleteMessage.mockResolvedValue({ deleted: true, localUpdateFailed: true });
      open('delete');
      await live();
      await user.click(screen.getByRole('button', { name: 'DELETE FOR EVERYONE' }));

      expect(await screen.findByRole('status')).toHaveTextContent(/Don’t delete it again/);
      expect(screen.getByRole('button', { name: 'DELETE FOR EVERYONE' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'DELETE FOR ME' })).toBeDisabled();
      await user.click(screen.getByRole('button', { name: 'CLOSE' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('starts on Cancel, since neither can be undone', async () => {
      open('delete');
      await live();
      expect(screen.getByRole('button', { name: 'CANCEL' })).toHaveFocus();
    });
  });

  describe('forward', () => {
    it('reads the chosen chat back before forwarding', async () => {
      const user = userEvent.setup();
      open('forward');
      await live();

      const forward = screen.getByRole('button', { name: 'FORWARD' });
      expect(forward).toBeDisabled();

      await user.click(await screen.findByRole('option', { name: /Charles Babbage/ }));
      expect(screen.getByText(CHARLES.jid, { exact: false })).toBeInTheDocument();
      await user.click(forward);

      expect(forwardMessage).toHaveBeenCalledWith({
        chat: ADA,
        id: 'MSG000001',
        to: CHARLES.jid,
        toName: 'Charles Babbage',
        preview: 'see you at 9',
        confirm: true,
      });
    });

    it('ignores Enter until the list answers what was typed', async () => {
      const user = userEvent.setup();
      getChats.mockImplementation(async ({ query }: { query?: string }) =>
        query ? [CHARLES] : [{ ...CHARLES, jid: ADA, name: 'Ada Lovelace' }, CHARLES]
      );
      open('forward');
      await live();
      await screen.findByRole('option', { name: /Ada Lovelace/ });

      // Typed and Entered inside the debounce: the list on screen is the old one.
      await user.type(screen.getByRole('textbox'), 'char{Enter}');
      expect(screen.getByText('Pick a chat to forward to.')).toBeInTheDocument();

      await waitFor(() => expect(screen.queryByRole('option', { name: /Ada Lovelace/ })).not.toBeInTheDocument());
      await user.keyboard('{Enter}');
      expect(screen.getByRole('option', { name: /Charles Babbage/ })).toHaveAttribute('aria-selected', 'true');
    });

    it('picks from the keyboard, but Enter alone never forwards', async () => {
      const user = userEvent.setup();
      open('forward');
      await live();
      await screen.findByRole('option', { name: /Charles Babbage/ });

      await user.keyboard('{Enter}');

      expect(screen.getByRole('option', { name: /Charles Babbage/ })).toHaveAttribute('aria-selected', 'true');
      expect(forwardMessage).not.toHaveBeenCalled();
    });
  });

  it('names the people an edit still mentions, and sends them along', async () => {
    const user = userEvent.setup();
    const mention = {
      token: '100000000000001',
      jid: '100000000000001@lid',
      phoneJid: '15550100003@s.whatsapp.net',
      name: 'Grace Hopper',
    };
    open('edit', msg({ text: '@100000000000001 at 9', displayText: '@100000000000001 at 9', mentions: [mention] }));
    await live();

    expect(screen.getByText('Still mentions @Grace Hopper.')).toBeInTheDocument();
    const box = screen.getByRole('textbox');
    await user.clear(box);
    await user.type(box, '@100000000000001 at 10');
    await user.click(screen.getByRole('button', { name: 'SAVE EDIT' }));

    expect(editMessage).toHaveBeenCalledWith(expect.objectContaining({ mentions: ['100000000000001@lid'] }));
  });

  describe('history', () => {
    it('lists what an edited message said before', async () => {
      getMessageEdits.mockResolvedValue([
        { revision: 2, writtenAt: null, replacedAt: '2026-12-08T10:01:00.000Z', text: 'see you at 8', mediaCaption: '', truncated: false },
        { revision: 1, writtenAt: null, replacedAt: '2026-12-08T10:00:00.000Z', text: 'see you at 7', mediaCaption: '', truncated: true },
      ]);
      open('history', msg({ edited: true }));

      expect(await screen.findByText('see you at 8')).toBeInTheDocument();
      expect(screen.getByText('see you at 7')).toBeInTheDocument();
      expect(screen.getByText(/cut at 16 KB/)).toBeInTheDocument();
      expect(getMessageEdits).toHaveBeenCalledWith({ chat: ADA, id: 'MSG000001' });
    });

    it('says plainly when wacli kept nothing', async () => {
      getMessageEdits.mockResolvedValue([]);
      open('history', msg({ edited: true }));

      expect(await screen.findByText(/No earlier versions stored/)).toBeInTheDocument();
    });
  });

  describe('fill-gap', () => {
    it('asks the phone for what came before this message, and says what arrived', async () => {
      const user = userEvent.setup();
      backfillHistory.mockResolvedValue({ chat: ADA, requested: 100, details: { messages_added: 12 } });
      open('fill-gap');
      await live();

      await user.click(screen.getByRole('button', { name: 'ASK YOUR PHONE' }));

      expect(backfillHistory).toHaveBeenCalledWith({ chat: ADA, count: 100, before: 'MSG000001' });
      expect(await screen.findByText('Added 12 messages to the thread.')).toBeInTheDocument();
    });

    it('is refused in safe mode', async () => {
      getMode.mockResolvedValue({ readOnly: true });
      open('fill-gap');
      await waitFor(() => expect(localStorage.getItem('wacli_safe_mode')).toBe('true'));

      expect(screen.getByRole('button', { name: 'ASK YOUR PHONE' })).toBeDisabled();
    });
  });

  describe('delete as a group admin (wacli 0.30+)', () => {
    const GROUP = '120363000000000001@g.us';
    const theirs = () => msg({ chatJid: GROUP, fromMe: false, senderName: 'Grace Hopper' });
    const roster = (selfRole: string | null) => ({ groupJid: GROUP, members: [], selfRole, snapshotAt: null });

    beforeEach(() => {
      getHealth.mockResolvedValue({
        wacliInstalled: true,
        wacliWorking: true,
        processState: 'running',
        statusSummary: 'ok',
        wacliCapabilities: { adminDelete: true, groupMembers: true },
      });
    });

    it('lets an admin delete another member’s message for everyone', async () => {
      const user = userEvent.setup();
      getGroupMembers.mockResolvedValue(roster('admin'));
      open('delete', theirs(), GROUP);
      await live();

      const button = await screen.findByRole('button', { name: 'DELETE FOR EVERYONE' });
      expect(screen.getByText(/as a group admin/)).toBeInTheDocument();
      await user.click(button);

      expect(getGroupMembers).toHaveBeenCalledWith({ jid: GROUP });
      expect(deleteMessage).toHaveBeenCalledWith(
        expect.objectContaining({ chat: GROUP, forEveryone: true, asAdmin: true })
      );
    });

    it('sends no admin flag for delete-for-me', async () => {
      const user = userEvent.setup();
      getGroupMembers.mockResolvedValue(roster('admin'));
      open('delete', theirs(), GROUP);
      await live();
      await screen.findByRole('button', { name: 'DELETE FOR EVERYONE' });

      await user.click(screen.getByRole('button', { name: 'DELETE FOR ME' }));

      expect(deleteMessage.mock.calls[0][0]).not.toHaveProperty('asAdmin');
    });

    it('offers only for-me to a plain member', async () => {
      getGroupMembers.mockResolvedValue(roster('member'));
      open('delete', theirs(), GROUP);
      await live();
      await waitFor(() => expect(getGroupMembers).toHaveBeenCalled());

      expect(screen.queryByRole('button', { name: 'DELETE FOR EVERYONE' })).not.toBeInTheDocument();
    });

    it('does not ask for the roster on an older wacli or for your own message', async () => {
      getHealth.mockResolvedValue({
        wacliInstalled: true,
        wacliWorking: true,
        processState: 'running',
        statusSummary: 'ok',
        wacliCapabilities: { adminDelete: false, groupMembers: true },
      });
      open('delete', theirs(), GROUP);
      await live();
      expect(screen.queryByRole('button', { name: 'DELETE FOR EVERYONE' })).not.toBeInTheDocument();
      expect(getGroupMembers).not.toHaveBeenCalled();
    });
  });

  describe('forward with a new caption (wacli 0.29+)', () => {
    const photo = () => msg({ text: '', displayText: '', mediaType: 'image', mediaCaption: 'At the beach' });

    beforeEach(() => {
      getHealth.mockResolvedValue({
        wacliInstalled: true,
        wacliWorking: true,
        processState: 'running',
        statusSummary: 'ok',
        wacliCapabilities: { forwardCaption: true },
      });
    });

    it('sends a changed caption', async () => {
      const user = userEvent.setup();
      open('forward', photo());
      await live();

      const caption = await screen.findByRole('textbox', { name: 'Caption' });
      expect(caption).toHaveValue('At the beach');
      await user.clear(caption);
      await user.type(caption, 'For you');
      await user.click(await screen.findByRole('option', { name: /Charles Babbage/ }));
      await user.click(screen.getByRole('button', { name: 'FORWARD' }));

      expect(forwardMessage).toHaveBeenCalledWith(expect.objectContaining({ caption: 'For you' }));
    });

    it('sends an emptied caption as a removal, and says so', async () => {
      const user = userEvent.setup();
      open('forward', photo());
      await live();

      await user.clear(await screen.findByRole('textbox', { name: 'Caption' }));
      expect(screen.getByText('Goes without a caption.')).toBeInTheDocument();
      await user.click(await screen.findByRole('option', { name: /Charles Babbage/ }));
      await user.click(screen.getByRole('button', { name: 'FORWARD' }));

      expect(forwardMessage).toHaveBeenCalledWith(expect.objectContaining({ caption: '' }));
    });

    it('leaves the caption alone when it was not touched', async () => {
      const user = userEvent.setup();
      open('forward', photo());
      await live();

      await screen.findByRole('textbox', { name: 'Caption' });
      await user.click(await screen.findByRole('option', { name: /Charles Babbage/ }));
      await user.click(screen.getByRole('button', { name: 'FORWARD' }));

      expect(forwardMessage.mock.calls[0][0]).not.toHaveProperty('caption');
    });

    it('offers no caption for text, or on an older wacli', async () => {
      open('forward');
      await live();
      await screen.findByRole('option', { name: /Charles Babbage/ });
      expect(screen.queryByRole('textbox', { name: 'Caption' })).not.toBeInTheDocument();
    });
  });

  describe('pin', () => {
    it('pins for 7 days by default, or the lifetime picked', async () => {
      const user = userEvent.setup();
      open('pin');
      await live();

      expect(screen.getByRole('radio', { name: '7 days' })).toBeChecked();
      await user.click(screen.getByRole('radio', { name: '30 days' }));
      await user.click(screen.getByRole('button', { name: 'PIN' }));

      expect(pinMessage).toHaveBeenCalledWith(
        expect.objectContaining({ chat: ADA, id: 'MSG000001', duration: '30d', confirm: true })
      );
      expect(pinMessage.mock.calls[0][0]).not.toHaveProperty('unpin');
    });

    it('unpins without a lifetime', async () => {
      const user = userEvent.setup();
      open('pin');
      await live();

      await user.click(screen.getByRole('button', { name: 'UNPIN' }));

      expect(pinMessage).toHaveBeenCalledWith(expect.objectContaining({ unpin: true }));
      expect(pinMessage.mock.calls[0][0]).not.toHaveProperty('duration');
    });

    it('warns about admin-only groups only in a group', async () => {
      open('pin', msg(), '120363000000000001@g.us');
      await live();
      expect(screen.getByText(/only admins can pin/)).toBeInTheDocument();
    });

    it('is refused in safe mode', async () => {
      getMode.mockResolvedValue({ readOnly: true });
      open('pin');
      await waitFor(() => expect(localStorage.getItem('wacli_safe_mode')).toBe('true'));

      expect(screen.getByRole('button', { name: 'PIN' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'UNPIN' })).toBeDisabled();
    });
  });

  describe('reply privately (wacli 0.31+)', () => {
    const GROUP = '120363000000000001@g.us';
    const GRACE = '15550100003@s.whatsapp.net';
    const theirs = () => msg({ chatJid: GROUP, fromMe: false, senderJid: GRACE, senderName: 'Grace Hopper' });

    it('sends to the author, quoting the message from the group', async () => {
      const user = userEvent.setup();
      sendText.mockResolvedValue({ sent: true });
      open('reply-privately', theirs(), GROUP);
      await live();
      const send = screen.getByRole('button', { name: 'SEND PRIVATELY' });
      expect(send).toBeDisabled();

      await user.type(screen.getByRole('textbox', { name: 'Your private reply' }), 'just us');
      await user.click(send);

      expect(sendText).toHaveBeenCalledExactlyOnceWith({
        to: GRACE,
        chatName: 'Grace Hopper',
        message: 'just us',
        replyTo: 'MSG000001',
        replyToChat: GROUP,
        confirm: true,
      });
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    });

    it('keeps the draft when wacli refuses', async () => {
      const user = userEvent.setup();
      sendText.mockRejectedValue(new Error('this one is older'));
      open('reply-privately', theirs(), GROUP);
      await live();
      await user.type(screen.getByRole('textbox', { name: 'Your private reply' }), 'just us');
      await user.click(screen.getByRole('button', { name: 'SEND PRIVATELY' }));

      expect(await screen.findByText(/this one is older/)).toBeInTheDocument();
      expect(screen.getByRole('textbox', { name: 'Your private reply' })).toHaveValue('just us');
    });

    it('cannot send in safe mode', async () => {
      const user = userEvent.setup();
      getMode.mockResolvedValue({ readOnly: true });
      open('reply-privately', theirs(), GROUP);
      await user.type(screen.getByRole('textbox', { name: 'Your private reply' }), 'just us');
      expect(screen.getByRole('button', { name: 'SEND PRIVATELY' })).toBeDisabled();
    });
  });

  describe('receipts', () => {
    it('lists who read it and who it only reached', async () => {
      getMessage.mockResolvedValue({
        ...msg(),
        receipts: [
          { jid: '15550100002@s.whatsapp.net', name: 'Charles Babbage', status: 'read', at: '2026-12-21T10:01:00Z' },
          { jid: '15550100003@s.whatsapp.net', name: '', status: 'delivered', at: '2026-12-21T10:00:30Z' },
        ],
      });
      open('receipts', msg(), '120363000000000001@g.us');

      expect(await screen.findByText('Read (1)')).toBeInTheDocument();
      expect(screen.getByText('Charles Babbage')).toBeInTheDocument();
      expect(screen.getByText('Delivered (1)')).toBeInTheDocument();
      // No name known: the number stands in.
      expect(screen.getByText('15550100003')).toBeInTheDocument();
      expect(getMessage).toHaveBeenCalledWith({ chat: '120363000000000001@g.us', id: 'MSG000001' });
    });

    it('says plainly when nobody has reported yet', async () => {
      getMessage.mockResolvedValue({ ...msg(), receipts: [] });
      open('receipts');
      expect(await screen.findByText(/Nobody has reported this message yet/)).toBeInTheDocument();
    });
  });

  it('greys everything out in safe mode, and says why', async () => {
    getMode.mockResolvedValue({ readOnly: true });
    open('delete');
    await waitFor(() => expect(localStorage.getItem('wacli_safe_mode')).toBe('true'));

    expect(screen.getByText(/Safe mode is on/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'DELETE FOR ME' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'DELETE FOR EVERYONE' })).toBeDisabled();
  });
});
