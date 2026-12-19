import { useMemo } from 'react';
import { useAdminChallenge } from '../../api/hooks/admin/useAdminChallenges';
import {
  useAdminUserActivities,
  useAdminUserChallenges,
} from '../../api/hooks/admin/useAdminUsers';
import { useWods } from '../../api/hooks/useChallenges';
import { useAllPages } from '../../api/hooks/useFetchAllPages';
import type { Division } from '../../domain/schemas/profile';
import type { WodSource } from '../activities/wodSource';

/**
 * The CrossFit challenges, weeks, WODs and sessions of the account an admin
 * enters a session for. Its challenges are those of the account, deleted
 * ones left out, its participation as `my_status`; its sessions of a week
 * are read on every page of its activities (the route has no bounds), kept
 * within `[from, to)`, its `division` that of the account. The same source
 * while the account stays.
 */
export function useAccountWodSource(userId: string, division: Division | null): WodSource {
  return useMemo(
    () => ({
      useChallenges: () => {
        const all = useAllPages(useAdminUserChallenges(userId, 'all'), true);
        return {
          ...all,
          challenges: all.items
            .filter((challenge) => challenge.deleted_at === null)
            .map(({ participant_status, ...challenge }) => ({
              ...challenge,
              my_status: participant_status,
            })),
        };
      },
      useChallenge: (challengeId) => useAdminChallenge(challengeId),
      useWods,
      useSessionsBetween: (from, to) => {
        // Not asked while the week is unknown: then pending, never read by the section.
        const asked = from !== undefined && to !== undefined;
        const all = useAllPages(useAdminUserActivities(userId, 'all', asked), asked);
        const start = Date.parse(from ?? '');
        const end = Date.parse(to ?? '');
        return {
          ...all,
          data: all.whole
            ? all.items.filter((session) => {
                const time = Date.parse(session.started_at);
                return time >= start && time < end;
              })
            : undefined,
        };
      },
      useDivision: () => division,
    }),
    [userId, division],
  );
}
