import { useEffect } from 'react';
import { ACTIVITY_EVENTS, WAKE_EVENTS } from '../lib/autoDoze.ts';
import { useDozeStore } from '../store/dozeStore.ts';
import { useSleepMode } from './useSleepMode.ts';

const LISTEN = { capture: true, passive: true } as const;

/**
 * Dozes this tab after the operator has left it alone for the chosen number of
 * minutes, and wakes it on their next click, key or touch. Mounted once, in App.
 *
 * Dozing only pauses this tab's polling (see useSleepEffects and
 * useChangeFeed); the daemon and the socket carry on, so new messages and
 * notifications still arrive. Time with the tab hidden counts as idle. Asleep,
 * doze has nothing to add, so it stands down and clears itself.
 *
 * Listeners are on the window in the capture phase, so a scroll inside a pane
 * (which does not bubble) and a click a component swallows still count.
 */
export function useAutoDoze(): void {
  const { enabled, minutes } = useDozeStore((s) => s.settings);
  const dozing = useDozeStore((s) => s.dozingSince !== null);
  const { sleeping } = useSleepMode();

  useEffect(() => {
    const { setDozingSince } = useDozeStore.getState();

    if (!enabled || sleeping) {
      if (dozing) setDozingSince(null);
      return;
    }

    if (dozing) {
      const wake = () => setDozingSince(null);
      for (const type of WAKE_EVENTS) window.addEventListener(type, wake, LISTEN);
      return () => {
        for (const type of WAKE_EVENTS) window.removeEventListener(type, wake, LISTEN);
      };
    }

    // Awake (or just woken): the clock starts now.
    const idleMs = minutes * 60_000;
    let last = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;

    // Activity only moves `last`; the timer catches up when it fires, so a
    // mouse in motion costs a timestamp per event and no timer churn.
    const check = () => {
      const remaining = last + idleMs - Date.now();
      if (remaining <= 0) setDozingSince(new Date().toISOString());
      else timer = setTimeout(check, remaining);
    };
    const touch = () => {
      last = Date.now();
    };

    timer = setTimeout(check, idleMs);
    for (const type of [...ACTIVITY_EVENTS, ...WAKE_EVENTS]) {
      window.addEventListener(type, touch, LISTEN);
    }
    return () => {
      clearTimeout(timer);
      for (const type of [...ACTIVITY_EVENTS, ...WAKE_EVENTS]) {
        window.removeEventListener(type, touch, LISTEN);
      }
    };
  }, [enabled, minutes, sleeping, dozing]);
}
