import React, { useEffect, useRef, useState } from 'react';
import { CheckCheck, Forward, History, Loader2, Lock, MessageSquareReply, Pencil, Pin, Search, Trash2, X } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../api/client.ts';
import { useAppStore } from '../../store/appStore.ts';
import { useModalDialog } from '../../hooks/useModalDialog.ts';
import { useSafeMode } from '../../hooks/useSafeMode.ts';
import { useHealth } from '../../hooks/useHealth.ts';
import { useSleepMode } from '../../hooks/useSleepMode.ts';
import { useDebouncedValue } from '../../hooks/useDebouncedValue.ts';
import { useGroupMembers } from '../../hooks/useGroupMembers.ts';
import { wacliReadQueryOptions } from '../../lib/queryOptions.ts';
import { isWacliReadyForReads } from '../../lib/wacliReady.ts';
import { messagePreviewText } from '../../lib/messagePreview.ts';
import { detectTextDirection } from '../../lib/textDirection.ts';
import {
  canAdminDelete,
  canDeleteForMe,
  canEdit,
  canRecaptionForward,
  canUnsend,
  editMinutesLeft,
} from '../../lib/messageActions.ts';
import { mentionLabel, mentionsKeptBy } from '../../lib/mentions.ts';
import { CopyableError } from '../CopyableError/CopyableError.tsx';
import type { PinDuration, RecipientReceipt, UnifiedChat, UnifiedMessage } from '../../types.ts';

type Action = NonNullable<ReturnType<typeof useAppStore.getState>['messageAction']>;

const BUTTON =
  'px-3 py-1.5 rounded text-xs font-mono font-bold transition-all disabled:opacity-40 disabled:cursor-not-allowed';
const CANCEL =
  'px-3 py-1.5 rounded text-xs font-mono text-mc-textMuted border border-mc-border hover:text-mc-text hover:bg-mc-surfaceHover transition-colors';
const LIVE = `${BUTTON} bg-mc-live/20 text-mc-live border border-mc-live/60 hover:bg-mc-live/30`;
const DANGER = `${BUTTON} bg-mc-danger/15 text-mc-danger border border-mc-danger/60 hover:bg-mc-danger/25`;

/** One line about a message, for the activity log and the read-back. */
function previewOf(msg: UnifiedMessage): string {
  return messagePreviewText(msg) || msg.filename || '(message)';
}

function errorText(err: unknown): string | null {
  if (!err) return null;
  return err instanceof Error ? err.message : String(err);
}

/** The message as it stands: what the operator is about to change. */
const Original: React.FC<{ msg: UnifiedMessage; label: string }> = ({ msg, label }) => {
  const text = previewOf(msg);
  return (
    <div className="space-y-1">
      <div className="text-[10px] font-mono uppercase text-mc-textMuted">{label}</div>
      <div
        dir={detectTextDirection(text)}
        className="p-2 rounded border border-mc-border bg-mc-bg text-xs text-mc-text whitespace-pre-wrap break-words max-h-32 overflow-y-auto text-start"
      >
        {text}
      </div>
    </div>
  );
};

const SafeModeNote: React.FC = () => (
  <p className="flex items-start gap-1.5 text-[11px] text-mc-safe font-mono">
    <Lock size={12} className="shrink-0 mt-0.5" />
    <span>Safe mode is on. Unlock live sends to change messages.</span>
  </p>
);

/** Settles what every change leaves stale, then closes. */
function useSettle(close: () => void) {
  const queryClient = useQueryClient();
  return (...chats: string[]) => {
    for (const jid of chats) void queryClient.invalidateQueries({ queryKey: ['messages', jid] });
    void queryClient.invalidateQueries({ queryKey: ['chats'] });
    void queryClient.invalidateQueries({ queryKey: ['activity'] });
    close();
  };
}

