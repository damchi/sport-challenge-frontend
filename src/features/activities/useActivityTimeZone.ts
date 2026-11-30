import { useChallenges } from '../../api/hooks/useChallenges';
import { useFetchAllPages } from '../../api/hooks/useFetchAllPages';
import { challengeTimeZone } from '../../domain/activity';
import { deviceTimeZone } from '../../domain/timeZones';

/**
 * Every page of the user's challenges of `status`, read one after the other
 * until `paused`. A failed refresh keeps the challenges already loaded: it
 * fails only with nothing loaded, or a page still missing.
 */
export function useAllMyChallenges(status: 'ongoing' | 'finished', paused: boolean) {
  const query = useChallenges('mine', status, 'all');
  useFetchAllPages(query, !paused);
  const { hasNextPage, isError } = query;
  const isPending = query.isPending || (hasNextPage && !isError);
  return {
    isPending,
    isError: !isPending && (!query.data || (isError && hasNextPage)),
    error: query.error,
    refetch: () => void query.refetch(),
    challenges: query.data?.pages.flatMap((page) => page.items) ?? [],
  };
}

/**
 * Time zones of an entry: the device's, its start is read in, and the one
 * its ongoing challenges share when it differs (challengeTimeZone), its
 * equivalent is shown in. Every page of those challenges is loaded first: a
 * zone missed would show a wrong equivalent. `paused` stops loading more
 * once it is no longer needed.
 */
export function useActivityTimeZone(givenTimeZone: string | undefined, paused = false) {
  const ongoing = useAllMyChallenges('ongoing', paused);
  const device = givenTimeZone ?? deviceTimeZone();
  return {
    // challenges: the ongoing ones, whose exercises an entry offers.
    ...ongoing,
    timeZone: device,
    challengeTimeZone: challengeTimeZone(ongoing.challenges, device),
  };
}
