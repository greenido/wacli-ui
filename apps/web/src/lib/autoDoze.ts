/**
 * Auto-doze: a tab nobody has touched for a while stops polling.
 *
 * Unlike sleep, this is the browser's business alone. The daemon keeps
 * running, pushes keep landing (new messages, notifications), and the setting
 * lives in this browser, so every tab and every browser decides for itself.
 */
export interface AutoDozeSettings {
  enabled: boolean;
  /** Idle minutes before the tab dozes. */
  minutes: number;
}

export const AUTO_DOZE_MIN_MINUTES = 1;
export const AUTO_DOZE_MAX_MINUTES = 120;

/** Off by default, so an upgrade does not change how an existing console behaves. */
export const DEFAULT_AUTO_DOZE: AutoDozeSettings = { enabled: false, minutes: 5 };

const STORAGE_KEY = 'wacli_auto_doze';

/** Whole minutes within the allowed range; anything unreadable is the default. */
export function clampDozeMinutes(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return DEFAULT_AUTO_DOZE.minutes;
  return Math.min(AUTO_DOZE_MAX_MINUTES, Math.max(AUTO_DOZE_MIN_MINUTES, Math.round(n)));
}

export function loadAutoDoze(): AutoDozeSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AUTO_DOZE };
    const parsed = JSON.parse(raw) as Partial<AutoDozeSettings>;
    return { enabled: parsed.enabled === true, minutes: clampDozeMinutes(parsed.minutes) };
  } catch {
    return { ...DEFAULT_AUTO_DOZE };
  }
}

export function saveAutoDoze(settings: AutoDozeSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Storage unavailable: the setting still applies until the page reloads.
  }
}

/**
 * Input that means someone is at the tab, so the idle clock starts over.
 * Moving the mouse or scrolling counts: reading a long thread is using it.
 */
export const ACTIVITY_EVENTS = ['pointermove', 'wheel', 'scroll'] as const;

/**
 * Input that also wakes a dozing tab. Only a deliberate touch does, so a
 * nudged mouse or a trackpad brush does not.
 */
export const WAKE_EVENTS = ['pointerdown', 'keydown', 'touchstart'] as const;
