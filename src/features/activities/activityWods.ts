import type { Activity } from '../../api/hooks/useActivities';

/**
 * The typed WODs an activity carries, each with its result and the title of
 * its challenge, in the order of `contributions`; the WOD of a challenge
 * left (absent from them) has no title and comes last.
 */
export function activityWods(activity: Activity) {
  const { contributions } = activity;
  return (activity.wod_results ?? [])
    .map((result) => {
      const index = contributions.findIndex(
        ({ challenge_id }) => challenge_id === result.challenge_id,
      );
      return {
        wodId: result.wod_id,
        result,
        challengeTitle: contributions[index]?.challenge_title,
        rank: index === -1 ? contributions.length : index,
      };
    })
    .sort((left, right) => left.rank - right.rank);
}
