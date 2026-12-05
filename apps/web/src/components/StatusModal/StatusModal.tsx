import React, { useEffect, useMemo, useState } from 'react';
import { CircleDashed, X, ShieldAlert, Type, Image as ImageIcon, CheckCircle2 } from 'lucide-react';
import { api } from '../../api/client.ts';
import { useAppStore } from '../../store/appStore.ts';
import { useModalDialog } from '../../hooks/useModalDialog.ts';
import { useSafeMode } from '../../hooks/useSafeMode.ts';
import { CopyableError } from '../CopyableError/CopyableError.tsx';

/** WhatsApp's own cap on a text status. */
const MAX_TEXT = 700;

const STATUS_COLORS = [
  '#1F7A5C',
  '#2F5BD3',
  '#7A3FC4',
  '#C43F7A',
  '#D2552B',
  '#B8860B',
  '#37474F',
  '#111111',
] as const;

/**
 * The text-status fonts offered, by WhatsApp's font number. The preview only
 * approximates them: the phone draws its own typefaces.
 */
const STATUS_FONTS: ReadonlyArray<{ value: number | null; label: string; css: React.CSSProperties }> = [
  { value: null, label: 'Default', css: {} },
  { value: 6, label: 'Bold', css: { fontWeight: 700 } },
  { value: 2, label: 'Script', css: { fontFamily: 'cursive' } },
  { value: 8, label: 'Serif', css: { fontFamily: 'Georgia, serif' } },
  { value: 10, label: 'Typewriter', css: { fontFamily: '"Courier New", monospace', fontWeight: 700 } },
];

type Kind = 'text' | 'media';
type Step = 'compose' | 'confirm' | 'sending' | 'done';

/**
 * Posts a WhatsApp status update. Mounted only while open, so each opening
 * starts from a blank draft.
 */
export const StatusModal: React.FC = () => {
  const activeModal = useAppStore((s) => s.activeModal);
  if (activeModal !== 'status') return null;
  return <StatusDialog />;
};

