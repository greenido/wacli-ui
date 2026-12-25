import type {
  ChatCoverage,
  MessageLocation,
  RawChat,
  RawChatCoverage,
  RawContact,
  RawGroup,
  RawLocation,
  RawMessage,
  RawWebhookMessage,
  RecipientReceipt,
  UnifiedChat,
  UnifiedContact,
  UnifiedDoctor,
  UnifiedGroup,
  UnifiedMessage,
} from '../types.js';

/** An event as wacli (0.31+) stores it: `[Event] title`, then its start. The card has the rest. */
const EVENT_TEXT = /^\[(?:Event|Canceled event|Event invite(?:, [a-z ]+)?)\]([^]*?)\nStart \d{4}-\d\d-\d\dT/;

/**
 * One-line preview of a message for the chat rail. Media carries no body text,
 * so it is described rather than shown blank — a row that says nothing is the
 * bug this replaces.
 *
 * Twin of `messagePreviewText` in `apps/web/src/lib/messagePreview.ts`, which
 * folds the same message when it arrives over the WebSocket. Keep them in step.
 */
export function messagePreviewText(msg: UnifiedMessage): string {
  if (msg.revoked) return 'This message was deleted.';

  const caption = (msg.mediaCaption || '').trim();
  const body = (msg.displayText || msg.text || '').trim();

  switch (msg.mediaType) {
    case 'image':
      return caption ? `\u{1F4F7} ${caption}` : '\u{1F4F7} Photo';
    case 'video':
      return caption ? `\u{1F3A5} ${caption}` : '\u{1F3A5} Video';
    case 'audio':
      return '\u{1F3A4} Voice message';
    case 'sticker':
      return 'Sticker';
    case 'document':
      return `\u{1F4C4} ${msg.filename || caption || 'Document'}`;
    case 'location':
      return `\u{1F4CD} ${msg.location?.name || caption || 'Location'}`;
    case 'live_location':
      return `\u{1F4CD} ${msg.location?.name || caption || 'Live location'}`;
    default:
      break;
  }

  const event = EVENT_TEXT.exec(body);
  if (event) return `\u{1F4C5} ${event[1].trim() || 'Event'}`;

  return body || caption || '';
}

export interface ChatPreview {
  text: string;
  fromMe: boolean;
}

export function normalizeContact(raw: RawContact): Omit<UnifiedContact, 'tags'> {
  return {
    jid: raw.jid ?? '',
    phone: raw.phone ?? (raw.jid ?? '').split('@')[0],
    name: raw.name ?? '',
    alias: raw.alias ?? '',
    systemName: raw.system_name ?? '',
    updatedAt: raw.updated_at ?? null,
    known: true,
  };
}

export function normalizeGroup(raw: RawGroup): UnifiedGroup {
  return {
    jid: raw.JID ?? '',
    name: raw.Name ?? '',
    ownerJid: raw.OwnerJID ?? '',
    createdAt: raw.CreatedAt ?? null,
    leftAt: raw.LeftAt ?? null,
    updatedAt: raw.UpdatedAt ?? null,
  };
}

export function normalizeCoverage(raw: RawChatCoverage): ChatCoverage {
  return {
    chatJid: raw.chat_jid ?? '',
    name: raw.name ?? '',
    kind: raw.kind ?? 'unknown',
    messageCount: Number(raw.message_count ?? 0),
    oldestTs: raw.oldest_ts ?? null,
    newestTs: raw.newest_ts ?? null,
    lastMessageTs: raw.last_message_ts ?? null,
    status: raw.status ?? 'unknown',
  };
}

/**
 * What to call a chat the store has no name for.
 *
 * For a DM the JID's local part is the phone number, which is genuinely useful.
 * For a group it is an opaque 18-digit WhatsApp group id — it identifies
 * nothing a human recognises, and rendered as a name it reads as a phone
 * number, which is worse than admitting we don't know. 33 group chats on this
 * account have no name in either the chat or the group table (they are ones
 * that were left, so `groups refresh` never brings them back), and every one of
 * them showed up in the rail as a bare number.
 *
 * The tail is kept so two unnamed groups stay tellable apart; `ChatInfoModal`
 * still shows the full JID for anyone who needs it.
 *
 * Twin of `chatDisplayName` in `apps/web/src/lib/chatDisplayName.ts`, which
 * names the same chat when it is built from a message instead. Keep them in step.
 */
