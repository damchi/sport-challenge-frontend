import { Lock, Scale } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { LandingCategoryCard } from './LandingCategoryCard';
import { LandingCrossfit } from './LandingCrossfit';
import { EYEBROW, LANDING_CONTAINER, SECTION, SECTION_TITLE } from './styles';

// In the order of the categories (API README §2.3); the time is always there,
// except in a CrossFit challenge, whose two categories are in their own block.
const CATEGORIES = [
  { type: 'cumulative_time', key: 'time', name: 'challengeCreate.categories.time.name' },
  {
    type: 'cumulative_distance',
    key: 'distance',
    name: 'challengeCreate.categories.distance.name',
  },
  {
    type: 'elimination',
    key: 'elimination',
    name: 'challengeDetail.categories.eliminationGeneric',
  },
  { type: 'points', key: 'points', name: 'challengeDetail.categories.points' },
  {
    type: 'cumulative_elevation',
    key: 'elevation',
    name: 'challengeCreate.categories.elevation.name',
  },
] as const;

/** « Comment on gagne »: a card per category, and the rules they share. */
export function LandingCategories() {
  const { t } = useTranslation();
  return (
    <section
      id="categories"
      aria-labelledby="categories-title"
      className={`${SECTION} scroll-mt-4`}
    >
      <div className={LANDING_CONTAINER}>
        <p className={EYEBROW}>{t('landing.categories.eyebrow')}</p>
        <h2 id="categories-title" className={SECTION_TITLE}>
          {t('landing.categories.title')}
        </h2>
        <p className="mt-3 max-w-2xl text-muted">{t('landing.categories.lede')}</p>
        <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {CATEGORIES.map(({ type, key, name }) => {
            const always = type === 'cumulative_time';
            return (
              <LandingCategoryCard
                key={type}
                type={type}
                name={t(name)}
                badge={t(always ? 'landing.categories.always' : 'landing.categories.optional')}
                always={always}
                text={t(`landing.categories.${key}.text`)}
                win={t(`landing.categories.${key}.win`)}
              />
            );
          })}
        </ul>
        <LandingCrossfit />
        <ul className="mt-6 flex flex-col gap-2 text-sm text-muted">
          <li className="flex items-start gap-2">
            <Lock aria-hidden="true" size={16} strokeWidth={2} className="mt-0.5 shrink-0" />
            {t('landing.categories.reference')}
          </li>
          <li className="flex items-start gap-2">
            <Scale aria-hidden="true" size={16} strokeWidth={2} className="mt-0.5 shrink-0" />
            {t('landing.categories.fairness')}
          </li>
        </ul>
      </div>
    </section>
  );
}
