import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useRef, useState } from 'react';
import { FormProvider, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link, Navigate } from 'react-router';
import { ApiError, errorMessage } from '../../api/errors';
import {
  REFUSED_FOR_GOOD,
  useCreateActivity,
  useUpdateActivity,
  type Activity,
} from '../../api/hooks/useActivities';
import type { Sport } from '../../api/hooks/useSports';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { holdsEntry, sortSportsForEntry } from '../../domain/activity';
import { CROSSFIT } from '../../domain/challengeCreate';
import { toZonedDateTime } from '../../domain/challengeWindow';
import { activityStart, timeZoneName } from '../../domain/format/challengeDates';
import {
  activityCreateSchema,
  activityFormFieldOf,
  EMPTY_ACTIVITY_INPUT,
  startBeforeNow,
  startOf,
  takesElevation,
  wodEntryValues,
  type ActivityCreateInput,
  type ActivityCreateValues,
} from '../../domain/schemas/activity';
import { FieldError } from '../challenges/create/FieldError';
import { describedBy, inputClass, unitClass } from '../challenges/create/fields';
import { useLeaveWarning } from '../challenges/create/useLeaveWarning';
import { useSportName } from '../challenges/create/useSportName';
import { ActivitySaved } from './ActivitySaved';
import { ActivitySummary } from './ActivitySummary';
import {
  SessionWods,
  WodResultSection,
  type ChosenWods,
  type EditedSession,
  type WodEntry,
} from './SessionWods';
import { useActivityFormData } from './useActivityFormData';
import { myWodSource, type WodSource } from './wodSource';
import type { BackLink } from './useEntryOrigin';

const DURATION_PARTS = ['hours', 'minutes', 'seconds'] as const;
// The start's time of day: an hour and minutes, on 24 hours.
const CLOCK_PARTS = ['start_hour', 'start_minute'] as const;
const CLOCK_LABELS = {
  start_hour: 'activityForm.fields.startedAt.hour',
  start_minute: 'activityForm.fields.startedAt.minute',
} as const;
// The keys that type a day in the date field: the others (Enter that sends,
// Space or Alt that open the calendar, a shortcut) let the WODs follow it.
const DAY_TYPING_KEY = /^(\d|Arrow\w+|Backspace|Delete)$/;
const CLOCK_UNITS = {
  start_hour: 'activityForm.fields.duration.unitHours',
  start_minute: 'activityForm.fields.duration.unitMinutes',
} as const;
const DURATION_UNITS = {
  hours: 'activityForm.fields.duration.unitHours',
  minutes: 'activityForm.fields.duration.unitMinutes',
  seconds: 'activityForm.fields.duration.unitSeconds',
} as const;
// Refusals of the WODs a session carries: said in « Scores de WOD ».
const WOD_REFUSALS = new Set(['wod_already_entered', 'wod_other_week', 'wod_part_unavailable']);
// A section's title: "Sport", "Début", "Durée", "Distance".
const legendClass = 'font-display text-lg font-bold';
// A sport to pick: accent once chosen, the ring adding the second pixel
// without moving the text (the state is not given by the colour alone).
const sportChipClass =
  'flex min-h-13 cursor-pointer items-center justify-center rounded-row border border-border bg-surface px-2 py-2 hover-choice text-center text-sm font-bold break-words hyphens-auto md:text-base has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:checked]:text-accent has-[:checked]:ring-1 has-[:checked]:ring-accent has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent';

/**
 * Entry of an activity, once the catalogue of sports and the user's ongoing
 * challenges are loaded: the start is read in the device's time zone, with
 * its equivalent in the one they share when it differs. Tests give `now`, the device's time
 * zone and the maker of idempotency keys. Once recorded, the outcome stays
 * whatever the queries reloading afterwards do. Cancelling and the outcome
 * lead to `back` when given (the challenge it was opened from). With
 * `wodEntry`, it opens to validate that WOD, and recording it leads back to
 * its week of the program.
 */