export function chatDisplayName(jid: string, name?: string | null): string {
  const local = jid.split('@')[0] ?? '';
  const given = (name ?? '').trim();
  // wacli's last resort for a chat it cannot name is the JID itself.
  if (given && given !== jid && given !== local) return given;

  if (!jid.endsWith('@g.us')) return local;

  return local ? `Group ${local.slice(-6)}` : 'Unnamed group';
}

export function normalizeChat(
  raw: RawChat,
  preview?: ChatPreview,
  groupSubject?: string
): UnifiedChat {
  let kind: UnifiedChat['kind'] = 'unknown';
  if (raw.kind === 'dm' || raw.kind === 'group' || raw.kind === 'broadcast' || raw.kind === 'newsletter') {
    kind = raw.kind;
  } else if (raw.jid.endsWith('@s.whatsapp.net')) {
    kind = 'dm';
  } else if (raw.jid.endsWith('@g.us')) {
    kind = 'group';
  } else if (raw.jid.endsWith('@newsletter')) {
    kind = 'newsletter';
  }

  return {
    jid: raw.jid,
    kind,
    // wacli often names a group's chat row after one of its members, or after
    // the operator when they spoke last (see `fetchGroupNames`), so the group
    // table decides whenever it has the group — even when its subject is ''.
    name: chatDisplayName(raw.jid, groupSubject ?? raw.name),
    lastMessageTs: raw.last_message_ts ?? null,
    lastMessage: preview?.text ?? null,
    lastMessageFromMe: preview?.fromMe ?? false,
    archived: Boolean(raw.archived),
    pinned: Boolean(raw.pinned),
    mutedUntil: Number(raw.muted_until ?? 0),
    unread: Boolean(raw.unread),
    unreadCount: Number(raw.unread_count ?? 0),
  };
}

/**
 * The ticks an outgoing message has earned, from the receipts wacli kept.
 *
 * Without this, delivery state lived only in the receipts the WebSocket
 * delivered while the thread was open: every reload drew a single grey tick on
 * messages read days ago. wacli (0.21+) counts the recipients that reported
 * each one, and the counts never move backwards.
 *
 * A group goes blue once any member has read it — the same rule the live
 * receipts follow — since wacli counts reporters, not the membership. Both
 * counts at zero means nothing was reported, which is still 'sent'. An older
 * wacli sends no counts, and nothing is claimed rather than a guess.
 */
function deliveryStatusFrom(raw: RawMessage): UnifiedMessage['deliveryStatus'] {
  if (!raw.FromMe) return undefined;
  if (typeof raw.DeliveredTo !== 'number' && typeof raw.ReadBy !== 'number') return undefined;
  if ((raw.ReadBy ?? 0) > 0) return 'read';
  if ((raw.DeliveredTo ?? 0) > 0) return 'delivered';
  return 'sent';
}

/**
 * A reply's display text, taken apart again.
 *
 * wacli writes a reply's `DisplayText` as `> {quoted}\n{body}`, where the
 * quoted part is the text WhatsApp embedded in the reply itself — so it is
 * there even when the quoted message never reached the store. Left joined, the
 * quote showed twice under the reply's quote chip, opened the chat rail's
 * preview, and went along with every copy.
 *
 * The body is found from the end, as the message's own text where it can be:
 * the quoted part may run over several lines. Without text — media, which
 * wacli describes in one line — the last line is the body. `message` is what
 * wacli writes when it knew nothing of the quote, which says nothing worth
 * showing.
 */
export function splitQuotedDisplay(
  displayText: string,
  text: string
): { quoted: string | null; body: string } | null {
  if (!displayText.startsWith('> ')) return null;

  let bodyStart = -1;
  for (const candidate of [text, text.trim()]) {
    if (candidate && displayText.endsWith(`\n${candidate}`)) {
      bodyStart = displayText.length - candidate.length;
      break;
    }
  }
  if (bodyStart === -1) {
    if (text) return null;
    bodyStart = displayText.lastIndexOf('\n') + 1;
    if (bodyStart <= 2) return null;
  }

  const quoted = displayText.slice(2, bodyStart - 1).trim();
  return {
    quoted: quoted && quoted !== 'message' ? quoted : null,
    body: displayText.slice(bodyStart),
  };
}

