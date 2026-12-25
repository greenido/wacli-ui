export interface UnifiedChat {
  jid: string;
  kind: 'dm' | 'group' | 'broadcast' | 'newsletter' | 'unknown';
  name: string;
  lastMessageTs: string | null;
  /** Preview text for the most recent message in this chat, or null if unknown. */
  lastMessage: string | null;
  /** True when the previewed message was sent by the operator. */
  lastMessageFromMe: boolean;
  archived: boolean;
  pinned: boolean;
  mutedUntil: number;
  unread: boolean;
  unreadCount: number;
}

/** A shared location. For a live one, the last position wacli stored. */
export interface MessageLocation {
  latitude: number;
  longitude: number;
  name: string;
  address: string;
  isLive: boolean;
}

export interface UnifiedMessage {
  chatJid: string;
  chatName: string;
  msgId: string;
  senderJid: string;
  senderName: string;
  ts: string;
  fromMe: boolean;
  text: string;
  displayText: string;
  isForwarded: boolean;
  reactionToId: string | null;
  reactionEmoji: string | null;
  mediaType: string | null;
  mediaCaption: string | null;
  filename: string | null;
  mimeType: string | null;
  localPath: string | null;
  /** WhatsApp's own star, as synced by wacli. Read-only: wacli cannot write it. */
  starred: boolean;
  /** Mission Control's local bookmark. Stored here, never sent to WhatsApp. */
  bookmarked: boolean;
  edited: boolean;
  revoked: boolean;
  snippet?: string | null;
  deliveryStatus?: 'sent' | 'delivered' | 'read' | 'played';
  /**
   * Recipients that reported this outgoing message delivered, and how many of
   * those went on to read it (wacli 0.21+). One for a direct chat, one per
   * member who reported in a group. Absent from an older wacli.
   */
  deliveredTo?: number;
  readBy?: number;
  /** The message this one replies to, when it is a reply. */
  quotedMsgId?: string | null;
  quotedSenderJid?: string | null;
  /**
   * The quoted text as the reply itself carries it, so a quote can be shown
   * even when the archive never received the message it quotes.
   */
  quotedText?: string | null;
  /**
   * The JIDs WhatsApp says this message mentions (wacli 0.28+). Kept only for
   * messages received from 0.28 on; empty doesn't mean "mentions nobody".
   */
  mentionedJids?: string[];
  /** The @mentions in its text that could be resolved to a person. */
  mentions?: MessageMention[];
  /**
   * The standard-quality copy this message is the HD upload of (wacli 0.29+).
   * A phone sending in HD sends a photo or video twice; wacli links the second
   * copy to the first once both are stored. Absent for older history.
   */
  hdParentMsgId?: string;
  /** Where a shared location points (wacli 0.30.2+); absent once it is deleted. */
  location?: MessageLocation;
  /**
   * Each recipient's report on an outgoing message (wacli 0.29+). Filled only
   * when one message is read on its own, never in a thread page.
   */
  receipts?: RecipientReceipt[];
}

/**
 * One recipient's report on an outgoing message (wacli 0.29+): the furthest it
 * got for them. Only `messages show` returns these.
 */
export interface RecipientReceipt {
  jid: string;
  /** The name wacli knows them by; empty when it knows none. */
  name: string;
  status: 'delivered' | 'read' | 'played' | string;
  /** When they reported it, ISO 8601. */
  at: string | null;
}

/**
 * One @mention in a message's text, resolved to the person it names. In
 * groups WhatsApp writes the mention as `@` and the person's LID digits, which
 * read as noise; wacli 0.28 can say whose they are (`contacts resolve`).
 */
export interface MessageMention {
  /** The digits after `@` as they appear in the text. */
  token: string;
  /** The JID the token names: a LID (`…@lid`) or a phone JID. */
  jid: string;
  /** The same person's phone JID, when wacli knows it. */
  phoneJid: string | null;
  /** A name to show in place of the digits, when wacli has one. */
  name: string | null;
}

/**
 * How far back the local archive actually reaches for one chat. Paging the
 * thread stops at whatever sync happened to pull; this is what says whether
 * there is more on the phone worth asking for.
 */
