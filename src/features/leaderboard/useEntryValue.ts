import { useTranslation } from 'react-i18next';
import type { Leaderboard } from '../../api/hooks/useChallenges';
import { formatKm, formatMeters } from '../../domain/format/distance';
import { formatDuration } from '../../domain/format/duration';

type CategoryType = Leaderboard['categories'][number]['type'];

/**
 * The value of a category: h:mm, km of every sport (cumulative distance),
 * km done in the reference sport (elimination), points acquired (grand prix,
 * WOD), real meters climbed ("1 250 m D+"), or CrossFit sessions (attendance).
 */
export function useEntryValue(type: CategoryType, value: number | null): string {
  const { t, i18n } = useTranslation();
  if (value === null) return '';
  if (type === 'cumulative_time') return formatDuration(value);
  if (type === 'points' || type === 'wod') return t('leaderboard.points', { count: value });
  if (type === 'attendance') return t('activities.sessions', { count: value });
  const locale = i18n.resolvedLanguage ?? 'fr';
  if (type === 'cumulative_elevation') {
    return t('leaderboard.elevation', { elevation: formatMeters(value, locale) });
  }
  return formatKm(value / 1000, locale);
}

/** An amount of the elimination, given in meters, in km ("12,5 km"). */
export function useEliminationAmount(): (meters: number) => string {
  const { i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? 'fr';
  return (meters) => formatKm(meters / 1000, locale);
}
