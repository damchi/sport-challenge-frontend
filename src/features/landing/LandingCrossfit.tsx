import { Dumbbell } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { LandingCategoryCard } from './LandingCategoryCard';
import { EYEBROW } from './styles';

// The three rankings of the WOD (API README §2.3).
const RANKINGS = [
  { name: 'profile.division.men', note: 'landing.crossfit.wod.division' },
  { name: 'profile.division.women', note: 'landing.crossfit.wod.division' },
  { name: 'landing.crossfit.wod.scratch', note: 'landing.crossfit.wod.everyone' },
] as const;

/** The CrossFit challenge, with its two fixed categories (API README §2.1). */
export function LandingCrossfit() {
  const { t } = useTranslation();
  return (
    <div className="mt-6 grid gap-4 rounded-card border-2 border-accent bg-surface p-5 lg:grid-cols-[18rem_1fr] lg:gap-8 lg:p-7">
      <div>
        <div className="flex items-center gap-3 lg:flex-col lg:items-start lg:gap-4">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-row bg-accent-soft text-accent">
            <Dumbbell aria-hidden="true" size={22} strokeWidth={2} />
          </span>
          <div className="min-w-0">
            <p className={EYEBROW}>{t('landing.crossfit.eyebrow')}</p>
            <h3 className="font-display text-2xl font-bold tracking-title lg:mt-2">
              {t('landing.crossfit.title')}
            </h3>
          </div>
        </div>
        <p className="mt-3 text-muted">{t('landing.crossfit.text')}</p>
      </div>
      <ul className="grid gap-4 sm:grid-cols-2">
        <LandingCategoryCard
          nested
          always
          type="attendance"
          name={t('challengeDetail.categories.attendance.name')}
          badge={t('challengeCreate.categories.attendance.always')}
          text={t('landing.crossfit.attendance.text')}
          win={t('landing.crossfit.attendance.win')}
        />
        <LandingCategoryCard
          nested
          always
          type="wod"
          name={t('challengeDetail.categories.wod.name')}
          badge={t('landing.categories.always')}
          text={t('landing.crossfit.wod.text')}
          win={t('landing.crossfit.wod.win')}
        >
          <ul className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(4.75rem,1fr))] gap-1.5">
            {RANKINGS.map(({ name, note }) => (
              <li
                key={name}
                className="min-w-0 rounded-row border border-border bg-surface px-1.5 py-2.5 text-sm font-bold [overflow-wrap:anywhere]"
              >
                {t(name)} <span className="block text-xs font-normal text-muted">{t(note)}</span>
              </li>
            ))}
          </ul>
        </LandingCategoryCard>
      </ul>
    </div>
  );
}
