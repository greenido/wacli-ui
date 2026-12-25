import type { UnifiedChat, UnifiedMessage } from '../types.ts';
import { messagePreviewText } from './messagePreview.ts';
import { isChatMuted } from './chatState.ts';
import { chatDisplayName } from './chatDisplayName.ts';

export const NOTIFICATIONS_STORAGE_KEY = 'wacli_notifications_enabled';

/**
 * Why a message did or did not raise a desktop notification. Kept explicit so
 * the settings pane can explain a silent console rather than leaving the
 * operator wondering whether the bridge is down.
 */
export type NotifySkipReason =
  | 'disabled'
  | 'unsupported'
  | 'permission'
  | 'own-message'
  | 'reaction'
  | 'muted'
  | 'already-watching';

export type NotifyDecision = { show: true } | { show: false; reason: NotifySkipReason };

export function notificationsSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

/**
 * Browsers refuse notifications on a plain-http page unless its host is the
 * loopback address or `localhost`, and report it as `denied`. A custom name
 * from the hosts file lands here, and no browser setting page would fix it.
 */
export function notificationsNeedSecureOrigin(): boolean {
  return typeof window !== 'undefined' && window.isSecureContext === false;
}

export function notificationPermission(): NotificationPermission {
  return notificationsSupported() ? Notification.permission : 'denied';
}

/** Opt-in: a console that starts pinging without being asked is a bad neighbour. */
export function notificationsEnabled(): boolean {
  try {
    return localStorage.getItem(NOTIFICATIONS_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setNotificationsEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, String(enabled));
  } catch {
    // A console that cannot remember the preference should still run.
  }
}

export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (!notificationsSupported()) return 'denied';
  if (Notification.permission !== 'default') return Notification.permission;
  try {
    return await Notification.requestPermission();
  } catch {
    return 'denied';
  }
}

/**
 * The whole suppression policy, as a pure function so it can be tested without
 * a browser. The ordering matters: the cheapest and most absolute reasons come
 * first, so a disabled console never inspects chat state at all.
 */
export function shouldNotify(params: {
  msg: UnifiedMessage;
  chat: UnifiedChat | undefined;
  isViewingChat: boolean;
  documentVisible: boolean;
  enabled: boolean;
  supported: boolean;
  permission: NotificationPermission;
}): NotifyDecision {
  const { msg, chat, isViewingChat, documentVisible, enabled, supported, permission } = params;

  if (!enabled) return { show: false, reason: 'disabled' };
  if (!supported) return { show: false, reason: 'unsupported' };
  if (permission !== 'granted') return { show: false, reason: 'permission' };
  if (msg.fromMe) return { show: false, reason: 'own-message' };
  // Reactions are not conversation content anywhere else in this app either.
  if (msg.reactionToId) return { show: false, reason: 'reaction' };
  // Mirrors the rail's own Muted filter, so the two never disagree.
  if (chat && isChatMuted(chat)) return { show: false, reason: 'muted' };
  // The operator is already looking at the message land.
  if (isViewingChat && documentVisible) return { show: false, reason: 'already-watching' };

  return { show: true };
}

export interface MessageNotification {
  title: string;
  body: string;
  tag: string;
}

/** The name given for a JID, or '' when it is only the JID or its number again. */
function realName(jid: string, name: string | undefined): string {
  const shown = chatDisplayName(jid, name);
  return shown === chatDisplayName(jid) ? '' : shown;
}

/**
 * The notification's own copy, separated from the decision to show one.
 *
 * A person goes by the operator's name for them, then by the name they gave
 * themselves on WhatsApp (all a live message carries), and by number only when
 * there is neither. `savedSenderName` is the rail's name for the sender's own
 * chat, the one place a group member's saved name is in hand.
 */
export function messageNotificationContent(
  msg: UnifiedMessage,
  savedSenderName?: string
): MessageNotification {
  const isGroup = msg.chatJid.endsWith('@g.us');
  const chatName = chatDisplayName(msg.chatJid, msg.chatName);
  const sender =
    realName(msg.senderJid, savedSenderName) ||
    (isGroup ? '' : realName(msg.chatJid, msg.chatName)) ||
    realName(msg.senderJid, msg.senderName) ||
    msg.senderJid.split('@')[0];
  const preview = messagePreviewText(msg) || 'New message';

  return {
    title: isGroup ? chatName : sender || chatName,
    // In a group the row header is the group, so the body has to name the speaker.
    body: isGroup && sender ? `${sender}: ${preview}` : preview,
    // Per message, so several open tabs raise one notification between them.
    // Not per chat: Chrome on macOS files a reused tag straight into
    // Notification Center without a banner, and ignores `renotify`.
    tag: `wacli-msg-${msg.chatJid}-${msg.msgId}`,
  };
}

/** Each chat's notification still on show, so its next message can replace it. */
const shownByChat = new Map<string, Notification>();

/**
 * Raises the notification and returns a disposer, or null when policy or the
 * browser said no. Focusing the window is left to the caller's `onClick` so
 * this module never has to know about routing.
 */
export function showMessageNotification(
  msg: UnifiedMessage,
  onClick: () => void,
  savedSenderName?: string
): (() => void) | null {
  if (!notificationsSupported() || Notification.permission !== 'granted') return null;

  const { title, body, tag } = messageNotificationContent(msg, savedSenderName);

  try {
    // One notification per chat: a chatty thread replaces its own, it does not stack.
    shownByChat.get(msg.chatJid)?.close();
    const notification = new Notification(title, { body, tag, silent: false });
    shownByChat.set(msg.chatJid, notification);
    notification.onclose = () => {
      if (shownByChat.get(msg.chatJid) === notification) shownByChat.delete(msg.chatJid);
    };
    notification.onclick = () => {
      try {
        window.focus();
      } catch {
        // Focus is best-effort; the click still selects the chat.
      }
      onClick();
      notification.close();
    };
    return () => notification.close();
  } catch {
    // Some browsers throw when constructing notifications outside a user
    // gesture. A missing ping must never break message ingestion.
    return null;
  }
}