const StatusDialog: React.FC = () => {
  const setActiveModal = useAppStore((s) => s.setActiveModal);
  const close = () => setActiveModal(null);
  const dialogRef = useModalDialog<HTMLDivElement>(true, close);
  const { isReadOnly, setSafeMode } = useSafeMode();

  const [kind, setKind] = useState<Kind>('text');
  const [text, setText] = useState('');
  const [color, setColor] = useState<string>(STATUS_COLORS[0]);
  const [fontIndex, setFontIndex] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [step, setStep] = useState<Step>('compose');
  const [error, setError] = useState<string | null>(null);

  const previewUrl = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const trimmed = text.trim();
  const ready = kind === 'text' ? trimmed.length > 0 : file !== null;
  const font = STATUS_FONTS[fontIndex];
  const busy = step === 'sending';

  const editDraft = (apply: () => void) => {
    apply();
    setError(null);
    if (step === 'confirm') setStep('compose');
  };

  const post = async () => {
    setStep('sending');
    setError(null);
    // Confirming a post is the decision to go live, as it is for a send.
    if (isReadOnly) {
      try {
        await setSafeMode(false);
      } catch (err: unknown) {
        setStep('confirm');
        setError(err instanceof Error ? err.message : String(err));
        return;
      }
    }

    const form = new FormData();
    form.append('confirm', 'true');
    if (trimmed) form.append('message', trimmed);
    if (kind === 'media' && file) {
      form.append('file', file, file.name);
    } else {
      form.append('backgroundColor', color);
      if (font.value !== null) form.append('font', String(font.value));
    }

    try {
      await api.sendStatus(form);
      setStep('done');
    } catch (err: unknown) {
      setStep('confirm');
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const tabClass = (active: boolean) =>
    `flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-mono transition-colors ${
      active
        ? 'bg-mc-accent/15 text-mc-accent border border-mc-accent/40 font-semibold'
        : 'text-mc-textMuted hover:text-mc-text border border-transparent hover:bg-mc-surfaceHover'
    }`;

  return (
    <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="status-title"
        className="bg-mc-surface border border-mc-border rounded shadow-2xl w-full max-w-lg flex flex-col max-h-[90vh] font-mono text-xs"
      >
        <div className="p-4 border-b border-mc-border flex items-center justify-between">
          <h2 id="status-title" className="flex items-center gap-2 text-mc-accent font-semibold">
            <CircleDashed size={15} />
            <span>POST STATUS</span>
          </h2>
          <button onClick={close} aria-label="Close status dialog" className="p-1 text-mc-textMuted hover:text-mc-text rounded">
            <X size={16} />
          </button>
        </div>

        {step === 'done' ? (
          <div className="p-6 flex flex-col items-center gap-3 text-center">
            <CheckCircle2 size={28} className="text-mc-live" />
            <p className="text-sm text-mc-text font-sans">Posted to your status.</p>
            <p className="text-[11px] text-mc-textMuted font-sans">It disappears from WhatsApp after 24 hours.</p>
            <button
              autoFocus
              onClick={close}
              className="mt-2 px-4 py-1.5 rounded bg-mc-accent text-mc-onAccent font-bold hover:opacity-90"
            >
              DONE
            </button>
          </div>
        ) : (
          <div className="p-4 space-y-3 overflow-y-auto">
            <div role="tablist" aria-label="Status type" className="flex gap-1">
              <button
                role="tab"
                aria-selected={kind === 'text'}
                onClick={() => editDraft(() => setKind('text'))}
                disabled={busy}
                className={tabClass(kind === 'text')}
              >
                <Type size={12} /> TEXT
              </button>
              <button
                role="tab"
                aria-selected={kind === 'media'}
                onClick={() => editDraft(() => setKind('media'))}
                disabled={busy}
                className={tabClass(kind === 'media')}
              >
                <ImageIcon size={12} /> PHOTO / VIDEO
              </button>
            </div>

            {kind === 'text' ? (
              <>
                <div
                  data-testid="status-preview"
                  className="rounded aspect-[4/3] max-h-56 w-full flex items-center justify-center p-6 text-center text-white text-lg leading-snug break-words whitespace-pre-wrap overflow-hidden"
                  style={{ backgroundColor: color, ...font.css }}
                >
                  {trimmed || <span className="opacity-60">Type a status</span>}
                </div>
                <textarea
                  autoFocus
                  aria-label="Status text"
                  value={text}
                  maxLength={MAX_TEXT}
                  disabled={busy}
                  onChange={(e) => editDraft(() => setText(e.target.value))}
                  rows={3}
                  placeholder="What's on your mind?"
                  className="w-full bg-mc-bg border border-mc-border rounded p-2 text-xs text-mc-text placeholder-mc-textMuted/60 focus:outline-none focus:border-mc-accent font-sans resize-none"
                />
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div role="radiogroup" aria-label="Background colour" className="flex gap-1.5">
                    {STATUS_COLORS.map((c) => (
                      <button
                        key={c}
                        role="radio"
                        aria-checked={color === c}
                        aria-label={`Background ${c}`}
                        disabled={busy}
                        onClick={() => editDraft(() => setColor(c))}
                        className={`w-5 h-5 rounded-full border-2 ${
                          color === c ? 'border-mc-text ring-1 ring-mc-accent' : 'border-transparent'
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                  <label className="flex items-center gap-1.5 text-mc-textMuted">
                    FONT
                    <select
                      value={fontIndex}
                      disabled={busy}
                      onChange={(e) => editDraft(() => setFontIndex(Number(e.target.value)))}
                      className="bg-mc-bg border border-mc-border rounded px-1.5 py-1 text-mc-text focus:outline-none focus:border-mc-accent"
                    >
                      {STATUS_FONTS.map((f, i) => (
                        <option key={f.label} value={i}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="text-right text-[10px] text-mc-textMuted">
                  {text.length}/{MAX_TEXT}
                </div>
              </>
            ) : (
              <>
                {file && previewUrl ? (
                  <div className="rounded bg-black flex items-center justify-center max-h-56 overflow-hidden">
                    {file.type.startsWith('video/') ? (
                      <video src={previewUrl} controls muted className="max-h-56" />
                    ) : (
                      <img src={previewUrl} alt="Status preview" className="max-h-56 object-contain" />
                    )}
                  </div>
                ) : null}
                <input
                  type="file"
                  aria-label="Photo or video"
                  accept="image/*,video/*"
                  disabled={busy}
                  onChange={(e) => editDraft(() => setFile(e.target.files?.[0] ?? null))}
                  className="w-full text-mc-textMuted file:mr-3 file:px-2 file:py-1 file:rounded file:border file:border-mc-border file:bg-mc-bg file:text-mc-text file:font-mono file:text-[11px]"
                />
                <textarea
                  aria-label="Caption"
                  value={text}
                  maxLength={MAX_TEXT}
                  disabled={busy}
                  onChange={(e) => editDraft(() => setText(e.target.value))}
                  rows={2}
                  placeholder="Add a caption (optional)"
                  className="w-full bg-mc-bg border border-mc-border rounded p-2 text-xs text-mc-text placeholder-mc-textMuted/60 focus:outline-none focus:border-mc-accent font-sans resize-none"
                />
              </>
            )}

            {error && <CopyableError message={error} />}

            {step === 'compose' ? (
              <div className="flex justify-end">
                <button
                  disabled={!ready}
                  onClick={() => setStep('confirm')}
                  className="px-4 py-1.5 rounded bg-mc-accent text-mc-onAccent font-bold disabled:opacity-40 disabled:cursor-not-allowed hover:opacity-90"
                >
                  POST…
                </button>
              </div>
            ) : (
              <div className="p-3 bg-mc-bg rounded border border-mc-live/50 space-y-2.5">
                {isReadOnly && (
                  <div className="flex items-start gap-2 text-mc-safe">
                    <ShieldAlert size={14} className="shrink-0 mt-0.5" />
                    <span className="font-sans text-[11px]">
                      Safe read-only mode is on. Posting switches to Live mode.
                    </span>
                  </div>
                )}
                <p className="font-sans text-[11px] text-mc-text">
                  Everyone your phone&apos;s status privacy allows will see this for 24 hours.
                </p>
                <div className="flex justify-end gap-2">
                  <button
                    disabled={busy}
                    onClick={() => setStep('compose')}
                    className="px-3 py-1.5 rounded border border-mc-border text-mc-textMuted hover:text-mc-text disabled:opacity-40"
                  >
                    BACK
                  </button>
                  <button
                    autoFocus
                    disabled={busy}
                    onClick={() => void post()}
                    className="px-4 py-1.5 rounded bg-mc-live text-mc-onLive font-bold disabled:opacity-60 hover:opacity-90"
                  >
                    {busy ? 'POSTING…' : 'POST TO STATUS'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
