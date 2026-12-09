import React, { useState } from 'react';
import { Contact, Lock, Search, X } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../api/client.ts';
import { useAppStore } from '../../store/appStore.ts';
import { useModalDialog } from '../../hooks/useModalDialog.ts';
import { useSafeMode } from '../../hooks/useSafeMode.ts';
import { useHealth } from '../../hooks/useHealth.ts';
import { useSleepMode } from '../../hooks/useSleepMode.ts';
import { useDebouncedValue } from '../../hooks/useDebouncedValue.ts';
import { wacliReadQueryOptions } from '../../lib/queryOptions.ts';
import { isWacliReadyForReads } from '../../lib/wacliReady.ts';
import { jidUser } from '../../lib/mentions.ts';
import { CopyableError } from '../CopyableError/CopyableError.tsx';
import type { UnifiedChat } from '../../types.ts';

const INPUT =
  'w-full bg-mc-bg border border-mc-border rounded px-2.5 py-1.5 text-xs text-mc-text placeholder-mc-textMuted/60 focus:outline-none focus:border-mc-accent';

/** International, 7–15 digits: what WhatsApp can put on a card. The server checks again. */
function phoneLooksValid(phone: string): boolean {
  const trimmed = phone.trim();
  const digits = trimmed.replace(/\D/g, '').length;
  return /^\+?[\d\s().-]+$/.test(trimmed) && digits >= 7 && digits <= 15;
}

/** A person from a one-to-one chat; groups and channels have no number to share. */
function isPerson(chat: UnifiedChat): boolean {
  return chat.kind === 'dm' && chat.jid.endsWith('@s.whatsapp.net');
}

/**
 * Sends a WhatsApp contact card to the open chat (wacli 0.28+). The card is
 * filled from a one-to-one chat or typed in, and shown in full before the
 * button that sends it, as every send in the console is.
 */
export const ShareContactModal: React.FC = () => {
  const activeModal = useAppStore((s) => s.activeModal);
  const selectedChat = useAppStore((s) => s.selectedChat);
  const setActiveModal = useAppStore((s) => s.setActiveModal);
  const open = activeModal === 'share-contact' && selectedChat !== null;
  const close = () => setActiveModal(null);
  const dialogRef = useModalDialog<HTMLDivElement>(open, close);

  if (!open || !selectedChat) return null;
  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-contact-title"
        className="bg-mc-surface border border-mc-border rounded shadow-2xl w-full max-w-md flex flex-col font-sans max-h-full overflow-y-auto"
      >
        <div className="p-4 border-b border-mc-border flex items-center justify-between gap-3">
          <h2 id="share-contact-title" className="flex items-center gap-2 font-mono font-semibold text-sm text-mc-text">
            <Contact size={15} className="text-mc-accent" />
            <span>SHARE CONTACT CARD</span>
          </h2>
          <button onClick={close} aria-label="Close" className="p-1 text-mc-textMuted hover:text-mc-text rounded">
            <X size={16} />
          </button>
        </div>
        {/* Keyed so a card started for one chat never carries into another. */}
        <ShareContactBody key={selectedChat.jid} chat={selectedChat} close={close} />
      </div>
    </div>
  );
};

