import { PencilLine } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { EYEBROW, LANDING_CONTAINER, SECTION, SECTION_TITLE } from './styles';

// Whether the catalogue's sport takes a distance (ride's km weighed, see the lede);
// without one, a sport counts in time only (and, for CrossFit, in the
// categories of a CrossFit challenge). The page is static: it calls no API,
// every route of which needs a signed-in user.
const SPORTS = [
  { code: 'run', distance: true },
  { code: 'ride', distance: true },
  { code: 'walk', distance: true },
  { code: 'hike', distance: true },
  { code: 'swim', distance: true },
  { code: 'rowing', distance: true },
  { code: 'roller', distance: true },
  { code: 'xc_ski', distance: true },
  { code: 'hyrox', distance: true },
  { code: 'paragliding', distance: true },
  { code: 'yoga', distance: false },
  { code: 'climbing', distance: false },
  { code: 'strength', distance: false },
  { code: 'crossfit', distance: false },
] as const;

const CHIP =
  'inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold';

/** « Tous les sports »: whether each sport counts in km or in time, and how sessions are logged. */
export function LandingSports() {
  const { t } = useTranslation();
  return (
    <section
      id="sports"
      aria-labelledby="sports-title"
      className={`${SECTION} scroll-mt-4 bg-surface`}
    >
      <div className={`${LANDING_CONTAINER} flex flex-wrap gap-x-12 gap-y-8`}>
        <div className="min-w-0 flex-[1_1_260px]">
          <p className={EYEBROW}>{t('landing.sports.eyebrow')}</p>
          <h2 id="sports-title" className={SECTION_TITLE}>
            {t('landing.sports.title')}
          </h2>
          <p className="mt-3 text-muted">{t('landing.sports.lede')}</p>
        </div>
        <div className="min-w-0 flex-[999_1_480px]">
          <ul aria-label={t('landing.sports.listLabel')} className="flex flex-wrap gap-2">
            {SPORTS.map(({ code, distance }) => {
              const isCrossfit = code === 'crossfit';
              return (
                <li
                  key={code}
                  className={`${CHIP} bg-bg ${isCrossfit ? 'border-2 border-accent' : 'border border-border'}`}
                >
                  {t(`sports.${code}`)}
                  <span className={distance ? 'text-accent' : 'font-normal text-muted'}>
                    {t(
                      distance
                        ? 'landing.sports.km'
                        : isCrossfit
                          ? 'landing.sports.crossfitCounts'
                          : 'landing.sports.timeOnly',
                    )}
                  </span>
                </li>
              );
            })}
            <li className={`${CHIP} border border-dashed border-border-dashed`}>
              {t('sports.other')}
            </li>
          </ul>
          <p className="mt-4 text-sm text-muted">{t('landing.sports.note')}</p>
          <p className="mt-2 text-sm text-muted">{t('landing.sports.crossfitNote')}</p>
          <p className="mt-4 flex items-start gap-3 rounded-row bg-surface-raised p-4 text-sm text-on-raised-soft">
            <PencilLine
              aria-hidden="true"
              size={18}
              strokeWidth={2}
              className="mt-0.5 shrink-0 text-risk-bar"
            />
            <span>
              <strong className="font-bold text-on-raised">
                {t('landing.sports.manualTitle')}
              </strong>{' '}
              {t('landing.sports.manualText')}
            </span>
          </p>
        </div>
      </div>
    </section>
  );
}