export interface ChatCoverage {
  chatJid: string;
  name: string;
  kind: string;
  messageCount: number;
  oldestTs: string | null;
  newestTs: string | null;
  lastMessageTs: string | null;
  /** wacli's own verdict, e.g. "ready" when a backfill can be anchored. */
  status: string;
}

export interface UnifiedContact {
  jid: string;
  phone: string;
  /** The pushname WhatsApp supplies. */
  name: string;
  /** wacli's own local alias, which the operator can set. */
  alias: string;
  /** Imported from macOS Contacts by `wacli contacts import-system`. */
  systemName: string;
  updatedAt: string | null;
  /** Mission Control's labels. Local to this machine; never sent to WhatsApp. */
  tags: string[];
  /** False when wacli has never synced this JID — an ordinary state, not an error. */
  known?: boolean;
}

export interface UnifiedGroup {
  jid: string;
  name: string;
  ownerJid: string;
  createdAt: string | null;
  leftAt: string | null;
  updatedAt: string | null;
}

export interface UnifiedDoctor {
  storeDir: string;
  lockHeld: boolean;
  /** PID named by the store LOCK file, straight from `wacli doctor`. */
  lockOwnerPid: number | null;
  authenticated: boolean;
  linkedJid: string | null;
  connected: boolean;
  connectionState: string;
  ftsEnabled: boolean;
  store: {
    messages: number;
    chats: number;
    contacts: number;
    groups: number;
    lastSyncAt: string | null;
    lastActivityAt: string | null;
  };
}

export interface MissionControlStatus {
  readOnly: boolean;
  processState: 'stopped' | 'starting' | 'running' | 'paused' | 'restarting' | 'logged_out' | 'failed';
  /**
   * Started with `--no-sync` (WACLI_DISABLE_SYNC=1): a daemon that is down is
   * down on purpose, and reads, which never needed it, are not waiting on it.
   */
  syncDisabled: boolean;
  processPid: number | null;
  heartbeatAgeSeconds: number | null;
  lastError: string | null;
  reconnectAttempts: number;
  doctor: UnifiedDoctor | null;
  wacliInstalled: boolean;
  wacliWorking: boolean;
  wacliVersion: string | null;
  wacliBinaryPath: string | null;
  statusSummary:
    | 'ok'
    | 'not_installed'
    | 'not_authenticated'
    | 'error'
    | 'daemon_error'
    | 'sync_starting'
    | 'store_locked_external'
    | 'sync_unresponsive';
  statusMessage: string | null;
  storeLockHeld: boolean;
  storeLockHolderPid: number | null;
  /** Set when a newer wacli release exists than the installed one; see update-check.ts. */
  wacliUpdate: { latestVersion: string; releaseUrl: string; upgradeCommand: string | null } | null;
  /**
   * The running daemon's own WhatsApp connection, probed with `wacli sync
   * health` (0.28+). Null when there is nothing to probe or no way to.
   */
  syncTransport: SyncTransportHealth | null;
  /** What the installed wacli can do that older ones cannot; see capabilities.ts. */
  wacliCapabilities: Record<WacliCapability, boolean>;
}

/** An earlier version of an edited message, as wacli 0.28+ keeps it. */
export interface MessageRevision {
  /** wacli's own counter; higher is newer. */
  revision: number;
  /** When this version was written, ISO 8601. */
  writtenAt: string | null;
  /** When an edit replaced it, ISO 8601. */
  replacedAt: string | null;
  text: string;
  mediaCaption: string;
  /** wacli keeps the first 16 KiB of a version; longer ones are cut. */
  truncated: boolean;
}

export interface SyncTransportHealth {
  /** False only after the probe failed more than once in a row. */
  healthy: boolean;
  /** When the probe ran, ISO 8601. */
  checkedAt: string;
  /** wacli's counter for the daemon's connection; it changes on every reconnect. */
  connectionGeneration: number | null;
  /** The latest probe's failure, if it failed. */
  error: string | null;
}

export type WacliCapability =
  | 'readBoundary'
  | 'phoneMediaRecovery'
  | 'changeFeed'
  | 'syncHealth'
  | 'editHistory'
  | 'backfillBefore'
  | 'largeMediaDownload'
  | 'mentionNames'
  | 'editMentions'
  | 'sendContact'
  | 'whatsappLists'
  | 'receiptDetails'
  | 'pinMessage'
  | 'privateReply'
  | 'forwardCaption'
  | 'groupMembers'
  | 'adminDelete'
  | 'delegatedDeleteForMe';