export function ActivityForm({
  now,
  deviceTimeZone,
  newIdempotencyKey,
  back,
  wodEntry,
}: {
  now?: () => Date;
  deviceTimeZone?: string;
  newIdempotencyKey?: () => string;
  back?: BackLink | undefined;
  wodEntry?: WodEntry;
}) {
  const { t, i18n } = useTranslation();
  const makeKey = newIdempotencyKey ?? (() => crypto.randomUUID());
  const createActivity = useCreateActivity();
  const updateActivity = useUpdateActivity();
  // Chosen once per entry; it goes with every attempt that may have been
  // recorded.
  const [idempotencyKey, setIdempotencyKey] = useState(makeKey);
  // The entries sent with this key without a clear answer: one of them may
  // have been recorded.
  const uncertain = useRef<ActivityCreateValues[]>([]);
  const [saved, setSaved] = useState<Activity>();
  // Why the entry corrected after an uncertain attempt was not applied.
  const [correctionRefused, setCorrectionRefused] = useState<string>();
  const loaded = useActivityFormData(deviceTimeZone, saved !== undefined);
  if (saved && wodEntry && !correctionRefused) {
    return (
      <Navigate
        replace
        to={`/challenges/${wodEntry.challenge.id}/program`}
        state={{ week: wodEntry.week.number }}
      />
    );
  }
  if (saved) {
    return (
      <ActivitySaved
        title={t('activityForm.saved.title')}
        contributions={saved.contributions}
        refusal={
          correctionRefused &&
          t('activityForm.saved.correctionRefused', { reason: correctionRefused })
        }
        back={back}
      />
    );
  }
  if (loaded.state !== 'ready') return loaded.view;

  const record = async (activity: ActivityCreateValues) => {
    let created: Activity;
    let replayed: boolean;
    try {
      ({ activity: created, replayed } = await createActivity.mutateAsync({
        activity,
        idempotencyKey,
      }));
    } catch (error) {
      // Refused for good by the contract (400, 404, 409, 422): this attempt
      // recorded nothing, the corrected entry goes with a new key, unless an
      // uncertain attempt came first: it may have been recorded, and only
      // its key gives it back, so the key stays until the server says it is
      // gone. Otherwise (no answer, server error, timeout) this one may have
      // been: the same key comes again, so nothing is recorded twice.
      if (!(error instanceof ApiError && REFUSED_FOR_GOOD.has(error.status))) {
        uncertain.current.push(activity);
      } else if (uncertain.current.length === 0 || error.code === 'activity_not_found') {
        setIdempotencyKey(makeKey());
        uncertain.current = [];
      }
      throw error;
    }
    // Given back, an attempt recorded before: this entry when every one sent
    // was the same. Otherwise its WOD results, which no answer shows, may not
    // be this entry's once some were sent.
    const sameEntry = uncertain.current.every(
      (sent) => JSON.stringify(sent) === JSON.stringify(activity),
    );
    const resultsSent = [...uncertain.current, activity].some(
      ({ wod_results: results }) => results !== undefined,
    );
    const sameFields = holdsEntry(created, activity);
    if (!replayed || sameEntry || (!resultsSent && sameFields)) {
      setSaved(created);
      return;
    }
    // An uncertain attempt was recorded after all, with the entry as it was
    // then: the server gives it back, whatever was sent again. The entry
    // corrected since replaces it (owner's decision, 2026-11-26).
    try {
      setSaved(await updateActivity.mutateAsync({ activityId: created.id, activity }));
    } catch (error) {
      // Only the WOD results may differ, and the failure may pass: said by the
      // form, whose button tries again. It may have been applied all the same:
      // going back to the first entry is then a change too.
      if (sameFields && !(error instanceof ApiError && REFUSED_FOR_GOOD.has(error.status))) {
        uncertain.current.push(activity);
        throw error;
      }
      const { key, values } =
        error instanceof ApiError
          ? error.code === 'week_locked'
            ? { key: 'activityEdit.weekLocked', values: {} }
            : errorMessage(error, (candidate) => i18n.exists(candidate))
          : { key: 'errors.unknown', values: {} };
      setCorrectionRefused(t(key, values));
      setSaved(created);
    }
  };

  const currentTime = now ?? (() => new Date());
  return (
    <ActivityFormFields
      sports={loaded.sports}
      timeZone={loaded.timeZone}
      challengeTimeZone={loaded.challengeTimeZone}
      now={currentTime}
      initialValues={
        wodEntry ? wodEntryValues(wodEntry, currentTime(), loaded.timeZone) : EMPTY_ACTIVITY_INPUT
      }
      submitKey={wodEntry ? 'wodValidation.submit' : 'activityForm.submit'}
      busy={createActivity.isPending || updateActivity.isPending}
      save={record}
      wodSource={myWodSource}
      wodEntry={wodEntry}
      cancelTo={back?.to}
    />
  );
}

