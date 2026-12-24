import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useActivityLog } from './useActivityLog.ts';
import type { ActivityPage, SendLogEntry } from '../../types.ts';

const getActivity = vi.hoisted(() => vi.fn());
vi.mock('../../api/client.ts', () => ({ api: { getActivity }, ApiClientError: class extends Error {} }));

/** The server's log, newest last; ids sort the way they were sent. */
let sent: SendLogEntry[] = [];

function send(status: SendLogEntry['status'] = 'success') {
  const n = sent.length + 1;
  sent.push({ id: `s${n}`, timestamp: new Date(n * 1000).toISOString(), to: 'x', message: `m${n}`, status });
}

function page({ before }: { before?: string }): ActivityPage {
  const all = [...sent].reverse();
  const from = before ? all.findIndex((row) => row.id === before) + 1 : 0;
  const items = all.slice(from, from + 10).map((row) => ({ ...row }));
  return { items, nextCursor: from + 10 < all.length ? items[items.length - 1].id : null, total: all.length };
}

function start() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useActivityLog(true), { wrapper });
  const more = () => act(async () => void (await result.current.fetchNextPage()));
  const refresh = () => act(() => client.invalidateQueries({ queryKey: ['activity'] }));
  return { result, more, refresh };
}

const ids = (rows: SendLogEntry[]) => rows.map((row) => row.id);
const newestFirst = (count: number) => ids([...sent].reverse()).slice(0, count);

describe('useActivityLog', () => {
  beforeEach(() => {
    sent = [];
    for (let i = 0; i < 510; i++) send();
    getActivity.mockReset();
    getActivity.mockImplementation(async (params) => page(params));
  });

  it('reads one page of ten to begin with, and counts them all', async () => {
    const { result } = start();
    await waitFor(() => expect(result.current.rows).toHaveLength(10));
    expect(result.current.total).toBe(510);
    expect(result.current.hasNextPage).toBe(true);
    expect(getActivity).toHaveBeenCalledTimes(1);
  });

  it('refreshes with one request however far it was scrolled, and keeps the place', async () => {
    const { result, more, refresh } = start();
    await waitFor(() => expect(result.current.rows).toHaveLength(10));
    await more();
    await more();
    await waitFor(() => expect(result.current.rows).toHaveLength(30));
    getActivity.mockClear();

    send();
    await refresh();

    await waitFor(() => expect(result.current.rows).toHaveLength(31));
    expect(getActivity).toHaveBeenCalledExactlyOnceWith({});
    expect(ids(result.current.rows)).toEqual(newestFirst(31));

    await more();
    await waitFor(() => expect(result.current.rows).toHaveLength(41));
    expect(ids(result.current.rows)).toEqual(newestFirst(41));
  });

  it('shows a send settling', async () => {
    send('pending');
    const { result, refresh } = start();
    await waitFor(() => expect(result.current.rows[0]?.status).toBe('pending'));
    sent[sent.length - 1].status = 'success';
    await refresh();
    await waitFor(() => expect(result.current.rows[0].status).toBe('success'));
  });

  it('keeps every row through many sends, a few at a time', async () => {
    const { result, refresh } = start();
    await waitFor(() => expect(result.current.rows).toHaveLength(10));
    for (let i = 0; i < 25; i++) {
      send();
      if (i % 5 === 4) await refresh();
    }
    await waitFor(() => expect(ids(result.current.rows)).toEqual(newestFirst(35)));
  });

  it('starts over rather than hide a gap when more came than one page holds', async () => {
    const { result, more, refresh } = start();
    await waitFor(() => expect(result.current.rows).toHaveLength(10));
    await more();
    for (let i = 0; i < 12; i++) send();
    await refresh();
    await waitFor(() => expect(ids(result.current.rows)).toEqual(newestFirst(10)));
    await more();
    await waitFor(() => expect(ids(result.current.rows)).toEqual(newestFirst(20)));
  });

  it('loses nothing sent while an older page was loading', async () => {
    const { result, refresh } = start();
    await waitFor(() => expect(result.current.rows).toHaveLength(10));
    let release = () => {};
    getActivity.mockImplementationOnce(async (params) => {
      await new Promise<void>((resolve) => (release = resolve));
      return page(params);
    });
    let loading: Promise<unknown> = Promise.resolve();
    act(() => void (loading = result.current.fetchNextPage()));
    send();
    await refresh();
    await act(async () => {
      release();
      await loading;
    });
    await waitFor(() => expect(ids(result.current.rows)).toEqual(newestFirst(21)));
  });

  it('is empty, and done, with nothing sent', async () => {
    sent = [];
    const { result } = start();
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(result.current.rows).toEqual([]);
    expect(result.current.hasNextPage).toBe(false);
  });
});
