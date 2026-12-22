import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client.ts';
import { useHealth } from './useHealth.ts';
import { useSleepMode } from './useSleepMode.ts';
import { wacliReadQueryOptions } from '../lib/queryOptions.ts';
import { isWacliReadyForReads } from '../lib/wacliReady.ts';

/** A roster changes rarely; the dialogs that show it ask again when reopened past this. */
const MEMBERS_STALE_MS = 5 * 60_000;

/**
 * A group's saved roster and the account's role in it, shared by Chat info and
 * the delete dialog under one key, so opening both costs one wacli read.
 * Nothing is asked for a direct chat, an older wacli, or a sleeping app.
 */
export function useGroupMembers(jid: string, enabled: boolean) {
  const { data: health } = useHealth();
  const { awake } = useSleepMode();
  const supported = health?.wacliCapabilities?.groupMembers === true;
  const isGroup = jid.endsWith('@g.us');

  const query = useQuery({
    queryKey: ['groupMembers', jid],
    queryFn: () => api.getGroupMembers({ jid }),
    staleTime: MEMBERS_STALE_MS,
    ...wacliReadQueryOptions(enabled && isGroup && supported && awake && isWacliReadyForReads(health)),
  });

  return { ...query, supported };
}