/**
 * The fields: a sport of the catalogue, picked among chips in the mockups'
 * order (or "other", with a free label), the start's day and time, read in
 * `timeZone` and said so, with its equivalent in `challengeTimeZone` when
 * given, the duration (always) and the distance, shown only
 * when the sport has one: required, or optional for "other", then the
 * optional elevation gain, shown only when the sport takes one and a
 * distance is typed (emptied once hidden). No speed: the
 * API computes it. A summary of the entry goes with them. They open with
 * `initialValues`; `save` sends the request and throws the API's refusal,
 * shown here: on the refused fields, or above the button (`weekLockedKey`
 * words a week that has ended; `errorScope` holds the caller's own words for
 * the API's codes). `submitKey` holds the button's label and busy label;
 * "Annuler" goes to `cancelTo`. `forAdmin` words the hints for an admin entering
 * someone else's session. With `wodSource`, a CrossFit session shows the
 * challenges it counts in, read from that source (SessionWods), the `edited`
 * one's WODs chosen at first, or the `chosenWods`; `save` gets those shown
 * too, and a copy of the entry as typed, WODs chosen included. With
 * `wodEntry`, that WOD comes first in place of the sport, and the start goes
 * back by the duration typed until the user changes it. Leaving with
 * a changed entry asks first.
 */