/** A member's standing in a group, as wacli's roster records it. */
export type GroupRole = 'superadmin' | 'admin' | 'member';

/** One member of a group, from wacli's saved roster (0.18+). */
export interface GroupMember {
  /** As the roster lists them: a phone JID or a LID. */
  jid: string;
  /** Their phone JID when known, so a LID member can still show a number. */
  phoneJid: string | null;
  name: string | null;
  role: GroupRole;
  /** The member label they set in this group (WhatsApp's per-group tag), if wacli saw one. */
  label: string | null;
  /** This is the linked account itself. */
  isSelf: boolean;
}

export interface GroupMembers {
  groupJid: string;
  /** Self first, then admins, then everyone else by name. */
  members: GroupMember[];
  /** The linked account's role, or null when the roster does not list it. */
  selfRole: GroupRole | null;
  /** When wacli last saved this roster, ISO 8601. */
  snapshotAt: string | null;
}

export interface ScheduledMessage {
  id: string;
  to: string;
  recipientName?: string;
  message: string;
  replyTo?: string;
  filePath?: string;
  fileName?: string;
  mimeType?: string;
  scheduledAt: string;
  createdAt: string;
  status: 'pending' | 'sending' | 'sent' | 'cancelled' | 'failed';
  error?: string;
  sentMessageId?: string;
}

/**
 * Sleep mode: the daemon is stopped and only scheduled messages go out. Owned
 * by the server and persisted, so every tab agrees and a restart comes back
 * asleep.
 */
export interface SleepState {
  sleeping: boolean;
  /** When sleep began, ISO 8601. Null while awake. */
  since: string | null;
}

export type MissionControlEvent =
  | { type: 'message.new'; data: UnifiedMessage; ts: string }
  | { type: 'message.receipt'; data: { chatJid: string; messageIds: string[]; status: 'delivered' | 'read' | 'played'; sender: string; isFromMe: boolean }; ts: string }
  | { type: 'chat.presence'; data: { chatJid: string; senderJid: string; state: 'composing' | 'paused'; media: 'audio' | '' }; ts: string }
  | { type: 'chat.update'; data: UnifiedChat; ts: string }
  | { type: 'scheduled.update'; data: ScheduledMessage; ts: string }
  | { type: 'sync.progress'; data: { phase: string; detail?: string }; ts: string }
  | { type: 'connection.status'; data: { state: MissionControlStatus['processState'] | 'connected' | 'disconnected'; reason?: string }; ts: string }
  | { type: 'sleep.changed'; data: SleepState; ts: string };

// Raw wacli JSON shapes
export interface RawWacliResponse<T> {
  success: boolean;
  data: T | null;
  error: string | null;
}

export interface RawChat {
  jid: string;
  kind?: string;
  name?: string;
  last_message_ts?: string;
  archived?: boolean;
  pinned?: boolean;
  muted_until?: number;
  unread?: boolean;
  unread_count?: number;
}

export interface RawContact {
  jid?: string;
  phone?: string;
  name?: string;
  alias?: string;
  system_name?: string;
  updated_at?: string | null;
}

export interface RawGroup {
  JID?: string;
  Name?: string;
  OwnerJID?: string;
  CreatedAt?: string | null;
  LeftAt?: string | null;
  UpdatedAt?: string | null;
}

export interface RawChatCoverage {
  chat_jid?: string;
  kind?: string;
  name?: string;
  last_message_ts?: string | null;
  message_count?: number;
  oldest_ts?: string | null;
  newest_ts?: string | null;
  status?: string;
}

export interface RawLocation {
  Latitude?: number;
  Longitude?: number;
  Name?: string;
  Address?: string;
  IsLive?: boolean;
}

