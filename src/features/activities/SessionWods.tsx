import { Lock } from 'lucide-react';
import { useId, useState } from 'react';
import { useController, useFormContext, useFormState } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import {
  useChallenge,
  useWods,
  type ChallengeSummary,
  type WOD,
  type WODPart,
} from '../../api/hooks/useChallenges';
import { useMyActivitiesBetween } from '../../api/hooks/useActivities';
import { Segmented } from '../../components/Segmented';
import { ErrorState } from '../../components/states/ErrorState';
import { LoadingState } from '../../components/states/LoadingState';
import { carriedWods, crossfitChallengesAt, weekAt } from '../../domain/activity';
import { partLetter } from '../../domain/challenge';
import { weekDays } from '../../domain/challengeWindow';
import {
  activityStart,
  challengeDay,
  challengeStartDay,
  otherTimeZoneName,
} from '../../domain/format/challengeDates';
import type { ActivityCreateInput } from '../../domain/schemas/activity';
import { FieldError } from '../challenges/create/FieldError';
import { choiceFrameClass, inputClass, unitClass } from '../challenges/create/fields';
import { useAllMyChallenges } from './useActivityTimeZone';

/**
 * The CrossFit challenges a session started at `start` counts in, each with
 * its week that holds the start and the choice of the WOD done. Nothing
 * without such a challenge, nor while they first load: those already found
 * show while the next pages load. Hidden while the start is incomplete: it
 * keeps the last complete one, so the choices stay while the week does.
 * `timeZone` is the one the start is entered in.
 */
export function SessionWods({ start, timeZone }: { start: Date | undefined; timeZone: string }) {
  const { t } = useTranslation();
  const [lastStart, setLastStart] = useState(start);
  const [retried, setRetried] = useState(false);
  const mine = useAllMyChallenges(undefined);
  if (start && start.getTime() !== lastStart?.getTime()) setLastStart(start);
  // Retried until a first page comes, or the attempt ends: the next pages,
  // and any later load, show as the first time.
  if (retried && (mine.challenges.length > 0 || !mine.isPending)) setRetried(false);
  if (!lastStart) return null;
  const challenges = crossfitChallengesAt(mine.challenges, lastStart);
  // After an error, the section stays with its loading while it is retried.
  const loadsAgain = mine.isPending && retried;
  if (challenges.length === 0 && !mine.isError && !loadsAgain) return null;
  return (
    <section aria-labelledby="session-wods-title" hidden={!start}>
      <h2 id="session-wods-title" className="font-display text-lg font-bold">
        {t('sessionWods.title')}
      </h2>
      <p className="mt-1 mb-4 text-sm text-muted">{t('sessionWods.hint')}</p>
      {challenges.length > 0 && (
        <ul className="flex flex-col gap-6">
          {challenges.map((challenge) => (
            <SessionChallenge
              key={challenge.id}
              challenge={challenge}
              start={lastStart}
              timeZone={timeZone}
            />
          ))}
        </ul>
      )}
      {mine.isPending && <LoadingState />}
      {mine.isError && (
        <ErrorState
          error={mine.error}
          onRetry={() => {
            setRetried(true);
            mine.refetch();
          }}
        />
      )}
    </section>
  );
}

/**
 * One challenge: its week, from the server, in its own time zone, named when
 * it is not `timeZone`, and the WODs of that week, those another session
 * already carries closed (README backend §2.5, Q3).
 */
