import { Lock } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { useController, useFormContext, useFormState, useWatch } from 'react-hook-form';
import { Trans, useTranslation } from 'react-i18next';
import type { WOD, WODPart } from '../../api/hooks/useChallenges';
import type { Activity } from '../../api/hooks/useActivities';
import { Segmented } from '../../components/Segmented';
import { ErrorState } from '../../components/states/ErrorState';
import { LoadingState } from '../../components/states/LoadingState';
import { carriedWods, crossfitChallengesAt, weekAt, wodOfTheDay } from '../../domain/activity';
import { weekDays } from '../../domain/challengeWindow';
import { activityClock } from '../../domain/format/activityDates';
import {
  activityStart,
  challengeDay,
  challengeStartDay,
  otherTimeZoneName,
} from '../../domain/format/challengeDates';
import { formatTimeCap } from '../../domain/format/duration';
import { partLetter } from '../../domain/format/wodScore';
import type { ActivityCreateInput } from '../../domain/schemas/activity';
import { FieldError } from '../challenges/create/FieldError';
import { choiceFrameClass, inputClass, unitClass } from '../challenges/create/fields';
import { WodResultFields } from './WodResultFields';
import type { WodChallenge, WodSource } from './wodSource';

/**
 * The CrossFit challenges of `source` a session started at `start` counts
 * in, each with its week that holds the start and the choice of the WOD done. Nothing
 * without such a challenge, nor while they first load: those already found
 * show while the next pages load. Hidden while the start is incomplete: it
 * keeps the last complete one, so the choices stay while the week does.
 * While `held`, the start is being typed: it keeps its week too, the values
 * it passes through not yet chosen.
 * `timeZone` is the one the start is entered in. `refusal`, the translation
 * key and values of the server's refusal of the WODs sent, is said under the hint and
 * takes the focus. The `edited` session's WODs are not already entered.
 * `chosenWods`, the WOD id chosen in a challenge (null: none), is chosen at
 * first there, in place of the `edited` one's.
 * `forAdmin` speaks of the account's sessions, not of the reader's.
 * `now` tells the weeks already locked.
 */
