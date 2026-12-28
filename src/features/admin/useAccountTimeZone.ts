import { useAdminUserChallenges } from '../../api/hooks/admin/useAdminUsers';
import { useFetchAllPages } from '../../api/hooks/useFetchAllPages';
import { activityTimeZone } from '../../domain/activity';
import { deviceTimeZone } from '../../domain/timeZones';

/**
 * Time zone an admin enters an account's activity in, as the account would:
 * the one its ongoing challenges (where it is an active participant) share,
 * the device's otherwise.
 */
export function useAccountTimeZone(userId: string, givenTimeZone: string | undefined) {
  const challenges = useAdminUserChallenges(userId, 'all');
  useFetchAllPages(challenges, true);
  const isPending = challenges.isPending || (challenges.hasNextPage && !challenges.isError);
  // A failed refresh keeps the zone of what is loaded: it fails only with
  // nothing loaded, or a page still missing.
  const isError =
    !isPending && (!challenges.data || (challenges.isError && challenges.hasNextPage));
  const ongoing = (challenges.data?.pages.flatMap((page) => page.items) ?? []).filter(
    (challenge) => challenge.status === 'ongoing' && challenge.deleted_at === null,
  );
  return {
    isPending,
    isError,
    error: challenges.error,
    refetch: () => void challenges.refetch(),
    timeZone:
      isPending || isError
        ? undefined
        : activityTimeZone(
            ongoing.map(({ timezone, participant_status }) => ({
              timezone,
              my_status: participant_status,
            })),
            givenTimeZone ?? deviceTimeZone(),
          ),
  };
}