const EditBody: React.FC<{ action: Action; readOnly: boolean; close: () => void }> = ({
  action,
  readOnly,
  close,
}) => {
  const original = action.msg.text || action.msg.displayText;
  const [draft, setDraft] = useState(original);
  const settle = useSettle(close);
  // Read once: the window is checked again by wacli, which says so if it passed.
  const [minutesLeft] = useState(() => editMinutesLeft(action.msg));
  const [editable] = useState(() => canEdit(action.msg));

  // Mentions still written into the draft are sent again, or the edit would
  // quietly turn them back into plain digits on everyone's phone.
  const kept = mentionsKeptBy(draft, action.msg.mentions);
  const mutation = useMutation({
    mutationFn: () =>
      api.editMessage({
        chat: action.chatJid,
        id: action.msg.msgId,
        message: draft,
        ...(kept.length > 0 && { mentions: kept.map((m) => m.jid) }),
        chatName: action.chatName,
        confirm: true,
      }),
    onSuccess: () => settle(action.chatJid),
  });

  const unchanged = draft.trim() === original.trim();
  const blocked = readOnly || !editable || unchanged || !draft.trim() || mutation.isPending;
  const save = () => {
    if (!blocked) mutation.mutate();
  };

  return (
    <>
      <div className="p-5 space-y-3">
        <Original msg={action.msg} label="Now reads" />
        <label className="block space-y-1">
          <span className="text-[10px] font-mono uppercase text-mc-textMuted">Change it to</span>
          <textarea
            data-autofocus
            value={draft}
            dir={detectTextDirection(draft)}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                save();
              }
            }}
            rows={4}
            className="w-full p-2 rounded border border-mc-border bg-mc-bg text-xs text-mc-text focus:outline-none focus:border-mc-accent resize-y text-start"
          />
        </label>
        <p className="text-[11px] font-mono text-mc-textMuted">
          {editable
            ? `Everyone in the chat sees the new text, marked edited. ${minutesLeft} min left to edit.`
            : 'WhatsApp only allows edits for 20 minutes after sending, and this one is past that.'}
        </p>
        {kept.length > 0 && (
          <p className="text-[11px] font-mono text-mc-textMuted">
            Still mentions {kept.map(mentionLabel).join(', ')}.
          </p>
        )}
        {readOnly && <SafeModeNote />}
        {mutation.error && <CopyableError message={errorText(mutation.error) ?? ''} />}
      </div>
      <div className="px-4 py-3 border-t border-mc-border flex items-center justify-end gap-2">
        <button onClick={close} className={CANCEL}>
          CANCEL
        </button>
        <button onClick={save} disabled={blocked} className={LIVE} title="Cmd/Ctrl+Enter">
          {mutation.isPending ? 'SAVING...' : 'SAVE EDIT'}
        </button>
      </div>
    </>
  );
};

