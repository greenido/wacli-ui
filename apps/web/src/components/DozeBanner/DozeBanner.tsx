import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useDozeStore } from '../../store/dozeStore.ts';
import { useSleepMode } from '../../hooks/useSleepMode.ts';
import { formatWhen } from '../../lib/scheduleTime.ts';

/**
 * Says this tab has dozed off from being left alone, and that it is only the
 * refreshing that stopped. Sleep says more, so while asleep this stays out of
 * the way and the sleep banner speaks for both.
 */
export const DozeBanner: React.FC = () => {
  const dozingSince = useDozeStore((s) => s.dozingSince);
  const setDozingSince = useDozeStore((s) => s.setDozingSince);
  const { sleeping } = useSleepMode();

  if (!dozingSince || sleeping) return null;

  return (
    <div
      role="status"
      aria-label="Dozing"
      className="min-h-7 bg-mc-surface border-b border-mc-border flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-0.5 text-[11px] font-mono text-mc-textMuted select-none"
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
        <Moon size={12} className="shrink-0" />
        <span className="font-semibold">DOZING SINCE {formatWhen(dozingSince)}</span>
        <span>· new messages still arrive; refreshes resume on your next click or key</span>
      </div>
      <button
        onClick={() => setDozingSince(null)}
        className="flex items-center gap-1.5 bg-mc-surfaceHover hover:bg-mc-border text-mc-text border border-mc-border px-2 py-0.5 rounded text-[11px] font-semibold transition-colors"
        title="Wake this tab: resume refreshing"
      >
        <Sun size={12} />
        <span>WAKE</span>
      </button>
    </div>
  );
};
