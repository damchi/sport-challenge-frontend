import { useWatch, type Control } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useMyActivityLock } from '../../api/hooks/useActivities';
import { partLetter } from '../../domain/format/wodScore';
import {
  challengeInstant,
  challengeStartDay,
  otherTimeZoneName,
} from '../../domain/format/challengeDates';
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
 * 1 déc."), then each part with a valid score, its value and Rx or Scaled,
 * and under them until when the scores can change, once, unless past at
 * `now`. Nothing without a WOD chosen. `timeZone` is the one the `start` is
 * entered in. `forAdmin`, no deadline is shown: an admin can change the
 * scores after it (decision of 2026-12-04).
 */
export function WodsSummary({
  control,
  now,
  start,
  timeZone,
  forAdmin,
}: {
  control: Control<ActivityCreateInput, unknown, ActivityCreateValues>;
  now: () => Date;
  start: Date;
  timeZone: string;
  forAdmin: boolean;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? 'fr';
  const [choices, scores] = useWatch({ control, name: ['wod_choices', 'wod_scores'] });
  const chosen = Object.values(choices ?? {}).flatMap((wod) => (wod ? [wod] : []));
  const wods = chosen.map((wod) => (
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
  return (
    <>
      {wods}
      {!forAdmin && wods.length > 0 && (
        <ScoresDeadline now={now} start={start} timeZone={timeZone} />
      )}
    </>
  );
}

/**
 * Until when the scores can change: the earliest lock among the challenges
 * where the session counts, from the server, in the time zone it gives,
 * named when it is not `timeZone`. Nothing while it loads, when it fails,
 * when the session counts in no challenge, or once past at `now` (decision
 * of 2026-12-09).
 */
function ScoresDeadline({
  now,
  start,
  timeZone,
}: {
  now: () => Date;
  start: Date;
  timeZone: string;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? 'fr';
  const lock = useMyActivityLock(start.toISOString()).data;
  if (!lock || Date.parse(lock.locks_at) <= now().getTime()) return null;
  const zone = otherTimeZoneName(lock.timezone, timeZone, locale);
  return (
    <p className="mt-2 text-sm text-muted">
      {t('activityForm.summary.scoresUntil', {
        deadline: challengeInstant(lock.locks_at, lock.timezone, locale),
      })}
      {zone && <span className="block">{zone}</span>}
    </p>
  );
}
