import type { Activity } from '../../api/hooks/useActivities';
import type { WodResult } from './wodResultValue';

type WodScore = NonNullable<Activity['scores']>[number];

/**
 * The WODs an activity scores, each with its parts' scores, or its result for
 * a typed WOD (a WOD is one or the other, never both), and the title of its challenge, in the order of
 * `contributions`; the WOD of a challenge left (absent from them) has no
 * title and comes last.
 */
export function activityWods(activity: Activity) {
  const wods = new Map<string, { challengeId: string; scores: WodScore[]; result?: WodResult }>();
  for (const score of activity.scores ?? []) {
    const wod = wods.get(score.wod_id);
    if (wod) wod.scores.push(score);
    else wods.set(score.wod_id, { challengeId: score.challenge_id, scores: [score] });
  }
  for (const result of activity.wod_results ?? []) {
    wods.set(result.wod_id, { challengeId: result.challenge_id, scores: [], result });
  }
  const { contributions } = activity;
  return [...wods.entries()]
    .map(([wodId, { challengeId, scores, result }]) => {
      const index = contributions.findIndex(({ challenge_id }) => challenge_id === challengeId);
      return {
        wodId,
        scores,
        result,
        challengeTitle: contributions[index]?.challenge_title,
        rank: index === -1 ? contributions.length : index,
      };
    })
    .sort((left, right) => left.rank - right.rank);
}