const DeleteBody: React.FC<{ action: Action; readOnly: boolean; close: () => void }> = ({
  action,
  readOnly,
  close,
}) => {
  const settle = useSettle(close);
  const [openedAt] = useState(() => Date.now());
  const ownUnsend = canUnsend(action.msg, openedAt);
  const forMeAllowed = canDeleteForMe(action.msg);

  // Someone else's group message: an admin can delete it for everyone (wacli
  // 0.30+). The roster says whether this account is one.
  const { data: health } = useHealth();
  const syncStaysUp = health?.wacliCapabilities?.delegatedDeleteForMe === true;
  const mayBeAdminDelete =
    health?.wacliCapabilities?.adminDelete === true && !action.msg.fromMe && action.chatJid.endsWith('@g.us');
  const { data: roster, isLoading: rosterLoading } = useGroupMembers(action.chatJid, mayBeAdminDelete);
  const asAdmin = mayBeAdminDelete && canAdminDelete(action.msg, action.chatJid, roster?.selfRole, openedAt);
  const forEveryoneAllowed = ownUnsend || asAdmin;
  const sender = action.msg.senderName || 'the sender';

  const mutation = useMutation({
    mutationFn: (forEveryone: boolean) =>
      api.deleteMessage({
        chat: action.chatJid,
        id: action.msg.msgId,
        forEveryone,
        ...(forEveryone && asAdmin && { asAdmin: true }),
        chatName: action.chatName,
        preview: previewOf(action.msg),
        confirm: true,
      }),
    // Left open when there is something to say about it.
    onSuccess: (result) => {
      if (!result.localUpdateFailed) settle(action.chatJid);
    },
  });

  const done = mutation.isSuccess;

  return (
    <>
      <div className="p-5 space-y-3">
        <Original msg={action.msg} label="Message" />
        <ul className="text-[11px] text-mc-textMuted space-y-1 list-disc pl-4">
          {ownUnsend && (
            <li>
              <span className="text-mc-text">For everyone</span>: their phones show “This message was
              deleted” in its place.
            </li>
          )}
          {asAdmin && (
            <li>
              <span className="text-mc-text">For everyone, as a group admin</span>: it goes from every
              member’s phone, {sender}’s included, and WhatsApp shows that an admin deleted it.
            </li>
          )}
          {mayBeAdminDelete && rosterLoading && <li>Checking whether you are an admin of this group…</li>}
          {action.msg.fromMe && !forEveryoneAllowed && (
            <li>It is too old to delete for everyone; WhatsApp allows about two and a half days.</li>
          )}
          <li>
            <span className="text-mc-text">For me</span>: it goes from this account’s devices only.
          </li>
          <li>Neither can be undone.</li>
        </ul>
        {readOnly && <SafeModeNote />}
        {/* Before 0.31 wacli cannot hand this one to the running daemon, so sync goes down for it. */}
        {mutation.isPending && mutation.variables === false && !syncStaysUp && (
          <p role="status" className="text-[11px] text-mc-safe">
            Deleting… Sync pauses for a few seconds and reconnects by itself.
          </p>
        )}
        {done && (
          <p role="status" className="text-[11px] text-mc-safe">
            WhatsApp deleted it, but wacli could not update its own copy, so it may still show here. Don’t
            delete it again.
          </p>
        )}
        {mutation.error && <CopyableError message={errorText(mutation.error) ?? ''} />}
      </div>
      <div className="px-4 py-3 border-t border-mc-border flex flex-wrap items-center justify-end gap-2">
        <button data-autofocus onClick={done ? () => settle(action.chatJid) : close} className={CANCEL}>
          {done ? 'CLOSE' : 'CANCEL'}
        </button>
        <button
          onClick={() => mutation.mutate(false)}
          disabled={readOnly || !forMeAllowed || mutation.isPending || done}
          className={DANGER}
        >
          DELETE FOR ME
        </button>
        {forEveryoneAllowed && (
          <button
            onClick={() => mutation.mutate(true)}
            disabled={readOnly || mutation.isPending || done}
            className={DANGER}
          >
            DELETE FOR EVERYONE
          </button>
        )}
      </div>
    </>
  );
};

