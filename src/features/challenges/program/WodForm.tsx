import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useEffectEvent, useState, type ReactNode } from 'react';
import { useForm, useWatch, type UseFormRegisterReturn } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { ApiError, errorMessage } from '../../../api/errors';
import type { WOD } from '../../../api/hooks/useChallenges';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { EmptyState } from '../../../components/states/EmptyState';
import { challengeStartDay, otherTimeZoneName } from '../../../domain/format/challengeDates';
import { newWodInput, wodCreateSchema, wodInput } from '../../../domain/schemas/wod';
import type { WodInput, WodValues } from '../../../domain/schemas/wod';
import { deviceTimeZone } from '../../../domain/timeZones';
import { FieldError } from '../create/FieldError';
import { describedBy, inputClass } from '../create/fields';
import { useLeaveWarning } from '../create/useLeaveWarning';
import { WodAside } from './WodAside';
import { WodDelete } from './WodDelete';
import { WodExercisesField } from './WodExercisesField';
import { WodFormatField } from './WodFormatField';
import { WodFormatSettings } from './WodFormatSettings';
import { WodSeriesSettings } from './WodSeriesSettings';
import { useMaxUnits } from './useMaxUnits';

// The fields in the order of the screen: the first one refused takes the
// focus. Named as the server names them in validation_failed, but the
// format's settings (formField).
const WOD_FIELDS = [
  'format',
  'emom_variant',
  'tabata_variant',
  'interval_minutes',
  'duration_minutes',
  'cap_minutes',
  'max_unit',
  'parts',
  'day',
  'title',
  'description',
  'coach_note',
] as const;
// The refusals of the day itself, shown under it; null: in the words of the
// caller's `errorScope` (an admin's move parting scores from their sessions).
const DAY_REFUSALS = new Map<string, string | null>([
  ['week_locked', 'wodForm.day.locked'],
  ['wod_session_separated', null],
]);

// "Annuler", a phone leaving by the cross of the header.
const CANCEL =
  'hidden h-11 items-center font-semibold text-muted underline underline-offset-4 hover-link md:inline-flex';

/**
 * The entry of a WOD, with its exercises (README backend §2.5, Q-AB), each field
 * checked once left: a new one, or the change of `wod`, which keeps its day
 * even past, and its day and format once a result of it counts (Q-H).
 * The caller gives the days a WOD may take (`offeredDays`, asked again at each
 * check), the sending (`save`, whose refusals the form shows) and what follows
 * it (`onSaved`, once the leave warning is lifted, which leaves the form: it
 * stays busy). `program` is the way out, else `onCancel`; `day`, a new one's
 * first day. Leaving an entry started asks first.
 * An admin's change gives, instead of `wod` (whose locks it does not have),
 * the entry to open with (`initial`, without the creators' tips), its
 * button's words (`submit`), where its refusals' words are (`errorScope`) and
 * the words under the day when they differ (`dayHint`); `started` once that
 * entry was sent for a preview, so leaving it asks too. `refused`, the fields
 * of the entry a server refused before (a challenge being created), opens it
 * with an error under each.
 */
