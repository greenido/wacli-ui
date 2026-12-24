import React, { useCallback, useState } from 'react';
import { MessageSquareReply, Reply, Smile, Check, CheckCheck, Clock, Copy, Star, Bookmark, Forward, Pencil, Pin, Trash2, History } from 'lucide-react';
import { detectTextDirection } from '../../lib/textDirection.ts';
import { fullTimestamp } from '../../lib/messageDates.ts';
import { EventCard } from './EventCard.tsx';
import { LocationCard } from './LocationCard.tsx';
import { MediaViewer } from './MediaViewer.tsx';
import { eventDetails } from '../../lib/eventMessage.ts';
import { isLocationMessage } from '../../lib/location.ts';
import { EmojiReactionDrawer } from './EmojiReactionDrawer.tsx';
import { ReactionSummary } from './ReactionSummary.tsx';
import { QuoteChip } from './QuoteChip.tsx';
import { LinkifiedText } from './LinkifiedText.tsx';
import { deliveryTitle } from '../../lib/deliveryStatus.ts';
import { botPlaceholderLabel } from '../../lib/botPlaceholders.ts';
import {
  canDeleteForMe,
  canEdit,
  canFillGapBefore,
  canForward,
  canPin,
  canReplyPrivately,
  canShowReceipts,
  type MessageActionKind,
} from '../../lib/messageActions.ts';
import { mentionsSelf } from '../../lib/mentions.ts';
import type { UnifiedMessage } from '../../types.ts';
import type { ThreadReaction } from '../../lib/reactionFold.ts';

export type { ThreadReaction };

interface MessageRowProps {
  msg: UnifiedMessage;
  /** Folded reactions to this message; the same array while nothing changes. */
  reactions: ThreadReaction[];
  /** The message this one quotes, when the thread has it loaded. */
  quoted: UnifiedMessage | null;
  isGroup: boolean;
  /** The chat to fetch this message's media from. */
  mediaChatJid: string;
  isFocused: boolean;
  isCopied: boolean;
  isReactionDrawerOpen: boolean;
  onReply: (msg: UnifiedMessage) => void;
  onCopy: (msg: UnifiedMessage) => void;
  onToggleBookmark: (msg: UnifiedMessage) => void;
  onToggleReactionDrawer: (msgId: string) => void;
  onCloseReactionDrawer: () => void;
  onReact: (msg: UnifiedMessage, emoji: string) => void;
  onJumpToMessage: (msgId: string, at: string) => void;
  /** Opens the edit, delete or forward dialog for this message. */
  onMessageAction: (msg: UnifiedMessage, kind: MessageActionKind) => void;
  /** The installed wacli keeps earlier versions of edited messages (0.28+). */
  canShowEdits: boolean;
  /** The installed wacli can ask the phone for what came just before a message (0.28+). */
  canFillGap: boolean;
  /** The installed wacli lists who received and read a message you sent (0.29+). */
  canListReceipts: boolean;
  /** The installed wacli can pin a message in a chat for everyone (0.29+). */
  canPinMessages: boolean;
  /** The installed wacli can quote a group message in a direct chat (0.31+). */
  canReplyInPrivate: boolean;
  /** This account's user part, to pick out messages that @mention it. */
  selfUser: string | null;
}

/**
 * One message in the thread.
 *
 * Memoised, with props that stay the same while the message does, so a thread
 * of hundreds of bubbles is not redrawn whole for something that concerns none
 * of them: a health poll, a typing indicator, a fetch starting or ending.
 */