const ForwardBody: React.FC<{ action: Action; readOnly: boolean; close: () => void }> = ({
  action,
  readOnly,
  close,
}) => {
  const settle = useSettle(close);
  const [query, setQuery] = useState('');
  const [target, setTarget] = useState<UnifiedChat | null>(null);
  const [cursor, setCursor] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);
  const debounced = useDebouncedValue(query.trim(), 250);

  const { data: health } = useHealth();
  const { awake } = useSleepMode();
  // wacli 0.29+ can replace or drop a forwarded photo's, video's or file's caption.
  const recaptionable = health?.wacliCapabilities?.forwardCaption === true && canRecaptionForward(action.msg);
  const originalCaption = action.msg.mediaCaption ?? '';
  const [caption, setCaption] = useState(originalCaption);
  const captionChanged = recaptionable && caption !== originalCaption;
  const { data: chats = [], isLoading, isFetching } = useQuery({
    queryKey: ['forwardTargets', debounced],
    queryFn: () => api.getChats({ query: debounced || undefined, limit: debounced ? 25 : 50 }),
    ...wacliReadQueryOptions(awake && isWacliReadyForReads(health)),
  });

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${cursor}"]`)?.scrollIntoView?.({ block: 'nearest' });
  }, [cursor]);

  const mutation = useMutation({
    mutationFn: (to: UnifiedChat) =>
      api.forwardMessage({
        chat: action.chatJid,
        id: action.msg.msgId,
        to: to.jid,
        toName: to.name,
        preview: previewOf(action.msg),
        ...(captionChanged && { caption }),
        confirm: true,
      }),
    onSuccess: (_data, to) => settle(action.chatJid, to.jid),
  });

  const onSearchKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (chats.length === 0) return;
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setCursor((c) => (c + step + chats.length) % chats.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      // The list still answers the search before this one, so the row under
      // the cursor is not what was typed for.
      if (query.trim() !== debounced || isFetching) return;
      // The first Enter picks; the forward button is a separate, deliberate step.
      if (chats[cursor]) setTarget(chats[cursor]);
    }
  };

  return (
    <>
      <div className="p-5 space-y-3">
        <Original msg={action.msg} label="Forwarding" />
        <div className="relative">
          <Search size={13} className="absolute left-2.5 top-2.5 text-mc-textMuted" />
          <input
            data-autofocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setCursor(0);
            }}
            onKeyDown={onSearchKey}
            placeholder="Search chats..."
            aria-label="Search chats to forward to"
            className="w-full bg-mc-bg border border-mc-border rounded pl-8 pr-3 py-1.5 text-xs text-mc-text placeholder-mc-textMuted/60 focus:outline-none focus:border-mc-accent"
          />
        </div>
        <ul
          ref={listRef}
          role="listbox"
          aria-label="Chats to forward to"
          className="max-h-48 overflow-y-auto rounded border border-mc-border divide-y divide-mc-border/40"
        >
          {isLoading && <li className="p-2 text-[11px] font-mono text-mc-textMuted">Loading chats...</li>}
          {!isLoading && chats.length === 0 && (
            <li className="p-2 text-[11px] font-mono text-mc-textMuted">No chats found.</li>
          )}
          {chats.map((chat, index) => {
            const chosen = target?.jid === chat.jid;
            return (
              <li
                key={chat.jid}
                data-index={index}
                role="option"
                aria-selected={chosen}
                onClick={() => setTarget(chat)}
                className={`px-2 py-1.5 text-xs cursor-pointer flex items-center justify-between gap-2 ${
                  chosen
                    ? 'bg-mc-accent/15 text-mc-accent'
                    : index === cursor
                      ? 'bg-mc-surfaceHover text-mc-text'
                      : 'text-mc-text hover:bg-mc-surfaceHover'
                }`}
              >
                <span className="truncate">{chat.name}</span>
                <span className="shrink-0 font-mono text-[10px] text-mc-textMuted">{chat.kind}</span>
              </li>
            );
          })}
        </ul>
        {recaptionable && (
          <label className="block space-y-1">
            <span className="text-[10px] font-mono uppercase text-mc-textMuted">Caption</span>
            <textarea
              value={caption}
              dir={detectTextDirection(caption)}
              onChange={(e) => setCaption(e.target.value)}
              rows={2}
              placeholder="No caption"
              className="w-full p-2 rounded border border-mc-border bg-mc-bg text-xs text-mc-text placeholder-mc-textMuted/60 focus:outline-none focus:border-mc-accent resize-y text-start"
            />
          </label>
        )}
        {/* The read-back: who gets it, spelled out, before anything leaves. */}
        <p className="text-[11px] font-mono text-mc-textMuted break-all">
          {target ? (
            <>
              To: <span className="text-mc-text">{target.name}</span> ({target.jid})
            </>
          ) : (
            'Pick a chat to forward to.'
          )}
        </p>
        {captionChanged && (
          <p className="text-[11px] font-mono text-mc-textMuted">
            {caption.trim() ? 'Goes with the new caption above.' : 'Goes without a caption.'}
          </p>
        )}
        {readOnly && <SafeModeNote />}
        {mutation.error && <CopyableError message={errorText(mutation.error) ?? ''} />}
      </div>
      <div className="px-4 py-3 border-t border-mc-border flex items-center justify-end gap-2">
        <button onClick={close} className={CANCEL}>
          CANCEL
        </button>
        <button
          onClick={() => target && mutation.mutate(target)}
          disabled={readOnly || !target || mutation.isPending}
          className={LIVE}
        >
          {mutation.isPending ? 'FORWARDING...' : 'FORWARD'}
        </button>
      </div>
    </>
  );
};

