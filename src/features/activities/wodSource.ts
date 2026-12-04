import { useMyActivitiesBetween } from '../../api/hooks/useActivities';
import { useChallenge, useWods } from '../../api/hooks/useChallenges';
import { useAllMyChallenges } from './useActivityTimeZone';

/**
 * Where the « Scores de WOD » section reads an account's CrossFit
 * challenges, their weeks, their WODs and the account's sessions of a week.
 * Its members are hooks: a section keeps the same source while it is shown.
 */
export type WodSource = {
  useChallenges: () => ReturnType<typeof useAllMyChallenges>;
  useChallenge: typeof useChallenge;
  useWods: typeof useWods;
  useSessionsBetween: typeof useMyActivitiesBetween;
};

/** The signed-in user's own challenges and sessions. */
export const myWodSource: WodSource = {
  useChallenges: () => useAllMyChallenges(undefined),
  useChallenge,
  useWods,
  useSessionsBetween: useMyActivitiesBetween,
};
