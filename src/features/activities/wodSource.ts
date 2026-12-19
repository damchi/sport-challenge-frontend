import { useMyActivitiesBetween, type Activity } from '../../api/hooks/useActivities';
import { useMe } from '../../api/hooks/useMe';
import {
  useChallenge,
  useWods,
  type ChallengeDetail,
  type ChallengeSummary,
} from '../../api/hooks/useChallenges';
import type { Division } from '../../domain/schemas/profile';
import { useAllMyChallenges } from './useActivityTimeZone';

/** What the section reads of a query: its data once loaded, and how it went. */
type SourceQuery<Data> = {
  data: Data | undefined;
  isPending: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => unknown;
};

/**
 * A challenge of the account, `my_status` its own participation: only the
 * fields the section reads, so that any source can give them.
 */
export type WodChallenge = Pick<
  ChallengeSummary,
  'id' | 'title' | 'timezone' | 'reference_sport' | 'starts_at' | 'ends_at' | 'my_status'
>;

/**
 * Where the « Scores de WOD » section reads an account's CrossFit
 * challenges, their weeks, their WODs and the account's sessions of a week.
 * The participation and the sessions are those of the same account, and
 * every session of the week is given, all pages read: one missed leaves a
 * WOD or a day already taken open. Its members are hooks: a section keeps
 * the same source while it is shown.
 */
export type WodSource = {
  useChallenges: () => {
    isPending: boolean;
    isError: boolean;
    error: unknown;
    refetch: () => unknown;
    challenges: readonly WodChallenge[];
  };
  useChallenge: (challengeId: string) => SourceQuery<{
    timezone: string;
    weeks: readonly Pick<
      ChallengeDetail['weeks'][number],
      'number' | 'starts_at' | 'ends_at' | 'locks_at'
    >[];
  }>;
  useWods: typeof useWods;
  useSessionsBetween: (
    from: string | undefined,
    to: string | undefined,
  ) => SourceQuery<readonly Pick<Activity, 'id' | 'started_at' | 'wod_results'>[]>;
  /** The account's division, whose values its WODs show; null without one, undefined unknown. */
  useDivision: () => Division | null | undefined;
};

/** The signed-in user's own challenges and sessions. */
export const myWodSource: WodSource = {
  useChallenges: () => useAllMyChallenges(undefined),
  useChallenge,
  useWods,
  useSessionsBetween: useMyActivitiesBetween,
  useDivision: () => useMe().data?.division,
};
