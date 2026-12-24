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

/** GET /api/changes. Mirrors `ChangesAnswer` in `apps/api/src/routes/changes.ts`. */
export interface ChangesAnswer {
  supported: boolean;
  checkpoint: string | null;
  chats: string[];
  reset: boolean;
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
  /** Mission Control's local bookmark. Stored on this machine, never sent to WhatsApp. */
  bookmarked: boolean;
  edited: boolean;
  revoked: boolean;
  snippet?: string | null;
  /** `pending` is local only: a send confirmed here that wacli has not answered yet. */
  deliveryStatus?: 'pending' | 'sent' | 'delivered' | 'read' | 'played';
  /**
   * Recipients that reported this outgoing message delivered, and how many of
   * those read it, as wacli stored them. Mirrors `apps/api/src/types.ts`.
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
   * UI only, never from the server: set on an empty "(message)" row in a bot
   * chat to how many such rows it stands for. Rows that are only a bot's status
   * signals are hidden instead. See `lib/botPlaceholders.ts`.
   */
  placeholderRun?: number;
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

/** How long a pin lasts: the three lifetimes WhatsApp offers. */
export type PinDuration = '24h' | '7d' | '30d';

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

/** How a call ended, as far as the archive can tell. Mirrors `CallOutcome` in `apps/api/src/types.ts`. */
export type CallOutcome = 'answered' | 'missed' | 'declined' | 'unknown';

/** One call, folded from wacli's call events. Mirrors `CallRecord` in `apps/api/src/types.ts`. */
export interface CallRecord {
  callId: string;
  chatJid: string;
  callerName: string;
  ts: string;
  direction: 'inbound' | 'outbound';
  video: boolean;
  group: boolean;
  outcome: CallOutcome;
  durationSecs: number | null;
}

/**
 * How far back the local archive actually reaches for one chat. Mirrors
 * `ChatCoverage` in `apps/api/src/types.ts`.
 */
export interface ChatCoverage {
  chatJid: string;
  name: string;
  kind: string;
  messageCount: number;
  oldestTs: string | null;
  newestTs: string | null;
  lastMessageTs: string | null;
  status: string;
}

export interface ConversationExport {
  chatJid: string;
  chatName: string;
  exportedAt: string;
  count: number;
  /** True when the cap was hit, so the export is not the whole conversation. */
  truncated: boolean;
  messages: UnifiedMessage[];
}

/** Mirrors `UnifiedContact` in `apps/api/src/types.ts`. */
export interface UnifiedContact {
  jid: string;
  phone: string;
  name: string;
  alias: string;
  systemName: string;
  updatedAt: string | null;
  /** Local to this machine; never sent to WhatsApp. */
  tags: string[];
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
  /** How many times the operator has manually resent this after a failure. */
  resendCount?: number;
  /** When the last manual resend was requested. */
  lastAttemptAt?: string;
  /** Server-derived: the attachment is gone, so a resend goes out as text. */
  attachmentMissing?: boolean;
}

/**
 * Sleep mode, as the server reports it: the daemon stopped and only scheduled
 * messages going out. The server owns it, so every tab shows the same thing.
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

export interface SendLogEntry {
  id: string;
  timestamp: string;
  to: string;
  chatName?: string;
  message: string;
  status: 'pending' | 'success' | 'error';
  error?: string;
  /**
   * WhatsApp's id for the message this send produced, once the server reports
   * one. It is what lets an ACTIVITY row focus the message it logged instead of
   * only opening the conversation.
   */
  messageId?: string;
}

/**
 * One page of the send audit stream, newest first.
 *
 * `nextCursor` is a timestamp and id rather than an offset: a send landing
 * while the operator scrolls shifts every offset by one, and they would read
 * the same row twice. Null means the last row is already on the page.
 */
export interface ActivityPage {
  items: SendLogEntry[];
  nextCursor: string | null;
  total: number;
}

/**
 * The scheduled queue as the strip shows it.
 *
 * `pending` is always complete — a queue that hides what is about to go out
 * because it fell past row ten is a queue the operator cannot trust. Only
 * `history`, the resolved tail, is paged.
 */
export interface ScheduledPage {
  pending: ScheduledMessage[];
  history: ScheduledMessage[];
  nextCursor: string | null;
  totalPending: number;
  totalHistory: number;
}

export interface BookmarkEntry {
  msgId: string;
  chatJid: string;
  createdAt: string;
  chatName?: string;
  senderName?: string;
  text?: string;
  ts?: string;
}

/**
 * A message the operator sent that reached the other phone and has had no
 * reply since. Direct chats only; see apps/api/src/wacli/waiting.ts.
 */
export interface WaitingItem {
  chatJid: string;
  chatName: string;
  message: UnifiedMessage;
  /** Set when the row is back from a reminder that has come due. */
  snoozedUntil: string | null;
}

export interface WaitingList {
  items: WaitingItem[];
  /** Rows waiting, before the page limit. */
  total: number;
  /** Rows hidden until a reminder. */
  snoozed: number;
}

/** A quick-reply template. Kept by Mission Control on this machine. */
export interface QuickReplyTemplate {
  id: string;
  name: string;
  body: string;
  createdAt: string;
  updatedAt: string;
  lastUsedAt: string | null;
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

/**
 * The project's public numbers for Help > Project pulse: npm downloads and
 * GitHub stars and traffic, collected daily by the repo's stats workflow and
 * fetched by the API only when the tab is opened. See apps/api/src/project-stats.ts.
 */
export interface ProjectStats {
  updatedAt: string;
  packageName: string;
  repo: string;
  npm: {
    daily: { day: string; downloads: number }[];
    /** Downloads per version over the last 7 days. */
    versions: { asOf: string; downloads: Record<string, number> } | null;
  };
  github: {
    snapshots: { day: string; stars: number; forks: number; watchers: number; openIssues: number }[];
    views: { day: string; count: number; uniques: number }[];
    clones: { day: string; count: number; uniques: number }[];
    /** Top referring sites over GitHub's last 14 days. */
    referrers: { asOf: string; items: { referrer: string; count: number; uniques: number }[] } | null;
  };
}

export type ProjectStatsAnswer =
  | { enabled: false; stats: null; fetchedAt: null }
  | { enabled: true; stats: ProjectStats; fetchedAt: string };