/**
 * The standard copy an HD upload belongs to. wacli reports the link only once
 * it has matched both copies in the store, so a value here can be trusted.
 */
function hdParentFrom(parent: unknown): { hdParentMsgId: string } | undefined {
  return typeof parent === 'string' && parent.trim() ? { hdParentMsgId: parent.trim() } : undefined;
}

/** A shared location, unless its coordinates are not a place on Earth. */
function locationFrom(raw: RawLocation | null | undefined): { location: MessageLocation } | undefined {
  const { Latitude: latitude, Longitude: longitude } = raw ?? {};
  if (typeof latitude !== 'number' || typeof longitude !== 'number') return undefined;
  if (!(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180)) return undefined;
  return {
    location: {
      latitude,
      longitude,
      name: (raw?.Name ?? '').trim(),
      address: (raw?.Address ?? '').trim(),
      isLive: Boolean(raw?.IsLive),
    },
  };
}

/** Each recipient's receipt, as `messages show` reports them (wacli 0.29+). */
function receiptsFrom(raw: RawMessage['Receipts']): { receipts: RecipientReceipt[] } | undefined {
  if (!Array.isArray(raw)) return undefined;
  const receipts = raw
    .filter((r) => r && typeof r.RecipientJID === 'string' && r.RecipientJID)
    .map((r) => ({
      jid: r.RecipientJID!,
      name: (r.RecipientName ?? '').trim(),
      status: r.Status ?? '',
      at: r.Timestamp && !r.Timestamp.startsWith('0001-') ? r.Timestamp : null,
    }));
  return { receipts };
}

export function normalizeMessage(raw: RawMessage): UnifiedMessage {
  const chatJid = raw.ChatJID ?? '';
  const text = raw.Text ?? '';
  const quotedMsgId = raw.quoted_msg_id || null;
  const fullDisplay = raw.DisplayText ?? text;
  const reply = quotedMsgId ? splitQuotedDisplay(fullDisplay, text) : null;
  const displayText = reply ? reply.body : fullDisplay;
  const deliveryStatus = deliveryStatusFrom(raw);

  return {
    chatJid,
    chatName: raw.ChatName ?? '',
    msgId: raw.MsgID ?? '',
    senderJid: raw.SenderJID ?? '',
    senderName: raw.SenderName ?? '',
    ts: raw.Timestamp ?? new Date().toISOString(),
    fromMe: Boolean(raw.FromMe),
    text,
    displayText,
    isForwarded: Boolean(raw.IsForwarded),
    reactionToId: raw.ReactionToID ?? null,
    reactionEmoji: raw.ReactionEmoji ?? null,
    mediaType: raw.MediaType ?? null,
    mediaCaption: raw.MediaCaption ?? null,
    filename: raw.Filename ?? null,
    mimeType: raw.MimeType ?? null,
    localPath: raw.LocalPath ?? null,
    starred: Boolean(raw.Starred),
    bookmarked: false,
    edited: Boolean(raw.Edited),
    revoked: Boolean(raw.Revoked || raw.DeletedForMe),
    snippet: raw.Snippet ?? null,
    ...(deliveryStatus && {
      deliveryStatus,
      deliveredTo: raw.DeliveredTo ?? 0,
      readBy: raw.ReadBy ?? 0,
    }),
    quotedMsgId,
    quotedSenderJid: raw.quoted_sender_jid || null,
    quotedText: reply?.quoted ?? null,
    ...(Array.isArray(raw.mentioned_jids) &&
      raw.mentioned_jids.length > 0 && {
        mentionedJids: raw.mentioned_jids.filter((jid): jid is string => typeof jid === 'string'),
      }),
    ...hdParentFrom(raw.ParentMsgID),
    ...locationFrom(raw.Location),
    ...(raw.FromMe && receiptsFrom(raw.Receipts)),
  };
}