export const MessageRow = React.memo<MessageRowProps>(function MessageRow({
  msg,
  reactions,
  quoted,
  isGroup,
  mediaChatJid,
  isFocused,
  isCopied,
  isReactionDrawerOpen,
  onReply,
  onCopy,
  onToggleBookmark,
  onToggleReactionDrawer,
  onCloseReactionDrawer,
  onReact,
  onJumpToMessage,
  onMessageAction,
  canShowEdits,
  canFillGap,
  canListReceipts,
  canPinMessages,
  canReplyInPrivate,
  selfUser,
}) {
  const isMe = msg.fromMe;
  const event = eventDetails(msg);
  const mentionsMe = mentionsSelf(msg, selfUser);
  // Still on its way out, under a local id WhatsApp has never seen: a reply,
  // reaction or bookmark aimed at it would point at nothing.
  const isPending = msg.deliveryStatus === 'pending';

  // Who reacted: only this row cares, so the state lives here.
  const [whoReactedOpen, setWhoReactedOpen] = useState(false);
  const toggleWhoReacted = useCallback(() => setWhoReactedOpen((open) => !open), []);
  const closeWhoReacted = useCallback(() => setWhoReactedOpen(false), []);
  // Either popover has to clear the bubbles below it.
  const raised = isReactionDrawerOpen || whoReactedOpen;

  const ticks = isPending ? (
    <Clock size={12} className="text-mc-textMuted" />
  ) : msg.deliveryStatus === 'read' || msg.deliveryStatus === 'played' ? (
    <CheckCheck size={12} className="text-mc-live" />
  ) : msg.deliveryStatus === 'delivered' ? (
    <CheckCheck size={12} className="text-mc-textMuted" />
  ) : (
    <Check size={12} className="text-mc-textMuted" />
  );

  return (
    <div
      className={`group flex flex-col ${isMe ? 'items-end' : 'items-start'} ${
        raised ? 'relative z-40' : 'relative z-0'
      }`}
    >
      {/* Sender Name in group */}
      {!isMe && msg.senderName && isGroup && (
        <span className="text-[11px] text-mc-textMuted font-mono px-1 mb-0.5">
          {msg.senderName}
        </span>
      )}

      {/* Bubble */}
      <div
        id={`msg-${msg.msgId}`}
        className={`relative max-w-[80%] rounded-mc p-2.5 text-xs shadow-sm transition-all duration-300 ${
          raised ? 'z-40' : 'z-0'
        } ${
          isFocused
            ? 'ring-2 ring-mc-accent ring-offset-2 ring-offset-mc-bg shadow-[0_0_20px_rgb(var(--mc-accent)/0.7)] bg-mc-accent/20 border-mc-accent animate-pulse'
            : isMe
            ? 'bg-mc-accent/10 border border-mc-accent/30 text-mc-text'
            : mentionsMe
            ? 'bg-mc-surface border border-mc-live/60 ring-1 ring-mc-live/30 text-mc-text'
            : 'bg-mc-surface border border-mc-border text-mc-text'
        }`}
      >
        {/* What this replies to. A deleted reply keeps no context worth showing. */}
        {msg.quotedMsgId && !msg.revoked && (
          <QuoteChip
            quotedMsgId={msg.quotedMsgId}
            quoted={quoted}
            quotedText={msg.quotedText ?? null}
            chatJid={mediaChatJid}
            onJump={onJumpToMessage}
          />
        )}

        {/* Media Content (Image/Audio/Video/Document) */}
        {isLocationMessage(msg) && !msg.revoked && <LocationCard msg={msg} />}
        {msg.mediaType && !isLocationMessage(msg) && (
          // The message's own chat, not the selected one. While a
          // chat switch is in flight `keepPreviousData` keeps the
          // previous thread on screen, and pairing those messages
          // with the newly selected JID asked wacli to download
          // media for a chat the message is not in — a guaranteed
          // 404, and a doomed subprocess for every attachment.
          <MediaViewer msg={msg} chatJid={mediaChatJid} />
        )}

        {event && <EventCard event={event} />}

        {/* Body Text — selectable so operators can copy codes, addresses, numbers.
            `dir` is per message, not per chat: a thread mixes Hebrew and
            English freely, and it is the body that decides which edge it
            hangs from and where its punctuation lands. A revoked message
            shows our own English notice, so it stays left-to-right. */}
        {/* A location's text is wacli's stand-in ("Sent location"); the card says it better. */}
        {!event && (msg.revoked || msg.text || (msg.displayText && !isLocationMessage(msg))) && (
          <div
            dir={msg.revoked ? 'ltr' : detectTextDirection(msg.displayText || msg.text)}
            className="whitespace-pre-wrap break-words leading-relaxed select-text cursor-text text-start"
          >
            {msg.revoked ? (
              <span className="italic text-mc-textMuted">This message was deleted.</span>
            ) : msg.placeholderRun ? (
              <span
                className="italic text-mc-textMuted"
                title="wacli before 0.30 stored Meta AI messages without their text (openclaw/wacli#591). Read them on your phone."
              >
                {botPlaceholderLabel(msg)}
              </span>
            ) : (
              <LinkifiedText text={msg.displayText || msg.text} mentions={msg.mentions} selfUser={selfUser} />
            )}
          </div>
        )}

        {/* Message Footer: Timestamp, Edited, Star Badge, Status */}
        <div className="flex items-center justify-end gap-1.5 mt-1 text-[10px] font-mono text-mc-textMuted">
          {msg.starred && (
            <span title="Starred in WhatsApp">
              <Star size={11} className="fill-mc-star text-mc-star" />
            </span>
          )}
          {msg.bookmarked && (
            <span title="Bookmarked in Mission Control (this machine only)">
              <Bookmark size={11} className="fill-mc-accent text-mc-accent" />
            </span>
          )}
          {msg.edited &&
            (canShowEdits ? (
              <button
                type="button"
                onClick={() => onMessageAction(msg, 'history')}
                className="italic hover:text-mc-accent hover:underline"
                title="Show what it said before"
              >
                edited
              </button>
            ) : (
              <span className="italic">edited</span>
            ))}
          {/* The time alone, with the date a hover away: the day dividers say
              which day a run of bubbles belongs to. */}
          <time dateTime={msg.ts} title={fullTimestamp(msg.ts)}>
            {new Date(msg.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </time>
          {isMe &&
            (canListReceipts && canShowReceipts(msg) ? (
              <button
                type="button"
                onClick={() => onMessageAction(msg, 'receipts')}
                className="rounded hover:bg-mc-surfaceHover"
                title={`${deliveryTitle(msg, isGroup)} · click for who`}
                aria-label="Message info: who received and read it"
              >
                {ticks}
              </button>
            ) : (
              <span title={deliveryTitle(msg, isGroup)}>{ticks}</span>
            ))}
        </div>

        {/* Reactions Badge */}
        {reactions.length > 0 && (
          <ReactionSummary
            reactions={reactions}
            open={whoReactedOpen}
            onToggle={toggleWhoReacted}
            onClose={closeWhoReacted}
            align={isMe ? 'right' : 'left'}
          />
        )}

        {/* Hover Quick Actions Menu (FR-SR-7). Anchored to the bubble's inner
            edge so it grows towards the middle of the thread: pinned right on
            a narrow incoming bubble, it ran off the thread's left edge. */}
        {!isPending && (
          <div className={`absolute -top-3.5 ${isMe ? 'right-2' : 'left-2'} hidden group-hover:flex items-center gap-0.5 bg-mc-surface/95 backdrop-blur-sm border border-mc-border rounded px-1 py-0.5 shadow-md z-20`}>
            {/* Reply */}
            <button
              onClick={() => onReply(msg)}
              className="p-1 hover:text-mc-accent text-mc-textMuted hover:bg-mc-surfaceHover rounded transition-colors"
              title="Reply"
            >
              <Reply size={12} />
            </button>

            {canReplyInPrivate && canReplyPrivately(msg) && (
              <button
                onClick={() => onMessageAction(msg, 'reply-privately')}
                className="p-1 hover:text-mc-accent text-mc-textMuted hover:bg-mc-surfaceHover rounded transition-colors"
                title="Reply privately"
              >
                <MessageSquareReply size={12} />
              </button>
            )}

            {/* Copy Text to Clipboard */}
            <button
              onClick={() => onCopy(msg)}
              className={`p-1 hover:bg-mc-surfaceHover rounded transition-colors ${
                isCopied ? 'text-mc-accent' : 'text-mc-textMuted hover:text-mc-text'
              }`}
              title={isCopied ? 'Copied to clipboard!' : 'Copy message text'}
            >
              {isCopied ? <Check size={12} /> : <Copy size={12} />}
            </button>

            {/* Local bookmark. Named for what it is: wacli cannot write
                WhatsApp's star, so this never leaves this machine. */}
            <button
              onClick={() => onToggleBookmark(msg)}
              className={`p-1 hover:bg-mc-surfaceHover rounded transition-colors ${
                msg.bookmarked ? 'text-mc-accent' : 'text-mc-textMuted hover:text-mc-accent'
              }`}
              title={
                msg.bookmarked
                  ? 'Remove local bookmark'
                  : 'Bookmark locally (not synced to WhatsApp)'
              }
            >
              <Bookmark size={12} className={msg.bookmarked ? 'fill-mc-accent' : ''} />
            </button>

            {/* Expanded Emoji Reaction Drawer */}
            <button
              onClick={() => onToggleReactionDrawer(msg.msgId)}
              className={`p-1 hover:bg-mc-surfaceHover rounded transition-colors ${
                isReactionDrawerOpen
                  ? 'text-mc-accent'
                  : 'text-mc-textMuted hover:text-mc-accent'
              }`}
              title="React with emoji"
            >
              <Smile size={12} />
            </button>

            {/* Changes that reach other phones. Offered only where WhatsApp
                would take them; the dialog is the read-back step. */}
            {canForward(msg) && (
              <button
                onClick={() => onMessageAction(msg, 'forward')}
                className="p-1 text-mc-textMuted hover:text-mc-accent hover:bg-mc-surfaceHover rounded transition-colors"
                title="Forward"
              >
                <Forward size={12} />
              </button>
            )}
            {canEdit(msg) && (
              <button
                onClick={() => onMessageAction(msg, 'edit')}
                className="p-1 text-mc-textMuted hover:text-mc-accent hover:bg-mc-surfaceHover rounded transition-colors"
                title="Edit (within 20 minutes of sending)"
              >
                <Pencil size={12} />
              </button>
            )}
            {canPinMessages && canPin(msg) && (
              <button
                onClick={() => onMessageAction(msg, 'pin')}
                className="p-1 text-mc-textMuted hover:text-mc-accent hover:bg-mc-surfaceHover rounded transition-colors"
                title="Pin or unpin in this chat for everyone"
              >
                <Pin size={12} />
              </button>
            )}
            {canFillGap && canFillGapBefore(msg) && (
              <button
                onClick={() => onMessageAction(msg, 'fill-gap')}
                className="p-1 text-mc-textMuted hover:text-mc-accent hover:bg-mc-surfaceHover rounded transition-colors"
                title="Missing messages above this one? Ask your phone for them"
              >
                <History size={12} />
              </button>
            )}
            {canDeleteForMe(msg) && (
              <button
                onClick={() => onMessageAction(msg, 'delete')}
                className="p-1 text-mc-textMuted hover:text-mc-danger hover:bg-mc-surfaceHover rounded transition-colors"
                title="Delete"
              >
                <Trash2 size={12} />
              </button>
            )}
          </div>
        )}

        {/* Expanded Emoji Drawer Popover */}
        {isReactionDrawerOpen && (
          <EmojiReactionDrawer
            align={isMe ? 'right' : 'left'}
            onSelectEmoji={(emoji) => onReact(msg, emoji)}
            onClose={onCloseReactionDrawer}
          />
        )}
      </div>
    </div>
  );
});
