import { useSports } from '../../api/hooks/useSports';
import { ErrorState } from '../../components/states/ErrorState';
import { LoadingState } from '../../components/states/LoadingState';
import { useActivityTimeZone, useAllMyChallenges } from './useActivityTimeZone';

/**
 * What an activity form needs before it shows: the catalogue of sports, the
 * time zone its start is read in and the challenges whose exercises it
 * offers: ongoing, and finished ones, whose last week the server may still
 * take until it locks it (week_locked otherwise). `view` is what to show
 * meanwhile: loading, or the error with a retry.
 */
export function useActivityFormData(deviceTimeZone: string | undefined, paused = false) {
  const sports = useSports();
  const zone = useActivityTimeZone(deviceTimeZone, paused);
  const finished = useAllMyChallenges('finished', paused);
  if (sports.isPending || zone.isPending || finished.isPending) {
    return { state: 'pending', view: <LoadingState /> } as const;
  }
  if (!sports.data || zone.isError || finished.isError) {
    return {
      state: 'error',
      view: (
        <ErrorState
          error={sports.error ?? zone.error ?? finished.error}
          onRetry={() => {
            if (sports.isError) void sports.refetch();
            if (zone.isError) zone.refetch();
            if (finished.isError) finished.refetch();
          }}
        />
      ),
    } as const;
  }
  return {
    state: 'ready',
    sports: sports.data,
    timeZone: zone.timeZone,
    challengeTimeZone: zone.challengeTimeZone,
    // The equivalent stays in the ongoing challenges' time zone.
    challenges: [...zone.challenges, ...finished.challenges],
  } as const;
}
