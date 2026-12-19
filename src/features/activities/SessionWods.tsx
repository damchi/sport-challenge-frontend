import { Lock } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { useController, useFormContext, useFormState } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import type { WOD } from '../../api/hooks/useChallenges';
import type { Activity } from '../../api/hooks/useActivities';
import { ErrorState } from '../../components/states/ErrorState';
import { LoadingState } from '../../components/states/LoadingState';
import { carriedWods, crossfitChallengesAt, weekAt } from '../../domain/activity';
import { weekDays } from '../../domain/challengeWindow';
import { activityStart, challengeDay, otherTimeZoneName } from '../../domain/format/challengeDates';
import type { ActivityCreateInput, ChosenWod } from '../../domain/schemas/activity';
import { FieldError } from '../challenges/create/FieldError';
import { choiceFrameClass } from '../challenges/create/fields';
import { useWodName } from '../challenges/program/useWodName';
import { useWodSummary } from '../challenges/program/useWodSummary';
import type { Division } from '../../domain/schemas/profile';
import { WodResultFields } from './WodResultFields';
import type { WodChallenge, WodSource } from './wodSource';

/**
 * The CrossFit challenges of `source` a session started at `start` counts
 * in, each with its week that holds the start and the WODs done. Nothing
 * without such a challenge, nor while they first load: those already found
 * show while the next pages load. Hidden while the start is incomplete: it
 * keeps the last complete one, so the choices stay while the week does.
 * While `held`, the start is being typed: it keeps its week too, the values
 * it passes through not yet chosen.
 * `timeZone` is the one the start is entered in. `refusal`, the translation
 * key and values of the server's refusal of the WODs sent, is said under the hint and
 * takes the focus. The `edited` session's WODs are not already entered.
 * `chosenWods`, the WOD ids checked in a challenge, are checked at first
 * there, in place of the `edited` one's.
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
export type EditedSession = Pick<Activity, 'id' | 'wod_results'>;

/** A WOD whose result a session takes. */
type EnterableWod = WOD & Pick<ChosenWod, 'format' | 'scoring'>;

/** The WOD ids checked in each challenge. */
export type ChosenWods = Readonly<Record<string, readonly string[]>>;

/** The key of a text about the sessions: the account's for an admin, else the reader's. */
const sessionsKey = (key: string, forAdmin: boolean) =>
  forAdmin ? `admin.activityForm.sessionWods.${key}` : `sessionWods.${key}`;

/**
 * One challenge: its week, from the server, in its own time zone, named when
 * it is not `timeZone`, and the WODs of that week, those another session
 * than the `edited` one already carries closed, as many as the session
 * takes (README backend §2.5, Q-S). Once the week is locked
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
  const division = source.useDivision();
  const week = detail.data && weekAt(detail.data.weeks, start);
  // A typing aid: the instant is the server's, its clock judges (week_locked).
  const locked = !forAdmin && !!week && Date.parse(week.locks_at) <= now().getTime();
  const sessions = source.useSessionsBetween(week?.starts_at, week?.ends_at);
  const days = week ? weekDays(week, challenge.timezone) : [];
  const zone = otherTimeZoneName(challenge.timezone, timeZone, locale);
  const others = sessions.data?.filter((session) => session.id !== edited?.id);
  const carried = others && carriedWods(others, challenge.id);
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
      {!locked && week && wods.data && carried && (
        // Another week: other WODs, none checked at first.
        <WodChecks
          key={week.number}
          challengeId={challenge.id}
          labelledBy={titleId}
          wods={wods.data.filter((wod) => days.includes(wod.day))}
          carried={carried}
          recorded={
            chosenWods?.[challenge.id] ??
            (edited?.wod_results ?? []).flatMap((recorded) =>
              recorded.challenge_id === challenge.id ? [recorded.wod_id] : [],
            )
          }
          timeZone={challenge.timezone}
          division={division}
          forAdmin={forAdmin}
        />
      )}
    </li>
  );
}

/**
 * These WODs, each with its box, as many checked as wanted (README backend
 * §2.5, Q-S); those `carried` closed with the start of their session in
 * `timeZone`; at first the `recorded` ones still there. Each checked one, a
 * field of the form, shows the fields of its result, its exercises with the
 * values of `division`.
 */
