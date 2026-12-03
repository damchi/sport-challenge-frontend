import { useTranslation } from 'react-i18next';
import type { WodDivision } from '../../api/hooks/useChallenges';

/** The name of a ranking of the WOD: men, women, or scratch (everyone). */
export function useDivisionName(): (division: WodDivision) => string {
  const { t } = useTranslation();
  return (division) =>
    t(division === 'scratch' ? 'leaderboard.scratch' : `profile.division.${division}`);
}
