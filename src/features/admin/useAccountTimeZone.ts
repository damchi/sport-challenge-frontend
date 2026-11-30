import { useAdminChallengesById } from '../../api/hooks/admin/useAdminChallenges';
import { useAdminUserChallenges } from '../../api/hooks/admin/useAdminUsers';
import { useFetchAllPages } from '../../api/hooks/useFetchAllPages';
import { activityTimeZone } from '../../domain/activity';
import { deviceTimeZone } from '../../domain/timeZones';

/**
 * Time zone an admin enters an account's activity in, as the account would:
 * the one its ongoing challenges (where it is an active participant) share,
 * the device's otherwise. The account's challenges do not give their zone
 * (asked of the API, SC-API-195): each ongoing one is read on its own.
 * Also gives the account's challenges, not deleted, whose exercises an entry
 * offers (offeredExercises), in any week.
 */
export function useAccountTimeZone(userId: string, givenTimeZone: string | undefined) {
  const challenges = useAdminUserChallenges(userId, 'all');
  useFetchAllPages(challenges, true);
  const listed = challenges.isPending || (challenges.hasNextPage && !challenges.isError);
  const ongoing = listed
    ? []
    : (challenges.data?.pages.flatMap((page) => page.items) ?? []).filter(
        (challenge) =>
          challenge.status === 'ongoing' &&
          challenge.deleted_at === null &&
          challenge.participant_status === 'active',
      );
  const details = useAdminChallengesById(ongoing.map((challenge) => challenge.id));
  // A failed refresh keeps the zone of what is loaded: it fails only with
  // nothing loaded, a page still missing, or a challenge never read.
  const failedDetail = details.find((detail) => detail.isError && !detail.data);
  const isPending = listed || details.some((detail) => detail.isPending);
  const isError =
    !isPending &&
    (!challenges.data || (challenges.isError && challenges.hasNextPage) || !!failedDetail);
  const device = givenTimeZone ?? deviceTimeZone();
  const listedChallenges = challenges.data?.pages.flatMap((page) => page.items) ?? [];
  return {
    challenges: listedChallenges
      .filter((challenge) => challenge.deleted_at === null)
      .map((challenge) => ({ ...challenge, my_status: challenge.participant_status })),
    isPending,
    isError,
    error: challenges.error ?? failedDetail?.error ?? null,
    refetch: () => {
      if (challenges.isError) void challenges.refetch();
      for (const detail of details) if (detail.isError) void detail.refetch();
    },
    timeZone:
      isPending || isError
        ? undefined
        : // Only challenges where the account is an active participant are read.
          activityTimeZone(
            details.flatMap(({ data }) =>
              data ? [{ timezone: data.timezone, my_status: 'active' as const }] : [],
            ),
            device,
          ),
  };
}
