import { describe, it, expect, beforeEach } from 'vitest';
import { DEFAULT_AUTO_DOZE, clampDozeMinutes, loadAutoDoze, saveAutoDoze } from './autoDoze.ts';

describe('autoDoze settings', () => {
  beforeEach(() => localStorage.clear());

  it('is off at 5 minutes when nothing was saved', () => {
    expect(loadAutoDoze()).toEqual({ enabled: false, minutes: 5 });
    expect(DEFAULT_AUTO_DOZE.enabled).toBe(false);
  });

  it('reads back what was saved', () => {
    saveAutoDoze({ enabled: true, minutes: 12 });
    expect(loadAutoDoze()).toEqual({ enabled: true, minutes: 12 });
  });

  it('falls back to the default on a corrupt value', () => {
    localStorage.setItem('wacli_auto_doze', '{not json');
    expect(loadAutoDoze()).toEqual(DEFAULT_AUTO_DOZE);
  });

  it('keeps a saved value in range, and only a literal true turns it on', () => {
    localStorage.setItem('wacli_auto_doze', JSON.stringify({ enabled: 'yes', minutes: 9999 }));
    expect(loadAutoDoze()).toEqual({ enabled: false, minutes: 120 });
  });

  it('clamps minutes to whole numbers between 1 and 120', () => {
    expect(clampDozeMinutes(0)).toBe(1);
    expect(clampDozeMinutes(-3)).toBe(1);
    expect(clampDozeMinutes(500)).toBe(120);
    expect(clampDozeMinutes(7.6)).toBe(8);
    expect(clampDozeMinutes('15')).toBe(15);
    expect(clampDozeMinutes('abc')).toBe(5);
    expect(clampDozeMinutes(undefined)).toBe(5);
  });
});