function SessionChallenge({
  challenge,
  start,
  timeZone,
}: {
  challenge: ChallengeSummary;
  start: Date;
  timeZone: string;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? 'fr';
  const titleId = useId();
  const detail = useChallenge(challenge.id);
  const wods = useWods(challenge.id);
  const week = detail.data && weekAt(detail.data.weeks, start);
  const sessions = useMyActivitiesBetween(week?.starts_at, week?.ends_at);
  const days = week ? weekDays(week, challenge.timezone) : [];
  const zone = otherTimeZoneName(challenge.timezone, timeZone, locale);
  const carried = sessions.data && carriedWods(sessions.data, challenge.id);
  const failed = [detail, wods, sessions].filter((query) => !query.data && query.isError);
  return (
    <li>
      <h3
        id={titleId}
        className="text-xs font-bold tracking-[0.6px] [overflow-wrap:anywhere] text-muted uppercase"
      >
        {challenge.title}
      </h3>
      {week && (
        <p className="mt-1 text-sm text-muted">
          {t('activities.weekOf', {
            day: challengeDay(week.starts_at, challenge.timezone, locale),
          })}
          {zone && <span className="block">{zone}</span>}
        </p>
      )}
      {(detail.isPending || wods.isPending || (week && sessions.isPending)) && <LoadingState />}
      {failed[0] && (
        <ErrorState
          error={failed[0].error}
          onRetry={() => failed.forEach((query) => void query.refetch())}
        />
      )}
      {week && wods.data && carried && (
        // Another week: another choice, none at first.
        <WodChoice
          key={week.number}
          challengeId={challenge.id}
          labelledBy={titleId}
          wods={wods.data.filter((wod) => days.includes(wod.day))}
          carried={carried}
          timeZone={challenge.timezone}
        />
      )}
    </li>
  );
}

/**
 * One of these WODs, or none, chosen at first, those `carried` closed with the
 * start of their session in `timeZone`; the chosen one, a field of the form,
 * shows its parts.
 */
function WodChoice({
  challengeId,
  labelledBy,
  wods,
  carried,
  timeZone,
}: {
  challengeId: string;
  labelledBy: string;
  wods: WOD[];
  carried: ReadonlyMap<string, string>;
  timeZone: string;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? 'fr';
  const name = useId();
  const path = `wod_choices.${challengeId}` as const;
  const choice = useController<ActivityCreateInput, typeof path>({
    name: path,
    defaultValue: null,
    shouldUnregister: true,
  });
  const error = useFormState<ActivityCreateInput>({ name: path }).errors.wod_choices?.[challengeId];
  const chosen = choice.field.value?.id ?? '';
  if (wods.length === 0) return <p className="mt-2 text-sm text-muted">{t('sessionWods.empty')}</p>;
  // A WOD deleted meanwhile is no longer chosen.
  const chosenWod = wods.find((wod) => wod.id === chosen && !carried.has(wod.id));
  const carriedIn = (wodId: string) => {
    const start = carried.get(wodId);
    return start === undefined
      ? undefined
      : t('sessionWods.carried', { start: activityStart(new Date(start), timeZone, locale) });
  };
  const options = [
    ...wods.map((wod) => ({
      id: wod.id,
      // A calendar day, read as it is written.
      label: challengeStartDay(wod.day, 'UTC', locale),
      text: carriedIn(wod.id) ?? wod.title ?? wod.description,
    })),
    { id: '', label: t('sessionWods.none'), text: t('sessionWods.noneHint') },
  ];
  return (
    <fieldset
      aria-labelledby={labelledBy}
      aria-describedby={error ? `${name}-error` : undefined}
      className="mt-3 flex min-w-0 flex-col gap-3"
    >
      {options.map(({ id, label, text }) => (
        <div key={id} className={carried.has(id) ? 'rounded-row bg-segment' : choiceFrameClass}>
          <label className="flex min-h-11 items-start gap-3 p-4 has-[input]:cursor-pointer">
            {carried.has(id) ? (
              <Lock aria-hidden="true" className="mt-0.5 size-5 flex-none text-muted" />
            ) : (
              <input
                type="radio"
                name={name}
                // None checked once the chosen one is gone: « Aucun WOD » can be chosen.
                checked={id === chosen}
                onChange={() => choice.field.onChange(wods.find((wod) => wod.id === id) ?? null)}
                // A WOD chosen without a score takes the focus.
                ref={chosenWod && id === chosenWod.id ? choice.field.ref : undefined}
                className="mt-0.5 size-5 flex-none accent-accent"
              />
            )}
            {/* A closed one says its session whole. */}
            <span
              className={`min-w-0 [overflow-wrap:anywhere] ${carried.has(id) ? '' : 'line-clamp-2'}`}
            >
              <span className="inline-block font-bold first-letter:uppercase">{label}</span>
              <span className="text-muted"> · {text}</span>
            </span>
          </label>
          {/* Another WOD chosen, these fields go, and what they held. */}
          {chosenWod && id === chosenWod.id && (
            <ol className="px-4 pb-4">
              {chosenWod.parts.map((part) => (
                <WodPartScore key={part.id} wodId={id} part={part} />
              ))}
            </ol>
          )}
        </div>
      ))}
      <FieldError id={`${name}-error`} message={error?.message} />
    </fieldset>
  );
}

const LEVELS = ['rx', 'scaled'] as const;

/** A part of the chosen WOD (time cap, time and rounds fields: SC-WEB-201). */
function WodPartScore({ wodId, part }: { wodId: string; part: WODPart }) {
  const { t } = useTranslation();
  const id = useId();
  const letter = partLetter(part.position);
  const { score_type: type } = part;
  const error = useFormState<ActivityCreateInput>({ name: `wod_scores.${wodId}.${part.id}` }).errors
    .wod_scores?.[wodId]?.[part.id]?.value?.message;
  return (
    <li className="mt-4 border-t border-border pt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <p className="font-bold [overflow-wrap:anywhere] whitespace-pre-line">
          {letter}. {part.description}
        </p>
        <span id={`${id}-type`} className="text-sm text-muted">
          {t(`challengeProgram.score.${type}`)}
        </span>
      </div>
      {type !== 'time' && type !== 'rounds_reps' && (
        <OneValueScore wodId={wodId} part={part} id={id} />
      )}
      <FieldError id={`${id}-error`} message={error} />
    </li>
  );
}

/** A part scored by one value: its field, in its unit, and Rx or Scaled (Scaled at first). */
function OneValueScore({ wodId, part, id }: { wodId: string; part: WODPart; id: string }) {
  const { t } = useTranslation();
  const letter = partLetter(part.position);
  const { score_type: type, load_unit: unit } = part;
  const path = `wod_scores.${wodId}.${part.id}` as const;
  const { register, getFieldState, formState } = useFormContext<ActivityCreateInput>();
  const { invalid } = getFieldState(`${path}.value`, formState);
  const rx = useController({ name: `${path}.rx`, defaultValue: false, shouldUnregister: true });
  return (
    <div className="mt-3 flex flex-col gap-3 md:flex-row">
      <div className="relative md:flex-1">
        <label htmlFor={id} className="sr-only">
          {t('sessionWods.value', { letter })}
        </label>
        <input
          id={id}
          inputMode={type === 'reps' || type === 'calories' ? 'numeric' : 'decimal'}
          autoComplete="off"
          aria-invalid={invalid ? true : undefined}
          aria-describedby={`${id}-type ${id}-unit${invalid ? ` ${id}-error` : ''}`}
          className={`${inputClass} mt-0! h-13 w-full pr-16`}
          {...register(`${path}.value`, { shouldUnregister: true })}
        />
        <span id={`${id}-unit`} className={unitClass}>
          {t(`sessionWods.unit.${unit ?? type}`)}
        </span>
      </div>
      <div className="md:w-64 md:flex-none">
        <Segmented
          legend={t('sessionWods.level', { letter })}
          options={LEVELS}
          selected={rx.field.value ? 'rx' : 'scaled'}
          onSelect={(level) => rx.field.onChange(level === 'rx')}
          label={(level) => t(`sessionWods.${level}`)}
          hideLegend
        />
      </div>
    </div>
  );
}
