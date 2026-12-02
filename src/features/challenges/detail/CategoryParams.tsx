import { useTranslation } from 'react-i18next';
import type { ChallengeDetail } from '../../../api/hooks/useChallenges';
import { formatKm } from '../../../domain/format/distance';

type Category = ChallengeDetail['categories'][number];

/**
 * Settings of a category, frozen at creation, as the server sends them: the
 * elimination's X, the Grand prix's criteria, scale, minimum session and the
 * explanation of the weekly elevation criterion. The distance factors are
 * listed once, in the challenge's details. The WOD has no setting: its scale
 * and its rules, the same in every CrossFit challenge.
 */
export function CategoryParams({ category }: { category: Category }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? 'fr';
  const { params } = category;

  if (category.type === 'elimination' && params.step_meters !== undefined) {
    return (
      <p className="text-sm text-muted">
        {t('challengeCreate.recap.step', {
          step: formatKm(params.step_meters / 1000, locale),
        })}
      </p>
    );
  }
  if (category.type === 'points') {
    return (
      <ul className="text-sm text-muted">
        {(params.criteria ?? []).map((criterion) => (
          <li key={criterion}>
            {t(`challengeDetail.categories.pointsParams.criteria.${criterion}`)}
          </li>
        ))}
        {params.podium !== undefined && (
          <li>{t(`challengeDetail.categories.pointsParams.podium_${params.podium}`)}</li>
        )}
        {/* Only the number of sessions has a minimum duration. */}
        {params.criteria?.includes('session_count') && params.min_session_seconds !== undefined && (
          <li>
            {t('challengeDetail.categories.pointsParams.minSession', {
              minutes: Math.round(params.min_session_seconds / 60),
            })}
          </li>
        )}
        {params.criteria?.includes('weekly_elevation') && (
          <li>{t('challengeDetail.categories.pointsParams.weeklyElevation')}</li>
        )}
        {params.criteria?.includes('fastest_run') && (
          <li>{t('challengeDetail.categories.pointsParams.fastestRun')}</li>
        )}
      </ul>
    );
  }
  if (category.type === 'wod') {
    return (
      <ul className="text-sm text-muted">
        <li>{t('challengeDetail.categories.wod.scale')}</li>
        <li>{t('challengeDetail.categories.wod.week')}</li>
        <li>{t('challengeDetail.categories.wod.provisional')}</li>
      </ul>
    );
  }
  return null;
}
