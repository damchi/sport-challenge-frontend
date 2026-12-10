import { Medal } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ChallengeDetail } from '../../../api/hooks/useChallenges';
import { CategoryParams } from './CategoryParams';
import { CATEGORY_ICONS } from './categoryIcons';
import { useCategoryExplanation, useCategoryName } from './categoryNames';

type CategoryType = ChallengeDetail['categories'][number]['type'];

const CARD = 'rounded-card border p-4 lg:p-5';
const ICON = 'flex size-9 flex-none items-center justify-center rounded-row text-accent';

/**
 * « Comment on gagne »: first the overall ranking by medals, on the light
 * accent, when the challenge has one (the server says it), then a card per
 * category, in their order, with its rule, its frozen settings and what wins it.
 */
export function HowToWin({ challenge }: { challenge: ChallengeDetail }) {
  const { t } = useTranslation();
  const categoryName = useCategoryName(challenge.reference_sport);
  const explanation = useCategoryExplanation();
  const ordered = [...challenge.categories].sort((a, b) => a.position - b.position);
  // A challenge finished before the total progress rule ranks its survivors by cumulated km.
  const winsKey = (type: CategoryType) =>
    type === 'elimination' && challenge.elimination_ranking === 'cumulative_distance'
      ? 'eliminationCumulative'
      : type;
  return (
    <section aria-labelledby="how-to-win">
      <h2 id="how-to-win" className="font-display text-xl font-bold">
        {t('challengeDetail.upcoming.howToWin.title')}
      </h2>
      <p className="mt-1 text-muted">
        {t('challengeDetail.upcoming.howToWin.intro', { count: ordered.length })}
      </p>
      <ul className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
        {challenge.has_overall && (
          <li className={`${CARD} flex min-w-0 flex-col border-transparent bg-accent-soft`}>
            <h3 className="flex items-center gap-3 text-lg font-bold">
              <span className={`${ICON} bg-surface`}>
                <Medal aria-hidden="true" size={18} strokeWidth={2} />
              </span>
              {t('leaderboard.overall.name')}
            </h3>
            <p className="mt-3 mb-3">{t('challengeDetail.upcoming.howToWin.overall')}</p>
            <p className="mt-auto border-t border-border pt-3 font-semibold">
              {t('challengeDetail.upcoming.howToWin.wins.overall')}
            </p>
          </li>
        )}
        {ordered.map((category) => {
          const Icon = CATEGORY_ICONS[category.type];
          return (
            <li
              key={category.type}
              className={`${CARD} flex min-w-0 flex-col border-border bg-surface`}
            >
              <h3 className="flex items-center gap-3 text-lg font-bold">
                <span className={`${ICON} bg-accent-soft`}>
                  <Icon aria-hidden="true" size={18} strokeWidth={2} />
                </span>
                {/* A long word breaks rather than widen the page (text enlarged). */}
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  {categoryName(category.type)}
                </span>
              </h3>
              <p className="mt-3 mb-1 text-muted">
                {explanation(
                  category.type,
                  challenge.reference_sport,
                  challenge.elimination_first_week_minimum_meters,
                  challenge.elimination_ranking,
                )}
              </p>
              <div className="mb-3">
                <CategoryParams category={category} />
              </div>
              <p className="mt-auto border-t border-border pt-3 font-semibold">
                {t(`challengeDetail.upcoming.howToWin.wins.${winsKey(category.type)}`)}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
