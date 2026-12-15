import { create } from 'zustand';
import {
  clampDozeMinutes,
  loadAutoDoze,
  saveAutoDoze,
  type AutoDozeSettings,
} from '../lib/autoDoze.ts';

interface DozeState {
  /** This browser's auto-doze preference. */
  settings: AutoDozeSettings;
  /** When this tab dozed off, ISO 8601, or null while it is awake. Per tab. */
  dozingSince: string | null;
  setSettings: (settings: AutoDozeSettings) => void;
  setDozingSince: (since: string | null) => void;
}

export const useDozeStore = create<DozeState>((set) => ({
  settings: loadAutoDoze(),
  dozingSince: null,
  setSettings: (settings) => {
    const next = { enabled: settings.enabled, minutes: clampDozeMinutes(settings.minutes) };
    saveAutoDoze(next);
    set({ settings: next });
  },
  setDozingSince: (dozingSince) => set({ dozingSince }),
}));