export function ActivityFormFields({
  sports,
  timeZone,
  challengeTimeZone,
  now,
  initialValues,
  submitKey,
  busy,
  save,
  weekLockedKey,
  errorScope,
  cancelTo = '/activities',
  wodSource,
  forAdmin = false,
  edited,
  chosenWods,
  wodEntry,
}: {
  sports: readonly Sport[];
  timeZone: string;
  challengeTimeZone?: string;
  now: () => Date;
  initialValues: ActivityCreateInput;
  submitKey:
    | 'activityForm.submit'
    | 'activityEdit.submit'
    | 'admin.activityForm.preview'
    | 'wodValidation.submit';
  busy: boolean;
  save: (
    activity: ActivityCreateValues,
    wodChallenges: readonly string[],
    entry: ActivityCreateInput,
  ) => Promise<void>;
  weekLockedKey?: 'activityEdit.weekLocked';
  errorScope?: string;
  cancelTo?: string;
  wodSource?: WodSource;
  forAdmin?: boolean;
  edited?: EditedSession;
  chosenWods?: ChosenWods;
  wodEntry?: WodEntry;
}) {
  const { t, i18n } = useTranslation();
  const sportName = useSportName();
  const [submitError, setSubmitError] = useState<string>();
  // A refusal of the WODs, as a translation key and its values: shown in their section.
  const [wodRefusal, setWodRefusal] = useState<{ key: string; values: Record<string, string> }>();
  // Set at once, unlike the mutation's state: a second click in the same
  // instant sends nothing.
  const sending = useRef(false);
  // The next refusal message takes the focus once shown.
  const focusError = useRef(false);
  const locale = i18n.resolvedLanguage ?? 'fr';
  const sorted = sortSportsForEntry(sports, sportName, locale);
  const form = useForm<ActivityCreateInput, unknown, ActivityCreateValues>({
    resolver: zodResolver(activityCreateSchema(now, sports, timeZone)),
    // Checked once the field is left, then at each keystroke.
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: initialValues,
  });
  const {
    register,
    formState: { errors, dirtyFields },
  } = form;
  // Saved, the form gives way to the outcome: the warning goes with it.
  const blocker = useLeaveWarning(Object.keys(dirtyFields).length > 0);
  const sportCode = useWatch({ control: form.control, name: 'sport_code' });
  const distanceKm = useWatch({ control: form.control, name: 'distance_km' });
  const [startDate, startHour, startMinute] = useWatch({
    control: form.control,
    name: ['start_date', 'start_hour', 'start_minute'],
  });
  const wodChoices = useWatch({ control: form.control, name: 'wod_choices' });
  // A refusal of the WODs goes once the sport, the start or a WOD checked changes.
  const refusedEntry = [sportCode, startDate, startHour, startMinute]
    .concat(Object.values(wodChoices ?? {}).map((wods) => wods.map(({ id }) => id).join()))
    .join('|');
  const [refusalFor, setRefusalFor] = useState(refusedEntry);
  if (refusedEntry !== refusalFor) {
    setRefusalFor(refusedEntry);
    setWodRefusal(undefined);
  }
  // Typed at the keyboard, the day passes through others (12, 1, 13): the
  // WODs keep their week until the field is left or clicked, or another key.
  const [dayTyped, setDayTyped] = useState(false);
  // The start typed by the user: the duration no longer moves it.
  const [startTyped, setStartTyped] = useState(false);
  const keepStart = () => setStartTyped(true);
  const moveStart = () => {
    if (!wodEntry || startTyped) return;
    const moved = startBeforeNow(form.getValues(), now(), timeZone);
    if (!moved) return;
    form.setValue('start_date', moved.start_date);
    form.setValue('start_hour', moved.start_hour);
    form.setValue('start_minute', moved.start_minute);
  };
  const startDateField = register('start_date', { deps: [...CLOCK_PARTS], onChange: keepStart });
  const entryStart = startOf(
    { start_date: startDate, start_hour: startHour, start_minute: startMinute },
    timeZone,
  );
  const sport = sports.find((candidate) => candidate.code === sportCode);
  const mode = sport?.distance_mode;
  const hasElevation = takesElevation(sport, distanceKm);
  // Hidden, it holds nothing: shown again, it opens empty. Only the user's
  // change of sport or distance hides it, and that change alone tells
  // whether the entry is changed: emptying it marks nothing.
  useEffect(() => {
    if (!hasElevation && form.getValues('elevation_m') !== '') {
      form.setValue('elevation_m', '');
      form.clearErrors('elevation_m');
    }
  }, [hasElevation, form]);

  // validation_failed names the refused fields: each shows an error where it
  // is entered, a WOD result's found by the `activity` sent. A refusal of its WODs
  // is said in their section, other codes above the button.
  const showError = (error: unknown, activity: ActivityCreateValues) => {
    const wods = Object.values(form.getValues('wod_choices') ?? {}).flat();
    if (error instanceof ApiError && error.code === 'validation_failed') {
      const fields = (error.params.fields ?? '')
        .split(',')
        .map((field) =>
          activityFormFieldOf(field.trim(), { wod_results: activity.wod_results, wods }),
        )
        .filter((field) => field !== undefined);
      // The first refused field takes the focus.
      fields.forEach((field, index) =>
        form.setError(
          field,
          { message: 'activityForm.fields.serverInvalid' },
          { shouldFocus: index === 0 },
        ),
      );
      if (fields.length > 0) {
        setSubmitError(t('errors.validation_failed'));
        return;
      }
    }
    const { key, values } =
      error instanceof ApiError
        ? weekLockedKey && error.code === 'week_locked'
          ? { key: weekLockedKey, values: {} }
          : errorMessage(error, (candidate) => i18n.exists(candidate), errorScope)
        : { key: 'errors.unknown', values: {} };
    // Without results sent, no WOD section to say it in: above the button.
    if (error instanceof ApiError && WOD_REFUSALS.has(error.code) && activity.wod_results) {
      setWodRefusal({ key, values });
      return;
    }
    setSubmitError(t(key, values));
    // Said where the eye is: the message may be off screen on a phone.
    focusError.current = true;
  };

  const submit = async (activity: ActivityCreateValues) => {
    if (sending.current) return;
    // Its WODs still loading, failed, locked meanwhile or all unchecked: a
    // session without any result would validate nothing.
    if (wodEntry && !activity.wod_results) {
      setWodRefusal({ key: 'wodValidation.noResult', values: {} });
      return;
    }
    sending.current = true;
    setSubmitError(undefined);
    setWodRefusal(undefined);
    try {
      // A copy: the form unregisters the WOD fields in place once unmounted.
      const entry = structuredClone(form.getValues());
      await save(activity, Object.keys(entry.wod_choices ?? {}), entry);
    } catch (error) {
      showError(error, activity);
      sending.current = false;
    }
  };

  const sportError = errors.sport_code?.message;
  const labelError = errors.sport_label?.message;
  const startError = errors.start_date?.message;
  const durationError = errors.hours?.message;
  const distanceError = errors.distance_km?.message;
  const elevationError = errors.elevation_m?.message;
  const hasDistance = mode === 'required' || mode === 'optional';
  const [today] = toZonedDateTime(now(), timeZone).split('T');
  const showsChallengeTime = challengeTimeZone !== undefined && entryStart !== undefined;
  const startDescribedBy = `${describedBy('start', startError)}${showsChallengeTime ? ' start-challenge-time' : ''}`;

  return (
    <>
      <form
        noValidate
        onSubmit={(event) => void form.handleSubmit(submit)(event)}
        // From lg: the fields and their actions in one card, the summary
        // beside them. Before: one column, the summary before the actions.
        className="mt-4 flex flex-col gap-8 md:mt-6 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-x-6 lg:gap-y-0"
      >
        <div className="flex flex-col gap-8 lg:col-start-1 lg:row-start-1 lg:rounded-t-card lg:border-x lg:border-t lg:border-border lg:bg-surface lg:px-8 lg:pt-8">
          {wodSource && wodEntry ? (
            <FormProvider {...form}>
              <WodResultSection
                source={wodSource}
                entry={wodEntry}
                timeZone={timeZone}
                now={now}
                refusal={wodRefusal}
              />
            </FormProvider>
          ) : (
            <fieldset
              className="min-w-0"
              aria-describedby={sportError ? 'sport_code-error' : undefined}
            >
              <legend className={legendClass}>{t('activityForm.fields.sport.label')}</legend>
              <div className="mt-3 grid grid-cols-3 gap-2 lg:grid-cols-5">
                {sorted.map(({ code }) => (
                  <label key={code} className={sportChipClass}>
                    <input
                      type="radio"
                      value={code}
                      aria-invalid={sportError ? true : undefined}
                      className="sr-only"
                      {...register('sport_code')}
                    />
                    {sportName(code)}
                  </label>
                ))}
              </div>
              <FieldError id="sport_code-error" message={sportError} />
            </fieldset>
          )}

          {sportCode === 'other' && (
            <div className="-mt-4">
              <label htmlFor="sport_label" className="block font-semibold">
                {t('activityForm.fields.sportLabel.label')}
              </label>
              <input
                id="sport_label"
                autoComplete="off"
                aria-invalid={labelError ? true : undefined}
                aria-describedby={describedBy('sport_label', labelError)}
                className={`${inputClass} h-13 w-full`}
                {...register('sport_label')}
              />
              <p id="sport_label-hint" className="mt-1 text-sm text-muted">
                {t('activityForm.fields.sportLabel.hint')}
              </p>
              <FieldError id="sport_label-error" message={labelError} />
            </div>
          )}

          {/* min-w-0: a fieldset takes its content's width by default, and
              native date fields with enlarged text would pass the screen. */}
          <fieldset className="min-w-0" aria-describedby={startDescribedBy}>
            <legend className={legendClass}>{t('activityForm.fields.startedAt.label')}</legend>
            {/* Side by side, one under the other when the text is enlarged. */}
            <div className="mt-3 flex flex-wrap gap-3">
              <div className="min-w-36 flex-1">
                <label htmlFor="start_date" className="block font-semibold">
                  {t('activityForm.fields.startedAt.date')}
                </label>
                <input
                  id="start_date"
                  type="date"
                  // Today there: the schema checks the whole start at sending.
                  max={today}
                  aria-invalid={startError ? true : undefined}
                  aria-describedby={startDescribedBy}
                  className={`${inputClass} h-13 w-full`}
                  {...startDateField}
                  onKeyDown={(event) =>
                    setDayTyped(
                      !event.altKey &&
                        !event.ctrlKey &&
                        !event.metaKey &&
                        DAY_TYPING_KEY.test(event.key),
                    )
                  }
                  onPointerDown={() => setDayTyped(false)}
                  onBlur={(event) => {
                    setDayTyped(false);
                    return startDateField.onBlur(event);
                  }}
                />
              </div>
              {/* Wider than the date: on a phone it goes under it, and it
                  shrinks to the screen when the text is enlarged. */}
              <div
                role="group"
                aria-labelledby="start_clock-label"
                className="min-w-0 grow basis-52"
              >
                <span id="start_clock-label" className="block font-semibold">
                  {t('activityForm.fields.startedAt.time')}
                </span>
                {/* An hour and minutes, on 24 hours: "8" is enough. A native
                    time field follows the browser's language (AM/PM in
                    English) and wants the minutes typed. Side by side, one
                    under the other when the text is enlarged. */}
                <div className="mt-2 flex flex-wrap gap-3">
                  {CLOCK_PARTS.map((part) => (
                    <div key={part} className="relative min-w-24 flex-1">
                      <label htmlFor={part} className="sr-only">
                        {t(CLOCK_LABELS[part])}
                      </label>
                      <input
                        id={part}
                        inputMode="numeric"
                        autoComplete="off"
                        maxLength={2}
                        aria-invalid={startError ? true : undefined}
                        aria-describedby={startDescribedBy}
                        className={`${inputClass} mt-0! h-13 w-full pr-14`}
                        {...register(part, {
                          // One error for the day and the time: each change checks it again.
                          deps: ['start_date', ...CLOCK_PARTS.filter((other) => other !== part)],
                          onChange: keepStart,
                        })}
                      />
                      <span aria-hidden="true" className={unitClass}>
                        {t(CLOCK_UNITS[part])}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <p id="start-hint" className="mt-2 text-sm text-muted">
              {t('activityForm.fields.startedAt.hint', { zone: timeZoneName(timeZone, locale) })}
              {wodEntry && entryStart && !startTyped && (
                <span className="block">{t('wodValidation.startHint')}</span>
              )}
            </p>
            {showsChallengeTime && (
              <p id="start-challenge-time" className="mt-1 text-sm text-muted">
                {t('activityForm.fields.startedAt.challengeTime', {
                  start: activityStart(entryStart, challengeTimeZone, locale),
                  zone: timeZoneName(challengeTimeZone, locale),
                })}
              </p>
            )}
            <FieldError id="start-error" message={startError} />
          </fieldset>

          <fieldset className="min-w-0" aria-describedby={describedBy('duration', durationError)}>
            <legend className={legendClass}>
              {t(`activityForm.fields.duration.${sportCode === CROSSFIT ? 'session' : 'label'}`)}
            </legend>
            {/* Side by side, one under the other when the text is enlarged. */}
            <div className="mt-3 flex flex-wrap gap-3">
              {DURATION_PARTS.map((part) => (
                <div key={part} className="relative min-w-24 flex-1">
                  <label htmlFor={part} className="sr-only">
                    {t(`activityForm.fields.duration.${part}`)}
                  </label>
                  <input
                    id={part}
                    inputMode="numeric"
                    autoComplete="off"
                    aria-invalid={durationError ? true : undefined}
                    aria-describedby={describedBy('duration', durationError)}
                    className={`${inputClass} mt-0! h-13 w-full pr-14`}
                    {...register(part, {
                      // One error for the three parts: each change checks it again.
                      deps: DURATION_PARTS.filter((other) => other !== part),
                      onChange: moveStart,
                    })}
                  />
                  <span aria-hidden="true" className={unitClass}>
                    {t(DURATION_UNITS[part])}
                  </span>
                </div>
              ))}
            </div>
            <p id="duration-hint" className="mt-2 text-sm text-muted">
              {t(
                `activityForm.fields.duration.${sportCode === CROSSFIT && !forAdmin ? 'sessionHint' : 'hint'}`,
              )}
            </p>
            <FieldError id="duration-error" message={durationError} />
          </fieldset>

          {wodSource && !wodEntry && sportCode === CROSSFIT && (
            // Its score fields are fields of this form.
            <FormProvider {...form}>
              <SessionWods
                source={wodSource}
                start={entryStart}
                timeZone={timeZone}
                now={now}
                refusal={wodRefusal}
                edited={edited}
                chosenWods={chosenWods}
                forAdmin={forAdmin}
                held={dayTyped}
              />
            </FormProvider>
          )}

          {hasDistance && (
            <div>
              <div className="flex flex-wrap items-baseline gap-x-2">
                <label htmlFor="distance_km" className={legendClass}>
                  {t('activityForm.fields.distance.label')}{' '}
                  <span className="sr-only">{t('activityForm.fields.distance.unitLong')}</span>
                </label>
                <span id="distance_km-tag" className="text-sm text-muted">
                  {t(
                    mode === 'required'
                      ? 'activityForm.fields.distance.tagRequired'
                      : 'activityForm.fields.distance.tagOptional',
                  )}
                </span>
              </div>
              <div className="relative mt-3 lg:max-w-sm">
                <input
                  id="distance_km"
                  inputMode="decimal"
                  autoComplete="off"
                  aria-invalid={distanceError ? true : undefined}
                  aria-describedby={[
                    'distance_km-tag',
                    ...(mode === 'optional' ? ['distance_km-hint'] : []),
                    ...(distanceError ? ['distance_km-error'] : []),
                  ].join(' ')}
                  className={`${inputClass} mt-0! h-13 w-full pr-14`}
                  {...register('distance_km')}
                />
                <span aria-hidden="true" className={unitClass}>
                  {t('activityForm.fields.distance.unit')}
                </span>
              </div>
              {mode === 'optional' && (
                <p id="distance_km-hint" className="mt-2 text-sm text-muted">
                  {t('activityForm.fields.distance.hintOptional')}
                </p>
              )}
              <FieldError id="distance_km-error" message={distanceError} />
            </div>
          )}

          {hasElevation && (
            <div>
              <div className="flex flex-wrap items-baseline gap-x-2">
                <label htmlFor="elevation_m" className={legendClass}>
                  {t('activityForm.fields.elevation.label')}{' '}
                  <span className="sr-only">{t('activityForm.fields.elevation.unitLong')}</span>
                </label>
                <span id="elevation_m-tag" className="text-sm text-muted">
                  {t('activityForm.fields.elevation.tagOptional')}
                </span>
              </div>
              <div className="relative mt-3 lg:max-w-sm">
                <input
                  id="elevation_m"
                  inputMode="numeric"
                  autoComplete="off"
                  aria-invalid={elevationError ? true : undefined}
                  aria-describedby={[
                    'elevation_m-tag',
                    ...(elevationError ? ['elevation_m-error'] : []),
                  ].join(' ')}
                  className={`${inputClass} mt-0! h-13 w-full pr-14`}
                  {...register('elevation_m')}
                />
                <span aria-hidden="true" className={unitClass}>
                  {t('activityForm.fields.elevation.unit')}
                </span>
              </div>
              <FieldError id="elevation_m-error" message={elevationError} />
            </div>
          )}
        </div>

        <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start">
          <ActivitySummary
            control={form.control}
            timeZone={timeZone}
            hasDistance={hasDistance}
            now={now}
            forAdmin={forAdmin}
          />
        </div>

        {/* Held above the phone's navigation bar; in the card from lg. */}
        <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] -mx-5 flex flex-col gap-3 border-t border-border bg-bg px-5 py-3 md:static md:mx-0 md:border-t-0 md:bg-transparent md:px-0 md:py-0 lg:col-start-1 lg:row-start-2 lg:rounded-b-card lg:border-x lg:border-b lg:border-border lg:bg-surface lg:px-8 lg:pt-10 lg:pb-8">
          {submitError && (
            <p
              ref={(element) => {
                if (element && focusError.current) {
                  focusError.current = false;
                  element.focus();
                }
              }}
              tabIndex={-1}
              role="alert"
              className="font-semibold text-risk-fg"
            >
              {submitError}
            </p>
          )}
          <div className="flex items-center gap-6">
            <button
              type="submit"
              disabled={busy}
              aria-busy={busy ? true : undefined}
              // Whole line on a phone; its own width from md.
              className="h-13 flex-1 rounded-full bg-accent hover-accent px-8 text-button font-bold text-on-accent disabled:opacity-60 md:flex-none"
            >
              {busy ? t(`${submitKey}.busy`) : t(`${submitKey}.label`)}
            </button>
            {/* A phone leaves by the arrow of the header. */}
            <Link
              to={cancelTo}
              className="hidden h-11 items-center font-semibold text-muted underline underline-offset-4 md:inline-flex hover-link"
            >
              {t('activityForm.cancel')}
            </Link>
          </div>
        </div>
      </form>
      <ConfirmDialog
        open={blocker.state === 'blocked'}
        title={t('activityForm.leave.title')}
        message={t('activityForm.leave.message')}
        confirmLabel={t('activityForm.leave.confirm')}
        cancelLabel={t('activityForm.leave.cancel')}
        onConfirm={() => blocker.proceed?.()}
        onCancel={() => blocker.reset?.()}
      />
    </>
  );
}