export function WodForm({
  timeZone,
  wod,
  copied,
  draft,
  day: firstDay,
  offeredDays,
  save,
  onSaved,
  program,
  onCancel,
  header,
  programState,
  deleteWod,
  initial,
  submit: submitLabels,
  errorScope,
  started = false,
  dayHint,
  refused = [],
}: {
  /** The challenge's, named under the day when it is not the device's. */
  timeZone: string;
  wod?: WOD;
  /** A new WOD's model: all of it but its day, left to choose (Q-W). */
  copied?: WOD;
  /** An entry not published yet to open with, the creator's tips kept. */
  draft?: WodInput;
  /** A new WOD's day at first, if offered. */
  day?: string;
  offeredDays: () => string[];
  save: (entry: WodValues) => Promise<unknown>;
  onSaved: (entry: WodValues) => void;
  program?: string;
  /** Without `program`, "Annuler" calls it, asking first once a field is changed. */
  onCancel?: () => void;
  /** Above the form, given the way out of `onCancel`. */
  header?: (cancel: () => void) => ReactNode;
  /** Given to the program left by "Annuler" (the week to open). */
  programState?: { week: number | undefined };
  deleteWod?: () => Promise<unknown>;
  initial?: WodInput;
  submit?: { label: string; busy: string };
  errorScope?: string;
  started?: boolean;
  dayHint?: string;
  /** As the request names them. */
  refused?: readonly string[];
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? 'fr';
  // The entry once sent: the form is left.
  const [saved, setSaved] = useState<WodValues>();
  const [refusal, setRefusal] = useState<string>();
  const [cancelling, setCancelling] = useState(false);
  // As opened, as the server says: once a result of the WOD counts, its day,
  // format and settings are frozen (README backend §2.5, Q-H).
  // One counting meanwhile is refused by the server (wod_scored), the fields
  // left free to undo the change.
  const [scored] = useState(() => wod?.has_counting_result ?? false);
  const daysToOffer = () => {
    const offered = offeredDays();
    return wod && !offered.includes(wod.day) ? [wod.day, ...offered].sort() : offered;
  };
  const days = daysToOffer();
  const {
    register,
    control,
    handleSubmit,
    setError,
    setValue,
    trigger,
    formState: { errors, dirtyFields, isSubmitting },
  } = useForm<WodInput, unknown, WodValues>({
    resolver: zodResolver(wodCreateSchema(daysToOffer)),
    mode: 'onTouched',
    defaultValues:
      initial ??
      draft ??
      (wod
        ? wodInput(wod)
        : copied
          ? { ...wodInput(copied), day: '' }
          : newWodInput(firstDay && days.includes(firstDay) ? firstDay : (days[0] ?? ''))),
  });
  const zone = otherTimeZoneName(timeZone, deviceTimeZone(), locale);
  // The chosen day stays listed once it is no longer offered (midnight passed),
  // at its place: the list shows the value checked.
  const chosenDay = useWatch({ control, name: 'day' });
  const format = useWatch({ control, name: 'format' });
  const maxUnit = useWatch({ control, name: 'max_unit' });
  const offeredMaxUnits = useMaxUnits(control);
  // Another exercise chosen: a unit it does not offer goes (Q-AD); the unit
  // opened with stays while its exercise does, never rewritten unasked.
  const exercise = useWatch({ control, name: 'parts' }).flatMap(({ exercises }) => exercises)[0];
  const exerciseKey = exercise?.code ?? exercise?.name;
  const [openedExercise] = useState(exerciseKey);
  const unfitUnit =
    exerciseKey !== openedExercise &&
    format === 'max' &&
    maxUnit &&
    !offeredMaxUnits.some((unit) => unit === maxUnit);
  useEffect(() => {
    if (unfitUnit) setValue('max_unit', null, { shouldDirty: true });
  }, [unfitUnit, setValue]);
  // A copy's day, none yet, is chosen from the list.
  const listedDays =
    days.includes(chosenDay) || chosenDay === '' ? days : [chosenDay, ...days].sort();

  // Under each field refused, as the request names them; the first one
  // focused, but at the opening, whose heading takes the focus (leaving a
  // field would check it again, its error gone).
  const showRefused = (fields: readonly string[], format: WodValues['format'], focus: boolean) => {
    const formFields = fields.map((field) => formField(field, format));
    WOD_FIELDS.filter((field) => formFields.includes(field)).forEach((field, index) =>
      setError(field, { message: 'wodForm.serverInvalid' }, { shouldFocus: focus && index === 0 }),
    );
  };
  const showRefusedAtOpening = useEffectEvent(() => showRefused(refused, format, false));
  useEffect(() => showRefusedAtOpening(), []);

  const submit = handleSubmit(async (entry) => {
    setRefusal(undefined);
    try {
      await save(entry);
      setSaved(entry);
    } catch (error) {
      if (error instanceof ApiError && DAY_REFUSALS.has(error.code)) {
        const message =
          DAY_REFUSALS.get(error.code) ??
          errorMessage(error, (candidate) => i18n.exists(candidate), errorScope).key;
        setError('day', { message }, { shouldFocus: true });
        return;
      }
      showRefused(
        error instanceof ApiError && error.code === 'validation_failed'
          ? (error.params.fields ?? '').split(',').map((field) => field.trim())
          : [],
        entry.format,
        true,
      );
      const { key, values } =
        error instanceof ApiError
          ? errorMessage(error, (candidate) => i18n.exists(candidate), errorScope)
          : { key: 'errors.unknown', values: {} };
      setRefusal(t(key, values));
    }
  });

  // Not once sent, until the form is left: no second sending.
  const busy = isSubmitting || saved !== undefined;
  const labels = submitLabels ?? {
    label: t(wod ? 'wodForm.save' : 'wodForm.submit'),
    busy: t(wod ? 'wodForm.saving' : 'wodForm.submitting'),
  };
  const noDay = days.length === 0 && !busy;
  // Nothing is left to lose once sent, or without the form. Not
  // `isDirty`: see ChallengeCreateWizard.
  const blocker = useLeaveWarning(
    !saved && !noDay && (started || Object.keys(dirtyFields).length > 0),
  );

  // After the render that lifted the leave warning, so it does not block.
  const leave = useEffectEvent(onSaved);
  useEffect(() => {
    if (saved) leave(saved);
  }, [saved]);

  const cancel = () => (Object.keys(dirtyFields).length > 0 ? setCancelling(true) : onCancel?.());

  // Its way out kept: the caller's page may be hidden meanwhile.
  if (noDay) {
    return (
      <>
        {header?.(cancel)}
        <EmptyState message={t('wodForm.noDay')} />
      </>
    );
  }

  const entry = (
    <form
      noValidate
      onSubmit={(event) => void submit(event)}
      className="flex min-w-0 flex-[999_1_560px] flex-col gap-6 md:max-w-page lg:max-w-none lg:rounded-card lg:border lg:border-border lg:bg-surface lg:p-8"
    >
      <WodFormatField
        format={format}
        register={register}
        error={errors.format?.message}
        locked={scored}
      />
      {/* A Max's exercise first: its units follow it. */}
      {format === 'max' && <WodExercisesField control={control} error={errors.parts?.message} />}
      {format === 'for_time' && <WodSeriesSettings control={control} />}
      <WodFormatSettings
        format={format}
        maxUnits={offeredMaxUnits}
        control={control}
        register={register}
        errors={errors}
        locked={scored}
      />
      {format !== 'max' && <WodExercisesField control={control} error={errors.parts?.message} />}
      <div>
        <label htmlFor="day" className="block font-semibold">
          {t('wodForm.day.label')}
        </label>
        <select
          id="day"
          // The attribute, not register's option: the day is still sent.
          disabled={scored}
          aria-invalid={errors.day ? true : undefined}
          aria-describedby={describedBy('day', errors.day?.message)}
          className={`${inputClass} h-13 w-full md:max-w-96`}
          {...register('day')}
        >
          {chosenDay === '' && (
            <option value="" disabled>
              {t('wodForm.day.choose')}
            </option>
          )}
          {listedDays.map((day) => (
            // A calendar day, read as it is written.
            <option key={day} value={day}>
              {challengeStartDay(day, 'UTC', locale)}
            </option>
          ))}
        </select>
        <p id="day-hint" className="mt-2 text-sm text-muted">
          {dayHint ?? t(scored ? 'wodForm.day.scored' : 'wodForm.day.hint')}
          {zone && <span className="block">{zone}</span>}
        </p>
        <FieldError id="day-error" message={errors.day?.message} />
      </div>
      <div>
        <label htmlFor="title" className="block font-semibold">
          {t('wodForm.title.label')}
        </label>
        <input
          id="title"
          autoComplete="off"
          aria-invalid={errors.title ? true : undefined}
          aria-describedby={describedBy('title', errors.title?.message)}
          className={`${inputClass} h-13 w-full md:max-w-96`}
          {...register('title')}
        />
        <p id="title-hint" className="mt-2 text-sm text-muted">
          {t('wodForm.title.hint')}
        </p>
        <FieldError id="title-error" message={errors.title?.message} />
      </div>
      <DescriptionField
        id="description"
        label={t('wodForm.description.label')}
        error={errors.description?.message}
        field={register('description', {
          // Written, it lifts at once the refusal of a WOD without both (Q-Z).
          onChange: () => errors.title && trigger('title'),
        })}
      />
      <DescriptionField
        id="coach-note"
        label={t('wodForm.coachNote.label')}
        optional={t('wodForm.title.optional')}
        error={errors.coach_note?.message}
        field={register('coach_note')}
      />
      <div className="flex flex-col gap-3 lg:border-t lg:border-border lg:pt-6">
        {refusal && (
          <p role="alert" className="font-semibold text-risk-fg">
            {refusal}
          </p>
        )}
        <div className="flex items-center gap-6">
          <button
            type="submit"
            disabled={busy}
            aria-busy={busy}
            className="h-13 flex-1 rounded-full bg-accent px-8 text-button font-bold text-on-accent hover-accent disabled:opacity-60 md:flex-none"
          >
            {busy ? labels.busy : labels.label}
          </button>
          {/* A phone leaves by the cross of the header. */}
          {program === undefined ? (
            <button type="button" onClick={cancel} className={CANCEL}>
              {t('wodForm.cancel')}
            </button>
          ) : (
            <Link to={program} state={programState} className={CANCEL}>
              {t('wodForm.cancel')}
            </Link>
          )}
        </div>
        {/* From lg, in the "Bon à savoir" beside the form (WodAside). */}
        {!initial && (
          <p className="text-center text-sm text-muted md:text-left lg:hidden">
            {t('wodForm.tips.visible')} {t('wodForm.tips.locked')}
          </p>
        )}
      </div>
      {wod && deleteWod && <WodDelete wod={wod} remove={deleteWod} />}
      <ConfirmDialog
        open={cancelling || blocker.state === 'blocked'}
        title={t('wodForm.leave.title')}
        message={t('wodForm.leave.message')}
        confirmLabel={t('wodForm.leave.confirm')}
        cancelLabel={t('wodForm.leave.cancel')}
        onConfirm={() => (cancelling ? onCancel?.() : blocker.proceed?.())}
        onCancel={() => (cancelling ? setCancelling(false) : blocker.reset?.())}
      />
    </form>
  );
  return (
    <>
      {header?.(cancel)}
      <div className="flex flex-wrap items-start gap-6">
        {entry}
        <WodAside control={control} admin={initial !== undefined} />
      </div>
    </>
  );
}

/**
 * The field of the form a field of the request refused by the server is: a
 * time, its minutes; the variant, that of the format sent.
 */
function formField(field: string, format: WodValues['format']): string {
  if (field === 'duration_seconds') return 'duration_minutes';
  if (field === 'start_interval_seconds') return 'interval_minutes';
  // An exercise refused (parts.<i>.exercises.<j>.<field>): under the exercises.
  if (field === 'parts' || field.startsWith('parts.')) return 'parts';
  if (field === 'variant' && (format === 'emom' || format === 'tabata')) {
    return `${format}_variant`;
  }
  return field === 'time_cap_seconds' ? 'cap_minutes' : field;
}

/**
 * A text on several lines: the WOD's description or its coach
 * note, optional, with `optional` after its label.
 */
function DescriptionField({
  id,
  label,
  optional,
  error,
  field,
}: {
  id: string;
  label: string;
  optional?: string;
  error: string | undefined;
  field: UseFormRegisterReturn;
}) {
  return (
    <div>
      <label htmlFor={id} className="block font-semibold">
        {label}
        {optional && (
          <>
            {' '}
            <span className="font-normal text-muted">{optional}</span>
          </>
        )}
      </label>
      <textarea
        id={id}
        rows={3}
        aria-invalid={error ? true : undefined}
        aria-describedby={error && `${id}-error`}
        className={`${inputClass} w-full py-3`}
        {...field}
      />
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}
