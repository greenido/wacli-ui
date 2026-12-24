import { useMemo } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { api } from '../../api/client.ts';
import { POLL_ACTIVITY_MS } from '../../lib/queryOptions.ts';
import type { ActivityPage } from '../../types.ts';

type ActivityLog = InfiniteData<ActivityPage, string | undefined>;

/** Apart from ['activity'], so invalidating that refreshes the newest page alone. */
const LOADED_KEY = ['activity-loaded'];

/**
 * The rows loaded so far, brought up to date with a newly read first page.
 *
 * Every page keeps its cursor, so scrolling carries on from where it was. A
 * first page that shares no row with what is loaded leaves a gap of unknown
 * size between the two, so the list starts over from it.
 */
export function foldNewest(loaded: ActivityLog | undefined, newest: ActivityPage): ActivityLog {
  const loadedIds = new Set(loaded?.pages.flatMap((page) => page.items.map((row) => row.id)));
  const meets = newest.items.some((row) => loadedIds.has(row.id));
  if (!loaded || !meets || newest.nextCursor === null) return { pages: [newest], pageParams: [undefined] };

  const newestIds = new Set(newest.items.map((row) => row.id));
  return {
    ...loaded,
    pages: loaded.pages.map((page, i) => {
      const rest = page.items.filter((row) => !newestIds.has(row.id));
      return { ...page, items: i === 0 ? [...newest.items, ...rest] : rest };
    }),
  };
}

/**
 * The send log: the newest page, polled, and older ones as they are scrolled to.
 *
 * As one infinite query, every poll and every send read back each page scrolled
 * through, one request after another. Only the newest rows ever change, so only
 * they are read again.
 */
export function useActivityLog(isOnScreen: boolean) {
  const queryClient = useQueryClient();

  const newest = useQuery({
    queryKey: ['activity'],
    queryFn: async () => {
      const page = await api.getActivity({});
      queryClient.setQueryData<ActivityLog>(LOADED_KEY, (loaded) => foldNewest(loaded, page));
      return page;
    },
    // Polled while the log is on screen; switching back refetches it if stale.
    refetchInterval: isOnScreen ? POLL_ACTIVITY_MS : false,
  });

  const loaded = useInfiniteQuery({
    queryKey: LOADED_KEY,
    queryFn: ({ pageParam }) => api.getActivity({ before: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    // Filled by the query above, and by fetchNextPage; never refetched whole.
    enabled: false,
  });

  // Folded again here: a page that was loading while the newest one landed is
  // put back on top of the rows as they were before it.
  const rows = useMemo(
    () => (newest.data ? foldNewest(loaded.data, newest.data).pages.flatMap((page) => page.items) : []),
    [loaded.data, newest.data]
  );

  return {
    rows,
    total: newest.data?.total ?? 0,
    isPending: newest.isPending,
    hasNextPage: loaded.hasNextPage,
    isFetchingNextPage: loaded.isFetchingNextPage,
    fetchNextPage: loaded.fetchNextPage,
  };
}