function WodChecks({
  challengeId,
  labelledBy,
  wods,
  carried,
  recorded,
  timeZone,
  division,
  forAdmin,
}: {
  challengeId: string;
  labelledBy: string;
  wods: EnterableWod[];
  carried: ReadonlyMap<string, string>;
  recorded: readonly string[];
  timeZone: string;
  division: Division | null | undefined;
  forAdmin: boolean;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? 'fr';
  const wodName = useWodName();
  const summary = useWodSummary();
  const name = useId();
  const open = (wod: EnterableWod) => !carried.has(wod.id);
  const choice = useWodChoice(
    challengeId,
    wods.filter((wod) => recorded.includes(wod.id) && open(wod)),
  );
  const error = useFormState<ActivityCreateInput>({ name: choice.field.name }).errors.wod_choices?.[
    challengeId
  ];
  const { setValue } = useFormContext<ActivityCreateInput>();
  const held = choice.field.value ?? [];
  // A WOD deleted or carried meanwhile is no longer checked; in the program's order.
  const checked = wods.filter((wod) => held.some(({ id }) => id === wod.id) && open(wod));
  // The program reloaded: what is checked, sent and summed up is the WODs shown,
  // as they are now. The form holds copies: compared by content.
  const outdated = JSON.stringify(held) !== JSON.stringify(checked);
  useEffect(() => {
    if (outdated) setValue(choice.field.name, checked);
  }, [outdated, checked, choice.field.name, setValue]);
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
  const toggle = (wod: EnterableWod) =>
    choice.field.onChange(
      wods.filter((candidate) =>
        candidate === wod ? !checked.includes(wod) : checked.includes(candidate),
      ),
    );
  return (
    <fieldset
      aria-labelledby={labelledBy}
      aria-describedby={error ? `${name}-error` : undefined}
      className="mt-3 flex min-w-0 flex-col gap-3"
    >
      {wods.map((wod) => {
        // The WOD's name alone names its box and the group of its fields;
        // the rest describes it (design.md, card « affiche », Accessibilité).
        const nameId = `${name}-${wod.id}-name`;
        const textId = `${name}-${wod.id}-text`;
        // The description of a WOD without exercises, until SC-WEB-468.
        const text = carriedIn(wod.id) ?? (summary(wod) || wod.description);
        const first = wod.id === checked[0]?.id;
        const Row = open(wod) ? 'label' : 'div';
        return (
          <div
            key={wod.id}
            role="group"
            aria-labelledby={nameId}
            className={open(wod) ? choiceFrameClass : 'rounded-row bg-segment'}
          >
            <Row className="flex min-h-11 items-start gap-3 p-4 has-[input]:cursor-pointer">
              {open(wod) ? (
                <input
                  type="checkbox"
                  checked={checked.includes(wod)}
                  onChange={() => toggle(wod)}
                  aria-labelledby={nameId}
                  aria-describedby={first && error ? `${textId} ${name}-error` : textId}
                  // A WOD checked without a result: the first one checked takes the focus.
                  ref={first ? choice.field.ref : undefined}
                  className="mt-0.5 size-5 flex-none accent-accent"
                />
              ) : (
                <Lock aria-hidden="true" className="mt-0.5 size-5 flex-none text-muted" />
              )}
              {/* A closed one says its session whole. */}
              <span
                className={`min-w-0 [overflow-wrap:anywhere] ${open(wod) ? 'line-clamp-2' : ''}`}
              >
                <span id={nameId} className="font-bold">
                  {wodName(wod)}
                </span>
                <span id={textId} className="text-muted">
                  {text && <> · {text}</>}
                </span>
              </span>
            </Row>
            {/* Unchecked, these fields go, and what they held. */}
            {checked.includes(wod) && (
              <WodResultFields wod={wod} division={division} forAdmin={forAdmin} />
            )}
          </div>
        );
      })}
      <FieldError id={`${name}-error`} message={error?.message} />
    </fieldset>
  );
}

/**
 * The field of the WODs checked in a challenge, at first `initial`, gone with
 * its component. Set again once mounted, as registering it alone does not
 * notify `useWatch`: the summary counts the challenge at once. Not dirty: a
 * mere display does not warn before leaving.
 */
function useWodChoice(challengeId: string, initial: EnterableWod[]) {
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
