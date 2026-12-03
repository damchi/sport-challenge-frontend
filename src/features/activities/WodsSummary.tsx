import { useWatch, type Control } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { partLetter } from '../../domain/format/wodScore';
import { challengeStartDay } from '../../domain/format/challengeDates';
import {
  typedWodScores,
  type ActivityCreateInput,
  type ActivityCreateValues,
} from '../../domain/schemas/activity';
import { wodScoreValue } from './wodScoreValue';

// A score as the API gives it: the values its type does not take are null.
const NO_VALUES = {
  time_seconds: null,
  rounds: null,
  reps: null,
  calories: null,
  load: null,
  height_distance_meters: null,
};

/**
 * The WODs chosen in the summary: the title, else the day ("WOD du mardi
 * 1 déc."), then each part with a valid score, its value and Rx or Scaled.
 * Nothing without a WOD chosen.
 */
export function WodsSummary({
  control,
}: {
  control: Control<ActivityCreateInput, unknown, ActivityCreateValues>;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? 'fr';
  const [choices, scores] = useWatch({ control, name: ['wod_choices', 'wod_scores'] });
  const chosen = Object.values(choices ?? {}).flatMap((wod) => (wod ? [wod] : []));
  return chosen.map((wod) => (
    <div key={wod.id} className="border-b border-border py-3">
      <h3 className="text-muted [overflow-wrap:anywhere]">
        {wod.title ??
          // A calendar day, read as it is written.
          t('wodScores.untitled', { day: challengeStartDay(wod.day, 'UTC', locale) })}
      </h3>
      <dl>
        {typedWodScores(wod, scores?.[wod.id]).map(({ part, score }) => (
          <div key={part.id} className="mt-2 flex flex-wrap justify-between gap-x-4">
            <dt className="line-clamp-2 min-w-0 [overflow-wrap:anywhere]">
              {partLetter(part.position)}. {part.description}
            </dt>
            <dd className="ml-auto font-bold tabular-nums">
              {wodScoreValue(part, { ...NO_VALUES, ...score }, t, locale)} ·{' '}
              {t(score.rx ? 'wodScores.rx' : 'wodScores.scaled')}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  ));
}