/** A moment, the way the thread's own timestamps hover. */
function when(iso: string | null): string {
  return iso ? new Date(iso).toLocaleString() : 'unknown time';
}

/**
 * What an edited message said before. Read only: nothing here reaches WhatsApp,
 * so safe mode has no say.
 */
const HistoryBody: React.FC<{ action: Action; readOnly: boolean; close: () => void }> = ({ action, close }) => {
  const query = useQuery({
    queryKey: ['message-edits', action.chatJid, action.msg.msgId],
    queryFn: () => api.getMessageEdits({ chat: action.chatJid, id: action.msg.msgId }),
  });
  const revisions = query.data ?? [];

  return (
    <>
      <div className="p-5 space-y-3">
        <Original msg={action.msg} label="Now reads" />
        {query.isPending ? (
          <p className="flex items-center gap-1.5 text-[11px] font-mono text-mc-textMuted">
            <Loader2 size={12} className="animate-spin" /> Reading earlier versions...
          </p>
        ) : query.error ? (
          <CopyableError message={errorText(query.error) ?? ''} />
        ) : revisions.length === 0 ? (
          <p className="text-[11px] font-mono text-mc-textMuted">
            No earlier versions stored. wacli keeps them only for edits it received from version 0.28 on.
          </p>
        ) : (
          <ol className="space-y-2">
            {revisions.map((rev) => {
              const text = rev.text || rev.mediaCaption || '(empty)';
              return (
                <li key={rev.revision} className="space-y-1">
                  <div className="text-[10px] font-mono uppercase text-mc-textMuted">
                    Until {when(rev.replacedAt)}
                  </div>
                  <div
                    dir={detectTextDirection(text)}
                    className="p-2 rounded border border-mc-border bg-mc-bg text-xs text-mc-textMuted whitespace-pre-wrap break-words max-h-32 overflow-y-auto text-start"
                  >
                    {text}
                    {rev.truncated && <span className="italic"> … (cut at 16 KB)</span>}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
      <div className="px-4 py-3 border-t border-mc-border flex items-center justify-end gap-2">
        <button data-autofocus onClick={close} className={CANCEL}>
          CLOSE
        </button>
      </div>
    </>
  );
};

/** How many messages one gap request asks the phone for. */
const GAP_BATCH = 100;

/**
 * Asks the phone for the messages just before this one, for a thread with a
 * hole in it. Nothing goes to anyone else, but it reaches the phone and writes
 * the local store, so safe mode refuses it like any other backfill.
 */
const FillGapBody: React.FC<{ action: Action; readOnly: boolean; close: () => void }> = ({
  action,
  readOnly,
  close,
}) => {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: () => api.backfillHistory({ chat: action.chatJid, count: GAP_BATCH, before: action.msg.msgId }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['messages', action.chatJid] });
      void queryClient.invalidateQueries({ queryKey: ['coverage', action.chatJid] });
    },
  });
  const added = mutation.data?.details?.messages_added;
  const addedCount = typeof added === 'number' ? added : null;

  return (
    <>
      <div className="p-5 space-y-3">
        <Original msg={action.msg} label="Before this message" />
        <p className="text-[11px] font-mono text-mc-textMuted">
          Asks your phone for up to {GAP_BATCH} messages that came just before this one and adds any the
          local archive is missing. Nothing is sent to anyone. Your phone has to be online.
        </p>
        {readOnly && (
          <p className="flex items-start gap-1.5 text-[11px] text-mc-safe font-mono">
            <Lock size={12} className="shrink-0 mt-0.5" />
            <span>Safe mode is on. Asking the phone writes the local archive, so it is disabled.</span>
          </p>
        )}
        {mutation.isSuccess && (
          <p className="text-[11px] font-mono text-mc-text">
            {addedCount === null
              ? 'Request sent. Anything your phone returns appears in the thread.'
              : addedCount > 0
                ? `Added ${addedCount} message${addedCount === 1 ? '' : 's'} to the thread.`
                : 'Your phone had nothing missing before this message.'}
          </p>
        )}
        {mutation.error && <CopyableError message={errorText(mutation.error) ?? ''} />}
      </div>
      <div className="px-4 py-3 border-t border-mc-border flex items-center justify-end gap-2">
        <button data-autofocus onClick={close} className={CANCEL}>
          {mutation.isSuccess ? 'CLOSE' : 'CANCEL'}
        </button>
        {!mutation.isSuccess && (
          <button onClick={() => mutation.mutate()} disabled={readOnly || mutation.isPending} className={LIVE}>
            {mutation.isPending ? 'ASKING YOUR PHONE...' : 'ASK YOUR PHONE'}
          </button>
        )}
      </div>
    </>
  );
};

const PIN_DURATIONS: { value: PinDuration; label: string }[] = [
  { value: '24h', label: '24 hours' },
  { value: '7d', label: '7 days' },
  { value: '30d', label: '30 days' },
];

/**
 * Pins a message at the top of its chat for everyone in it, or takes a pin
 * down. wacli sends pins but does not record the ones it receives, so the
 * console cannot tell which message is pinned now: both buttons are offered.
 */
const PinBody: React.FC<{ action: Action; readOnly: boolean; close: () => void }> = ({
  action,
  readOnly,
  close,
}) => {
  const settle = useSettle(close);
  const [duration, setDuration] = useState<PinDuration>('7d');
  const mutation = useMutation({
    mutationFn: (unpin: boolean) =>
      api.pinMessage({
        chat: action.chatJid,
        id: action.msg.msgId,
        ...(unpin ? { unpin: true } : { duration }),
        chatName: action.chatName,
        preview: previewOf(action.msg),
        confirm: true,
      }),
    onSuccess: () => settle(action.chatJid),
  });
  const isGroup = action.chatJid.endsWith('@g.us');

  return (
    <>
      <div className="p-5 space-y-3">
        <Original msg={action.msg} label="Message" />
        <fieldset className="space-y-1">
          <legend className="text-[10px] font-mono uppercase text-mc-textMuted">Keep it pinned for</legend>
          <div className="flex gap-3">
            {PIN_DURATIONS.map((option) => (
              <label key={option.value} className="flex items-center gap-1.5 text-xs text-mc-text cursor-pointer">
                <input
                  type="radio"
                  name="pin-duration"
                  value={option.value}
                  checked={duration === option.value}
                  onChange={() => setDuration(option.value)}
                  className="accent-mc-accent"
                />
                {option.label}
              </label>
            ))}
          </div>
        </fieldset>
        <ul className="text-[11px] text-mc-textMuted space-y-1 list-disc pl-4">
          <li>Everyone in the chat sees it pinned at the top, and WhatsApp tells them you pinned it.</li>
          {isGroup && <li>If only admins may edit this group’s info, only admins can pin.</li>}
          <li>Mission Control can’t see which message is pinned right now, so Unpin is always offered.</li>
        </ul>
        {readOnly && <SafeModeNote />}
        {mutation.error && <CopyableError message={errorText(mutation.error) ?? ''} />}
      </div>
      <div className="px-4 py-3 border-t border-mc-border flex flex-wrap items-center justify-end gap-2">
        <button data-autofocus onClick={close} className={CANCEL}>
          CANCEL
        </button>
        <button onClick={() => mutation.mutate(true)} disabled={readOnly || mutation.isPending} className={CANCEL}>
          UNPIN
        </button>
        <button onClick={() => mutation.mutate(false)} disabled={readOnly || mutation.isPending} className={LIVE}>
          {mutation.isPending ? 'WORKING...' : 'PIN'}
        </button>
      </div>
    </>
  );
};

/** Who a receipt names: the name wacli knows, or the number in the JID. */
function recipientLabel(receipt: RecipientReceipt): string {
  return receipt.name || receipt.jid.split('@')[0];
}

const ReceiptList: React.FC<{ title: string; receipts: RecipientReceipt[] }> = ({ title, receipts }) =>
  receipts.length === 0 ? null : (
    <div className="space-y-1">
      <div className="text-[10px] font-mono uppercase text-mc-textMuted">
        {title} ({receipts.length})
      </div>
      <ul className="rounded border border-mc-border divide-y divide-mc-border/40 max-h-48 overflow-y-auto">
        {receipts.map((receipt) => (
          <li key={receipt.jid} className="px-2 py-1.5 text-xs flex items-center justify-between gap-2">
            <span className="truncate text-mc-text" title={receipt.jid}>
              {recipientLabel(receipt)}
            </span>
            <span className="shrink-0 font-mono text-[10px] text-mc-textMuted">
              {receipt.status === 'played' ? 'played · ' : ''}
              {when(receipt.at)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );

/**
 * Who a message you sent reached, and who read it (wacli 0.29+). Read only:
 * it asks the local archive, so safe mode has no say.
 */
const ReceiptsBody: React.FC<{ action: Action; readOnly: boolean; close: () => void }> = ({ action, close }) => {
  const query = useQuery({
    queryKey: ['message-receipts', action.chatJid, action.msg.msgId],
    queryFn: () => api.getMessage({ chat: action.chatJid, id: action.msg.msgId }),
  });
  const receipts = query.data?.receipts ?? [];
  const read = receipts.filter((r) => r.status === 'read' || r.status === 'played');
  const deliveredOnly = receipts.filter((r) => r.status !== 'read' && r.status !== 'played');

  return (
    <>
      <div className="p-5 space-y-3">
        <Original msg={action.msg} label="Message" />
        {query.isPending ? (
          <p className="flex items-center gap-1.5 text-[11px] font-mono text-mc-textMuted">
            <Loader2 size={12} className="animate-spin" /> Reading receipts...
          </p>
        ) : query.error ? (
          <CopyableError message={errorText(query.error) ?? ''} />
        ) : receipts.length === 0 ? (
          <p className="text-[11px] font-mono text-mc-textMuted">
            Nobody has reported this message yet. Older messages may have no receipts stored at all.
          </p>
        ) : (
          <>
            <ReceiptList title="Read" receipts={read} />
            <ReceiptList title="Delivered" receipts={deliveredOnly} />
            {!action.chatJid.endsWith('@g.us') && (
              <p className="text-[11px] font-mono text-mc-textMuted">
                Someone with read receipts turned off shows as delivered.
              </p>
            )}
          </>
        )}
      </div>
      <div className="px-4 py-3 border-t border-mc-border flex items-center justify-end gap-2">
        <button data-autofocus onClick={close} className={CANCEL}>
          CLOSE
        </button>
      </div>
    </>
  );
};

/**
 * Answers a group message in a direct chat with whoever wrote it, quoting it
 * there. Text only: that is all wacli can send with a quote from another chat.
 */
const ReplyPrivatelyBody: React.FC<{ action: Action; readOnly: boolean; close: () => void }> = ({
  action,
  readOnly,
  close,
}) => {
  const settle = useSettle(close);
  const [draft, setDraft] = useState('');
  const author = action.msg.senderJid;
  const name = action.msg.senderName || author.split('@')[0];

  const mutation = useMutation({
    mutationFn: () =>
      api.sendText({
        to: author,
        chatName: name,
        message: draft,
        replyTo: action.msg.msgId,
        replyToChat: action.chatJid,
        confirm: true,
      }),
    onSuccess: () => settle(author),
  });

  const blocked = readOnly || !draft.trim() || mutation.isPending;
  const send = () => {
    if (!blocked) mutation.mutate();
  };

  return (
    <>
      <div className="p-5 space-y-3">
        <Original msg={action.msg} label={`${name} wrote`} />
        <label className="block space-y-1">
          <span className="text-[10px] font-mono uppercase text-mc-textMuted">Your private reply</span>
          <textarea
            data-autofocus
            value={draft}
            dir={detectTextDirection(draft)}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                send();
              }
            }}
            rows={4}
            className="w-full p-2 rounded border border-mc-border bg-mc-bg text-xs text-mc-text focus:outline-none focus:border-mc-accent resize-y text-start"
          />
        </label>
        <p className="text-[11px] font-mono text-mc-textMuted break-words">
          Goes only to <span className="text-mc-text">{name}</span> ({author}), with their message quoted. The
          group doesn’t see it.
        </p>
        <p className="text-[11px] font-mono text-mc-textMuted">
          Works for messages received since wacli 0.31, in groups where WhatsApp shares the author’s ID.
        </p>
        {readOnly && <SafeModeNote />}
        {mutation.error && <CopyableError message={errorText(mutation.error) ?? ''} />}
      </div>
      <div className="px-4 py-3 border-t border-mc-border flex items-center justify-end gap-2">
        <button onClick={close} className={CANCEL}>
          CANCEL
        </button>
        <button onClick={send} disabled={blocked} className={LIVE} title="Cmd/Ctrl+Enter">
          {mutation.isPending ? 'SENDING...' : 'SEND PRIVATELY'}
        </button>
      </div>
    </>
  );
};

const TITLES = {
  edit: { text: 'EDIT MESSAGE', icon: <Pencil size={15} className="text-mc-accent" /> },
  delete: { text: 'DELETE MESSAGE', icon: <Trash2 size={15} className="text-mc-danger" /> },
  forward: { text: 'FORWARD MESSAGE', icon: <Forward size={15} className="text-mc-accent" /> },
  history: { text: 'EDIT HISTORY', icon: <History size={15} className="text-mc-accent" /> },
  'fill-gap': { text: 'FETCH EARLIER MESSAGES', icon: <History size={15} className="text-mc-accent" /> },
  pin: { text: 'PIN MESSAGE', icon: <Pin size={15} className="text-mc-accent" /> },
  'reply-privately': { text: 'REPLY PRIVATELY', icon: <MessageSquareReply size={15} className="text-mc-accent" /> },
  receipts: { text: 'MESSAGE INFO', icon: <CheckCheck size={15} className="text-mc-accent" /> },
} as const;

const BODIES = {
  edit: EditBody,
  delete: DeleteBody,
  forward: ForwardBody,
  history: HistoryBody,
  'fill-gap': FillGapBody,
  pin: PinBody,
  receipts: ReceiptsBody,
  'reply-privately': ReplyPrivatelyBody,
} as const;

/**
 * Edit, delete, forward or pin one message. Each is the read-back step for its
 * change: the message as it stands, what will happen to it, and for a forward
 * the chat it goes to, all on screen before the button that does it. The same
 * dialog shows an edited message's earlier versions and who a sent message
 * reached, asks the phone for messages missing before one, and answers a group
 * message in private.
 */
export const MessageActionModal: React.FC = () => {
  const activeModal = useAppStore((s) => s.activeModal);
  const action = useAppStore((s) => s.messageAction);
  const openMessageAction = useAppStore((s) => s.openMessageAction);
  const open = activeModal === 'message-action' && action !== null;
  const close = () => openMessageAction(null);
  const dialogRef = useModalDialog<HTMLDivElement>(open, close);
  const { isReadOnly } = useSafeMode();

  if (!open || !action) return null;
  const title = TITLES[action.kind];
  const Body = BODIES[action.kind];

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="message-action-title"
        className="bg-mc-surface border border-mc-border rounded shadow-2xl w-full max-w-md flex flex-col font-sans max-h-full overflow-y-auto"
      >
        <div className="p-4 border-b border-mc-border flex items-center justify-between gap-3">
          <h2
            id="message-action-title"
            className="flex items-center gap-2 font-mono font-semibold text-sm text-mc-text min-w-0"
          >
            {title.icon}
            <span>{title.text}</span>
          </h2>
          <button onClick={close} aria-label="Close" className="p-1 text-mc-textMuted hover:text-mc-text rounded">
            <X size={16} />
          </button>
        </div>
        <p className="px-5 pt-3 text-[11px] font-mono text-mc-textMuted break-all">
          In: <span className="text-mc-text">{action.chatName}</span> ({action.chatJid})
        </p>
        {/* Keyed so a second message opened straight after starts clean. */}
        <Body key={`${action.kind}:${action.msg.msgId}`} action={action} readOnly={isReadOnly} close={close} />
      </div>
    </div>
  );
};