export function SessionWods({
  source,
  start,
  timeZone,
  now,
  refusal,
  edited,
  chosenWods,
  forAdmin = false,
  held = false,
}: {
  source: WodSource;
  start: Date | undefined;
  timeZone: string;
  now: () => Date;
  refusal?: { key: string; values: Record<string, string> };
  edited?: EditedSession;
  chosenWods?: ChosenWods;
  forAdmin?: boolean;
  held?: boolean;
}) {
  const { t } = useTranslation();
  const [lastStart, setLastStart] = useState(start);
  const [retried, setRetried] = useState(false);
  const mine = source.useChallenges();
  if (start && !held && start.getTime() !== lastStart?.getTime()) setLastStart(start);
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
      {refusal && (
        <p
          ref={focusOnMount}
          tabIndex={-1}
          role="alert"
          className="mb-4 font-semibold text-risk-fg"
        >
          {t(refusal.key, refusal.values)}
        </p>
      )}
      {challenges.length > 0 && (
        <ul className="flex flex-col gap-6">
          {challenges.map((challenge) => (
            <SessionChallenge
              key={challenge.id}
              source={source}
              challenge={challenge}
              start={lastStart}
              timeZone={timeZone}
              now={now}
              edited={edited}
              chosenWods={chosenWods}
              forAdmin={forAdmin}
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

// Stable: the message takes the focus once shown, not at each render.
const focusOnMount = (element: HTMLElement | null) => element?.focus();

/** The session changed, as far as its WODs go. */
export type EditedSession = Pick<Activity, 'id' | 'scores' | 'wod_results'>;

/** The WOD id chosen in each challenge, null for none. */
export type ChosenWods = Readonly<Record<string, string | null>>;

/** The key of a text about the sessions: the account's for an admin, else the reader's. */
const sessionsKey = (key: string, forAdmin: boolean) =>
  forAdmin ? `admin.activityForm.sessionWods.${key}` : `sessionWods.${key}`;

/**
 * One challenge: its week, from the server, in its own time zone, named when
 * it is not `timeZone`, and the WODs of that week, those another session
 * than the `edited` one already carries closed, none when one of the same
 * day already carries one (README backend §2.5, Q3). Once the week is locked
 * at `now`, said in place of the WODs, except to an admin, who corrects it
 * (README backend §2.12).
 */
function SessionChallenge({
  source,
  challenge,
  start,
  timeZone,
  now,
  edited,
  chosenWods,
  forAdmin,
}: {
  source: WodSource;
  challenge: WodChallenge;
  start: Date;
  timeZone: string;
  now: () => Date;
  edited?: EditedSession;
  chosenWods?: ChosenWods;
  forAdmin: boolean;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? 'fr';
  const titleId = useId();
  const detail = source.useChallenge(challenge.id);
  const wods = source.useWods(challenge.id);
  const week = detail.data && weekAt(detail.data.weeks, start);
  // A typing aid: the instant is the server's, its clock judges (week_locked).
  const locked = !forAdmin && !!week && Date.parse(week.locks_at) <= now().getTime();
  const sessions = source.useSessionsBetween(week?.starts_at, week?.ends_at);
  const days = week ? weekDays(week, challenge.timezone) : [];
  const zone = otherTimeZoneName(challenge.timezone, timeZone, locale);
  const others = sessions.data?.filter((session) => session.id !== edited?.id);
  const carried = others && carriedWods(others, challenge.id);
  const dayWod = others && wodOfTheDay(others, challenge.id, start, challenge.timezone);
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
      {locked && (
        <p className="mt-3 flex gap-3 rounded-row bg-segment p-4">
          <Lock aria-hidden="true" className="mt-0.5 size-5 flex-none text-muted" />
          <span className="min-w-0 [overflow-wrap:anywhere]">{t('sessionWods.weekLocked')}</span>
        </p>
      )}
      {!locked && week && wods.data && carried && dayWod && (
        <DayTaken
          challengeId={challenge.id}
          dayWod={dayWod}
          timeZone={challenge.timezone}
          forAdmin={forAdmin}
        />
      )}
      {!locked && week && wods.data && carried && !dayWod && (
        // Another week: another choice, none at first.
        <WodChoice
          key={week.number}
          challengeId={challenge.id}
          labelledBy={titleId}
          wods={wods.data.filter((wod) => days.includes(wod.day))}
          carried={carried}
          recorded={
            chosenWods && challenge.id in chosenWods
              ? (chosenWods[challenge.id] ?? undefined)
              : // A WOD has part scores or a result, never both.
                [...(edited?.scores ?? []), ...(edited?.wod_results ?? [])].find(
                  (recorded) => recorded.challenge_id === challenge.id,
                )?.wod_id
          }
          timeZone={challenge.timezone}
          forAdmin={forAdmin}
        />
      )}
    </li>
  );
}

/**
 * In place of the WODs: another session that day carries one of the
 * challenge, `dayWod`, in `timeZone`. This one goes with « Aucun WOD », as
 * the box says: a changed session's scores of the challenge are removed.
 */
function DayTaken({
  challengeId,
  dayWod,
  timeZone,
  forAdmin,
}: {
  challengeId: string;
  dayWod: { day: string; startedAt: string };
  timeZone: string;
  forAdmin: boolean;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? 'fr';
  useWodChoice(challengeId, null);
  return (
    <div className="mt-3 flex gap-3 rounded-row bg-segment p-4">
      <Lock aria-hidden="true" className="mt-0.5 size-5 flex-none text-muted" />
      <p className="min-w-0 [overflow-wrap:anywhere]">
        <Trans
          i18nKey={sessionsKey('dayTaken', forAdmin)}
          values={{
            // A calendar day, read as it is written.
            day: challengeStartDay(dayWod.day, 'UTC', locale),
            time: activityClock(dayWod.startedAt, timeZone, locale),
          }}
          components={{ b: <strong /> }}
        />{' '}
        <span className="text-muted">{t(sessionsKey('attendanceOnly', forAdmin))}</span>
      </p>
    </div>
  );
}

/**
 * One of these WODs, those `carried` closed with the start of their session
 * in `timeZone`; at first the `recorded` one if it is still there, else none.
 * The chosen one, a field of the form, shows its parts.
 */
function WodChoice({
  challengeId,
  labelledBy,
  wods,
  carried,
  recorded,
  timeZone,
  forAdmin,
}: {
  challengeId: string;
  labelledBy: string;
  wods: WOD[];
  carried: ReadonlyMap<string, string>;
  recorded: string | undefined;
  timeZone: string;
  forAdmin: boolean;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? 'fr';
  const name = useId();
  const choice = useWodChoice(
    challengeId,
    wods.find((wod) => wod.id === recorded && !carried.has(wod.id)) ?? null,
  );
  const error = useFormState<ActivityCreateInput>({ name: choice.field.name }).errors.wod_choices?.[
    challengeId
  ];
  const { setValue } = useFormContext<ActivityCreateInput>();
  const held = choice.field.value ?? null;
  const chosen = held?.id ?? '';
  // A WOD deleted or carried meanwhile is no longer chosen.
  const chosenWod = wods.find((wod) => wod.id === chosen && !carried.has(wod.id)) ?? null;
  // The program reloaded: what is checked, sent and summed up is the WOD shown,
  // its parts as they are now. The form holds a copy: compared by content.
  const outdated = JSON.stringify(held) !== JSON.stringify(chosenWod);
  useEffect(() => {
    if (outdated) setValue(choice.field.name, chosenWod);
  }, [outdated, chosenWod, choice.field.name, setValue]);
  if (wods.length === 0)
    return <p className="mt-2 text-sm text-muted">{t(sessionsKey('empty', forAdmin))}</p>;
  const carriedIn = (wodId: string) => {
    const start = carried.get(wodId);
    return start === undefined
      ? undefined
      : t(sessionsKey('carried', forAdmin), {
          start: activityStart(new Date(start), timeZone, locale),
        });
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
                // « Aucun WOD » checked once the chosen one is gone, as sent.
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
          {chosenWod?.id === id && chosenWod.format && chosenWod.scoring && (
            <WodResultFields
              wod={{ ...chosenWod, format: chosenWod.format, scoring: chosenWod.scoring }}
            />
          )}
          {chosenWod?.id === id && !chosenWod.format && (
            <ol className="px-4 pb-4">
              {/* A part without a score type has no score of its own. */}
              {chosenWod.parts
                .filter((part) => part.score_type !== null)
                .map((part) => (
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

/**
 * The field of the WOD chosen in a challenge, at first `initial`, gone with
 * its component. Set again once mounted, as registering it alone does not
 * notify `useWatch`: the summary counts the attendance at once. Not dirty: a
 * mere display does not warn before leaving.
 */
function useWodChoice(challengeId: string, initial: WOD | null) {
  const path = `wod_choices.${challengeId}` as const;
  const choice = useController<ActivityCreateInput, typeof path>({
    name: path,
    defaultValue: initial,
    shouldUnregister: true,
  });
  const { setValue, getValues } = useFormContext<ActivityCreateInput>();
  useEffect(() => {
    setValue(path, getValues(path));
  }, [path, setValue, getValues]);
  return choice;
}

const LEVELS = ['rx', 'scaled'] as const;

type ScoreField = 'value' | 'minutes' | 'seconds' | 'rounds' | 'reps';

// The fields of a score type: the reps done replace the time not finished at the cap.
function scoreFields(type: WODPart['score_type'], atCap: boolean): ScoreField[] {
  if (type === 'rounds_reps') return ['rounds', 'reps'];
  if (type !== 'time') return ['value'];
  return atCap ? ['reps'] : ['minutes', 'seconds'];
}

/**
 * A part of the chosen WOD, its type with its cap. A time with a cap can be
 * « not finished »: its reps done are typed instead.
 */
function WodPartScore({ wodId, part }: { wodId: string; part: WODPart }) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const letter = partLetter(part.position);
  const { score_type: type, time_cap_seconds: cap } = part;
  const path = `wod_scores.${wodId}.${part.id}` as const;
  const { register } = useFormContext<ActivityCreateInput>();
  const errors = useFormState<ActivityCreateInput>({ name: path }).errors.wod_scores?.[wodId]?.[
    part.id
  ];
  const atCap = useWatch<ActivityCreateInput, `${typeof path}.not_finished`>({
    name: `${path}.not_finished`,
  });
  const fields = scoreFields(type, cap !== null && atCap === true);
  return (
    <li className="mt-4 border-t border-border pt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <p className="font-bold [overflow-wrap:anywhere] whitespace-pre-line">
          {letter}. {part.description}
        </p>
        <span id={`${id}-type`} className="text-sm text-muted">
          {type === 'time' && cap !== null
            ? t('challengeProgram.timeCap', {
                cap: formatTimeCap(cap, i18n.resolvedLanguage ?? 'fr'),
              })
            : t(`challengeProgram.score.${type}`)}
        </span>
      </div>
      {type === 'time' && cap !== null && (
        <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-3">
          <input
            type="checkbox"
            aria-describedby={`${id}-type`}
            className="size-5 flex-none accent-accent"
            {...register(`${path}.not_finished`, { shouldUnregister: true })}
          />
          {t('sessionWods.notFinished')}
        </label>
      )}
      <ScoreFields wodId={wodId} part={part} id={id} fields={fields} />
      <FieldError
        id={`${id}-error`}
        message={fields.map((field) => errors?.[field]?.message).find(Boolean)}
      />
    </li>
  );
}

/** The fields of a part's score, each in its unit, and Rx or Scaled (Scaled at first). */
function ScoreFields({
  wodId,
  part,
  id,
  fields,
}: {
  wodId: string;
  part: WODPart;
  id: string;
  fields: ScoreField[];
}) {
  const { t } = useTranslation();
  const letter = partLetter(part.position);
  const { score_type: type, load_unit: unit } = part;
  const path = `wod_scores.${wodId}.${part.id}` as const;
  const { register, getFieldState, formState } = useFormContext<ActivityCreateInput>();
  const rx = useController({ name: `${path}.rx`, defaultValue: false, shouldUnregister: true });
  const units: Record<ScoreField, string> = {
    value: `sessionWods.unit.${unit ?? type}`,
    minutes: 'activityForm.fields.duration.unitMinutes',
    seconds: 'activityForm.fields.duration.unitSeconds',
    rounds: 'sessionWods.unit.rounds',
    reps: type === 'time' ? 'sessionWods.unit.capReps' : 'sessionWods.unit.reps',
  };
  return (
    <div className="mt-3 flex flex-col gap-3 md:flex-row">
      {/* One under the other when the text is enlarged. */}
      <div className="flex flex-wrap gap-3 md:flex-1">
        {fields.map((field) => {
          const { invalid } = getFieldState(`${path}.${field}`, formState);
          return (
            <div key={field} className="relative min-w-32 flex-1">
              <label htmlFor={`${id}-${field}`} className="sr-only">
                {t(field === 'value' ? 'sessionWods.value' : `sessionWods.field.${field}`, {
                  letter,
                })}
              </label>
              <input
                id={`${id}-${field}`}
                inputMode={
                  field !== 'value' || type === 'reps' || type === 'calories'
                    ? 'numeric'
                    : 'decimal'
                }
                autoComplete="off"
                aria-invalid={invalid ? true : undefined}
                aria-describedby={`${id}-type ${id}-${field}-unit${invalid ? ` ${id}-error` : ''}`}
                // « reps faites », the longest unit, is a whole line.
                className={`${inputClass} mt-0! h-13 w-full ${type === 'time' && field === 'reps' ? 'pr-28' : 'pr-16'}`}
                {...register(`${path}.${field}`, {
                  shouldUnregister: true,
                  // The one error of the part moves between its fields.
                  deps: fields
                    .filter((other) => other !== field)
                    .map((other) => `${path}.${other}` as const),
                })}
              />
              <span id={`${id}-${field}-unit`} className={unitClass}>
                {t(units[field])}
              </span>
            </div>
          );
        })}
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