export interface RawMessage {
  ChatJID?: string;
  ChatName?: string;
  MsgID?: string;
  SenderJID?: string;
  SenderName?: string;
  Timestamp?: string;
  FromMe?: boolean;
  Text?: string;
  DisplayText?: string;
  IsForwarded?: boolean;
  ForwardingScore?: number;
  ReactionToID?: string | null;
  ReactionEmoji?: string | null;
  MediaType?: string | null;
  MediaCaption?: string | null;
  Filename?: string | null;
  MimeType?: string | null;
  DirectPath?: string | null;
  LocalPath?: string | null;
  DownloadedAt?: string | null;
  Starred?: boolean;
  StarredAt?: string | null;
  Edited?: boolean;
  Revoked?: boolean;
  DeletedForMe?: boolean;
  Snippet?: string | null;
  DeliveredTo?: number;
  ReadBy?: number;
  quoted_msg_id?: string | null;
  quoted_sender_jid?: string | null;
  /** wacli 0.28+: the JIDs the message mentions, in order. */
  mentioned_jids?: string[] | null;
  /** wacli 0.29+: on an HD upload, the ID of its standard-quality copy. */
  ParentMsgID?: string;
  /** wacli 0.29+: `HD_IMAGE_DUAL_UPLOAD` or `HD_VIDEO_DUAL_UPLOAD`. */
  AssociationType?: string;
  /** wacli 0.30.2+: where a shared location points. */
  Location?: RawLocation | null;
  /** wacli 0.29+, `messages show` only: each recipient's report on a message you sent. */
  Receipts?: { RecipientJID?: string; RecipientName?: string; Status?: string; Timestamp?: string }[] | null;
}

export interface RawWebhookMessage {
  EventType?: string;
  Chat: string;
  ID: string;
  SenderJID?: string;
  Timestamp: string;
  FromMe: boolean;
  Text?: string;
  ChatName?: string;
  /** Not sent by wacli, whose live events name the sender only by `PushName`. */
  SenderName?: string;
  /** The name the sender gave themselves on WhatsApp, not the operator's saved one. */
  PushName?: string;
  /** How wacli describes an attachment; the flat fields below are not in its events. */
  Media?: { Type?: string; Caption?: string; Filename?: string; MimeType?: string } | null;
  ReactionToID?: string;
  ReactionEmoji?: string;
  MediaType?: string;
  MediaCaption?: string;
  Filename?: string;
  /** wacli 0.29+: on an HD upload, the ID of its standard-quality copy. */
  ParentMsgID?: string;
  /** Where a shared location points. */
  Location?: RawLocation | null;
}

export interface RawWebhookReceipt {
  EventType: 'receipt';
  Chat: string;
  Sender: string;
  MessageIDs: string[];
  Timestamp: string;
  Type: 'delivered' | 'read' | 'played' | string;
  IsFromMe: boolean;
}

export interface RawWebhookChatPresence {
  EventType: 'chat_presence';
  Chat: string;
  Sender: string;
  State: 'composing' | 'paused' | string;
  Media?: 'audio' | string;
}

/** One row of `wacli calls list --json`: a single event in a call's life. */
export interface RawCallEvent {
  chat_jid: string;
  chat_name?: string;
  sender_jid?: string;
  sender_name?: string;
  call_id: string;
  /** offer, accept, reject, terminate, relay_latency, or call_log (history sync). */
  event_type: string;
  direction?: string;
  media?: string;
  /** call_log only: connected, missed or rejected. */
  outcome?: string;
  /** terminate only: accepted_elsewhere, rejected_elsewhere, group_call_ended, or none. */
  reason?: string;
  duration_secs?: number;
  timestamp: string;
}

/**
 * How a call ended, as far as the archive can tell. `unknown` is a call wacli
 * saw ring but never saw end: still ringing, or sync was down when it did.
 */
export type CallOutcome = 'answered' | 'missed' | 'declined' | 'unknown';

/** One call, folded from its events. */
export interface CallRecord {
  callId: string;
  chatJid: string;
  /** Who started it. For an outbound call, that is us. */
  callerName: string;
  ts: string;
  direction: 'inbound' | 'outbound';
  video: boolean;
  group: boolean;
  outcome: CallOutcome;
  /** Known only from the phone's call log; null for calls seen live. */
  durationSecs: number | null;
}

/**
 * One of the operator's own WhatsApp Lists, as wacli 0.28+ has seen it. Read
 * only: Lists are edited on the phone.
 */
export interface WhatsAppList {
  id: string;
  name: string;
  /** WhatsApp's colour index for the List. */
  color: number;
  /** The chats in it. */
  chatJids: string[];
}
