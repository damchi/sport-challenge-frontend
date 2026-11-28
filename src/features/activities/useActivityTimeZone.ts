import { useChallenges } from '../../api/hooks/useChallenges';
import { useFetchAllPages } from '../../api/hooks/useFetchAllPages';
import { activityTimeZone } from '../../domain/activity';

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
 * Time zone the user's activities are read in, entered and shown: the one
 * of their ongoing challenges when they share one, the device's otherwise.
 * Every page of those challenges is loaded first: a zone missed would read a
 * start in the wrong one. `paused` stops loading more once it is no longer
 * needed.
 */
export function useActivityTimeZone(deviceTimeZone: string | undefined, paused = false) {
  const ongoing = useAllMyChallenges('ongoing', paused);
  const device = deviceTimeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  return {
    // challenges: the ongoing ones, whose exercises an entry offers.
    ...ongoing,
    deviceTimeZone: device,
    // Neither pending nor failed: loaded.
    timeZone:
      ongoing.isPending || ongoing.isError
        ? undefined
        : activityTimeZone(ongoing.challenges, device),
  };
}
