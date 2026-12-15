import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider, focusManager } from '@tanstack/react-query';
import { useAutoDoze } from './useAutoDoze.ts';
import { useSleepEffects } from './useSleepMode.ts';
import { useDozeStore } from '../store/dozeStore.ts';
import type { SleepState } from '../types.ts';

vi.mock('../api/client.ts', () => ({
  api: { getSleep: vi.fn(), setSleep: vi.fn() },
}));

const AWAKE: SleepState = { sleeping: false, since: null };
const ASLEEP: SleepState = { sleeping: true, since: '2026-12-15T09:00:00.000Z' };
const MINUTE = 60_000;

let client: QueryClient;

/** Seeds the sleep answer, which is never stale, so nothing is fetched. */
function mount(sleep: SleepState = AWAKE) {
  client.setQueryData(['sleep'], sleep);
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(
    () => {
      useAutoDoze();
      useSleepEffects();
    },
    { wrapper }
  );
}

const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const dozing = () => useDozeStore.getState().dozingSince !== null;

describe('useAutoDoze', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    useDozeStore.setState({ settings: { enabled: true, minutes: 5 }, dozingSince: null });
    focusManager.setFocused(undefined);
  });

  afterEach(() => {
    client.clear();
    vi.useRealTimers();
    useDozeStore.setState({ settings: { enabled: false, minutes: 5 }, dozingSince: null });
    focusManager.setFocused(undefined);
  });

  it('dozes after the chosen idle minutes, and pauses polling', () => {
    mount();
    advance(5 * MINUTE - 1);
    expect(dozing()).toBe(false);

    advance(1);
    expect(dozing()).toBe(true);
    expect(focusManager.isFocused()).toBe(false);
  });

  it('starts the clock over on mouse movement and scrolling', () => {
    mount();
    advance(4 * MINUTE);
    fireEvent.pointerMove(window);
    advance(4 * MINUTE);
    // A scroll inside a pane does not bubble; the capture listener still sees it.
    fireEvent.scroll(document.body);
    advance(4 * MINUTE);
    expect(dozing()).toBe(false);

    advance(1 * MINUTE);
    expect(dozing()).toBe(true);
  });

  it('wakes on a click or a key, but not on a mouse nudge or a scroll', () => {
    mount();
    advance(5 * MINUTE);
    expect(dozing()).toBe(true);

    fireEvent.pointerMove(window);
    fireEvent.wheel(window);
    expect(dozing()).toBe(true);

    fireEvent.keyDown(window, { key: 'a' });
    expect(dozing()).toBe(false);
    expect(focusManager.isFocused()).toBe(true);

    advance(5 * MINUTE);
    expect(dozing()).toBe(true);
    fireEvent.pointerDown(document.body);
    expect(dozing()).toBe(false);
  });

  it('gives a woken tab the full idle time again', () => {
    mount();
    advance(5 * MINUTE);
    fireEvent.pointerDown(window);

    advance(5 * MINUTE - 1);
    expect(dozing()).toBe(false);
    advance(1);
    expect(dozing()).toBe(true);
  });

  it('never dozes while switched off', () => {
    useDozeStore.setState({ settings: { enabled: false, minutes: 5 } });
    mount();
    advance(60 * MINUTE);
    expect(dozing()).toBe(false);
  });

  it('wakes a dozing tab when switched off', () => {
    mount();
    advance(5 * MINUTE);
    expect(dozing()).toBe(true);

    act(() => useDozeStore.getState().setSettings({ enabled: false, minutes: 5 }));
    expect(dozing()).toBe(false);
  });

  it('stands down while asleep: sleep already pauses everything', () => {
    mount(ASLEEP);
    advance(60 * MINUTE);
    expect(dozing()).toBe(false);
  });

  it('follows a change of minutes', () => {
    mount();
    act(() => useDozeStore.getState().setSettings({ enabled: true, minutes: 1 }));
    advance(1 * MINUTE);
    expect(dozing()).toBe(true);
  });
});