const ShareContactBody: React.FC<{ chat: UnifiedChat; close: () => void }> = ({ chat, close }) => {
  const queryClient = useQueryClient();
  const { isReadOnly } = useSafeMode();
  const { data: health } = useHealth();
  const { awake } = useSleepMode();

  const [query, setQuery] = useState('');
  const debounced = useDebouncedValue(query.trim(), 250);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [org, setOrg] = useState('');

  const { data: people = [], isLoading } = useQuery({
    queryKey: ['contactCardPeople', debounced],
    queryFn: () => api.getChats({ query: debounced || undefined, limit: debounced ? 25 : 50 }),
    // Not the recipient: sending someone their own card is never the point.
    select: (chats) => chats.filter((c) => isPerson(c) && c.jid !== chat.jid),
    ...wacliReadQueryOptions(awake && isWacliReadyForReads(health)),
  });

  const pick = (person: UnifiedChat) => {
    setName(person.name);
    setPhone(`+${jidUser(person.jid)}`);
  };

  const mutation = useMutation({
    mutationFn: () =>
      api.sendContact({
        to: chat.jid,
        name: name.trim(),
        phones: [phone.trim()],
        ...(org.trim() && { org: org.trim() }),
        chatName: chat.name,
        confirm: true,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['messages', chat.jid] });
      void queryClient.invalidateQueries({ queryKey: ['chats'] });
      void queryClient.invalidateQueries({ queryKey: ['activity'] });
      close();
    },
  });

  const ready = Boolean(name.trim()) && phoneLooksValid(phone);

  return (
    <>
      <div className="p-5 space-y-3">
        <p className="text-[11px] font-mono text-mc-textMuted break-all">
          To: <span className="text-mc-text">{chat.name}</span> ({chat.jid})
        </p>

        <div className="space-y-1.5">
          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-2.5 text-mc-textMuted" />
            <input
              data-autofocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Fill from a chat..."
              aria-label="Search people to share"
              className={`${INPUT} pl-8`}
            />
          </div>
          <ul
            aria-label="People to share"
            className="max-h-32 overflow-y-auto rounded border border-mc-border divide-y divide-mc-border/40"
          >
            {isLoading && <li className="p-2 text-[11px] font-mono text-mc-textMuted">Loading chats...</li>}
            {!isLoading && people.length === 0 && (
              <li className="p-2 text-[11px] font-mono text-mc-textMuted">No one-to-one chats match.</li>
            )}
            {people.map((person) => (
              <li key={person.jid}>
                <button
                  type="button"
                  onClick={() => pick(person)}
                  className="w-full px-2 py-1.5 text-xs text-left text-mc-text hover:bg-mc-surfaceHover flex items-center justify-between gap-2"
                >
                  <span className="truncate">{person.name}</span>
                  <span className="shrink-0 font-mono text-[10px] text-mc-textMuted">+{jidUser(person.jid)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>

        <label className="block space-y-1">
          <span className="text-[10px] font-mono uppercase text-mc-textMuted">Name on the card</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={200} className={INPUT} />
        </label>
        <label className="block space-y-1">
          <span className="text-[10px] font-mono uppercase text-mc-textMuted">Phone (international)</span>
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+1 555 0100"
            inputMode="tel"
            className={INPUT}
          />
        </label>
        <label className="block space-y-1">
          <span className="text-[10px] font-mono uppercase text-mc-textMuted">Organization (optional)</span>
          <input value={org} onChange={(e) => setOrg(e.target.value)} maxLength={200} className={INPUT} />
        </label>

        {/* The read-back: the card as it will arrive. */}
        {ready && (
          <div className="p-2.5 rounded border border-mc-accent/40 bg-mc-accent/5 text-xs space-y-0.5">
            <div className="text-mc-text font-semibold">{name.trim()}</div>
            <div className="font-mono text-mc-textMuted">{phone.trim()}</div>
            {org.trim() && <div className="text-mc-textMuted">{org.trim()}</div>}
          </div>
        )}
        {phone.trim() && !phoneLooksValid(phone) && (
          <p className="text-[11px] font-mono text-mc-danger">
            Use an international number with 7 to 15 digits, like +1 555 0100.
          </p>
        )}

        {isReadOnly && (
          <p className="flex items-start gap-1.5 text-[11px] text-mc-safe font-mono">
            <Lock size={12} className="shrink-0 mt-0.5" />
            <span>Safe mode is on. Unlock live sends to share a contact.</span>
          </p>
        )}
        {mutation.error && (
          <CopyableError message={mutation.error instanceof Error ? mutation.error.message : String(mutation.error)} />
        )}
      </div>
      <div className="px-4 py-3 border-t border-mc-border flex items-center justify-end gap-2">
        <button
          onClick={close}
          className="px-3 py-1.5 rounded text-xs font-mono text-mc-textMuted border border-mc-border hover:text-mc-text hover:bg-mc-surfaceHover transition-colors"
        >
          CANCEL
        </button>
        <button
          onClick={() => mutation.mutate()}
          disabled={isReadOnly || !ready || mutation.isPending}
          className="px-3 py-1.5 rounded text-xs font-mono font-bold transition-all disabled:opacity-40 disabled:cursor-not-allowed bg-mc-live/20 text-mc-live border border-mc-live/60 hover:bg-mc-live/30"
        >
          {mutation.isPending ? 'SENDING...' : 'SEND CARD'}
        </button>
      </div>
    </>
  );
};