export function normalizeWebhookMessage(raw: RawWebhookMessage): UnifiedMessage {
  const text = raw.Text ?? '';
  const location = locationFrom(raw.Location);
  // A live event carries no media type of its own for a location.
  const locationType = location && (location.location.isLive ? 'live_location' : 'location');
  return {
    chatJid: raw.Chat,
    chatName: raw.ChatName ?? '',
    msgId: raw.ID,
    senderJid: raw.SenderJID ?? (raw.FromMe ? '' : raw.Chat),
    senderName: raw.SenderName || raw.PushName || '',
    ts: raw.Timestamp || new Date().toISOString(),
    fromMe: Boolean(raw.FromMe),
    text,
    displayText: text,
    isForwarded: false,
    reactionToId: raw.ReactionToID || null,
    reactionEmoji: raw.ReactionEmoji || null,
    mediaType: raw.MediaType || raw.Media?.Type || locationType || null,
    mediaCaption: raw.MediaCaption || raw.Media?.Caption || null,
    filename: raw.Filename || raw.Media?.Filename || null,
    mimeType: raw.Media?.MimeType || null,
    localPath: null,
    starred: false,
    bookmarked: false,
    edited: false,
    revoked: false,
    ...hdParentFrom(raw.ParentMsgID),
    ...location,
  };
}

interface DoctorRawStore {
  messages?: number;
  chats?: number;
  contacts?: number;
  groups?: number;
  last_sync_at?: string;
  last_activity_at?: string;
}

/**
 * `wacli doctor` names the lock holder outright. Reading it here is what lets
 * the health route tell "somebody else's wacli owns the store" apart from "ours
 * is still coming up" without waiting for a command to fail and regexing a PID
 * out of the error text.
 */
function toPid(value: unknown): number | null {
  const pid = Number(value);
  return Number.isInteger(pid) && pid > 0 ? pid : null;
}

export function normalizeDoctor(raw: Record<string, unknown>): UnifiedDoctor {
  const store = (raw.store ?? {}) as DoctorRawStore;
  return {
    storeDir: String(raw.store_dir ?? ''),
    lockHeld: Boolean(raw.lock_held),
    lockOwnerPid: toPid(raw.lock_owner_pid),
    authenticated: Boolean(raw.authenticated),
    linkedJid: raw.linked_jid ? String(raw.linked_jid) : null,
    connected: Boolean(raw.connected),
    connectionState: String(raw.connection_state ?? 'disconnected'),
    ftsEnabled: Boolean(raw.fts_enabled),
    store: {
      messages: Number(store.messages ?? 0),
      chats: Number(store.chats ?? 0),
      contacts: Number(store.contacts ?? 0),
      groups: Number(store.groups ?? 0),
      lastSyncAt: store.last_sync_at ?? null,
      lastActivityAt: store.last_activity_at ?? null,
    },
  };
}

/**
 * The WhatsApp message ID that a `wacli send ...` result reports.
 *
 * wacli names it `id`; the field has also been seen as `messageId`/`msg_id`
 * across versions, and some subcommands nest the payload one level down. The
 * ID is what lets Mission Control jump to a message it sent, so guessing wrong
 * is not free: a fabricated stand-in points the thread at a row the archive
 * will never contain, and the operator is told the message is not there.
 * Returning null when nothing usable came back is the honest answer.
 */
export function sentMessageIdFrom(result: unknown): string | null {
  if (!result || typeof result !== 'object') return null;

  const record = result as Record<string, unknown>;
  const keys = ['id', 'ID', 'messageId', 'messageID', 'MessageID', 'msgId', 'msgID', 'MsgID', 'msg_id'];

  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }

  for (const nested of ['details', 'message', 'data']) {
    const child = record[nested];
    if (child && typeof child === 'object') {
      const found = sentMessageIdFrom(child);
      if (found) return found;
    }
  }

  return null;
}

/**
 * Mission Control used to stamp any send it could not read an id for with
 * `out-<epoch millis>`. wacli's own ids look like `3EB0626F628F3B645B291E`, so
 * a jump to one of these could only ever report the message as missing from the
 * archive. They are dropped wherever they are still on record.
 */
export function isSynthesisedMessageId(id: unknown): boolean {
  return typeof id === 'string' && /^out-\d+$/.test(id);
}
