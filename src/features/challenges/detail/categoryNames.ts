import { useTranslation } from 'react-i18next';
import type { ChallengeDetail } from '../../../api/hooks/useChallenges';
import { useSports } from '../../../api/hooks/useSports';
import { cappedSports, weightedSports } from '../../../domain/challengeCreate';
import { formatKm, formatSpeed } from '../../../domain/format/distance';
import { useSportName } from '../../../lib/useSportName';

type CategoryType = ChallengeDetail['categories'][number]['type'];
/** How the survivors of the elimination are ranked, frozen on the challenge. */
export type EliminationRanking = ChallengeDetail['elimination_ranking'];

/** Translation key of the name of each category but the elimination. */
const CATEGORY_NAMES: Record<Exclude<CategoryType, 'elimination'>, string> = {
  cumulative_time: 'challengeCreate.categories.time.name',
  cumulative_distance: 'challengeCreate.categories.distance.name',
  points: 'challengeDetail.categories.points',
  cumulative_elevation: 'challengeCreate.categories.elevation.name',
  wod: 'challengeDetail.categories.wod.name',
};

/**
 * Name of a category of a challenge. The elimination names the sport it is
 * run in, the challenge's reference sport ("Vélo avec élimination");
 * without it (not known yet), "Élimination".
 */
export function useCategoryName(
  referenceSport: string | undefined,
): (type: CategoryType) => string {
  const { t } = useTranslation();
  const sportName = useSportName();
  return (type) => {
    if (type !== 'elimination') return t(CATEGORY_NAMES[type]);
    return referenceSport === undefined
      ? t('challengeDetail.categories.eliminationGeneric')
      : t('challengeDetail.categories.elimination', { sport: sportName(referenceSport) });
  };
}

/** Translation key of the sentence that says what a category ranks (its {{sport}}: the reference sport). */
const CATEGORY_EXPLANATIONS: Record<CategoryType, string> = {
  cumulative_time: 'challengeCreate.categories.time.explanation',
  cumulative_distance: 'challengeCreate.categories.distance.explanation',
  elimination: 'challengeCreate.categories.elimination.explanation',
  points: 'challengeCreate.categories.points.explanation',
  cumulative_elevation: 'challengeCreate.categories.elevation.explanation',
  wod: 'challengeDetail.categories.wod.explanation',
};

/**
 * The sentence that says what a category ranks. The elimination adds its
 * week 1 from `firstWeekMinimumMeters`, the minimum frozen on the challenge
 * (the server's): that minimum, or that week 1 eliminates no one (null);
 * nothing when it is not known (undefined). Then, from `ranking`, that the
 * biggest total progress wins (total_progress); nothing for a challenge
 * ranked by cumulated km, whose « wins » line says it, nor when not known.
 * The cumulative distance adds what 1 km of each sport counts, from the
 * catalogue, once it is loaded; the cumulative time, the speed at which
 * each capped sport counts at most.
 */
export function useCategoryExplanation(): (
  type: CategoryType,
  referenceSport: string,
  firstWeekMinimumMeters?: number | null,
  ranking?: EliminationRanking,
) => string {
  const { t, i18n } = useTranslation();
  const sportName = useSportName();
  const sports = useSports();
  const language = i18n.resolvedLanguage ?? 'fr';
  return (type, referenceSport, firstWeekMinimumMeters, ranking) => {
    const explanation = t(CATEGORY_EXPLANATIONS[type], { sport: sportName(referenceSport) });
    if (type === 'cumulative_distance' && sports.data) {
      const weighted = weightedSports(sports.data, referenceSport);
      const factors =
        weighted.length === 0
          ? [t('challengeCreate.categories.distance.realKm')]
          : weighted.map((sport) =>
              t('challengeCreate.categories.distance.factor', {
                sport: sportName(sport.code).toLocaleLowerCase(language),
                distance: formatKm(sport.distance_factor, language),
              }),
            );
      return [explanation, ...factors].join(' ');
    }
    if (type === 'cumulative_time' && sports.data) {
      const caps = cappedSports(sports.data, referenceSport).map((sport) =>
        t('challengeCreate.categories.time.cap', {
          sport: sportName(sport.code).toLocaleLowerCase(language),
          // 1000 m in max_pace_seconds_per_km seconds, in m/s.
          speed: formatSpeed(1000 / sport.max_pace_seconds_per_km, language),
        }),
      );
      return [explanation, ...caps].join(' ');
    }
    if (type !== 'elimination') return explanation;
    const sentences = [explanation];
    if (firstWeekMinimumMeters === null) {
      sentences.push(t('challengeCreate.categories.elimination.firstWeekFree'));
    } else if (firstWeekMinimumMeters !== undefined) {
      sentences.push(
        t('challengeCreate.categories.elimination.firstWeekMinimum', {
          minimum: formatKm(firstWeekMinimumMeters / 1000, language),
        }),
      );
    }
    if (ranking === 'total_progress') {
      sentences.push(t('challengeCreate.categories.elimination.totalProgress'));
    }
    return sentences.join(' ');
  };
}
