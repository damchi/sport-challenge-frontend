import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState, type Ref } from 'react';
import { useFieldArray, useForm, useWatch, type UseFormRegisterReturn } from 'react-hook-form';
import type {
  Control,
  FieldErrors,
  FieldNamesMarkedBoolean,
  UseFormRegister,
} from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { ApiError, errorMessage } from '../../../api/errors';
import type { WOD } from '../../../api/hooks/useChallenges';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { EmptyState } from '../../../components/states/EmptyState';
import { challengeStartDay, otherTimeZoneName } from '../../../domain/format/challengeDates';
import { partLetter } from '../../../domain/format/wodScore';
import {
  MAX_PARTS,
  NEW_PART,
  newWodInput,
  SCORE_TYPES,
  wodCreateSchema,
  wodInput,
} from '../../../domain/schemas/wod';
import type { WodInput, WodValues } from '../../../domain/schemas/wod';
import { deviceTimeZone } from '../../../domain/timeZones';
import { FieldError } from '../create/FieldError';
import { describedBy, inputClass } from '../create/fields';
import { useLeaveWarning } from '../create/useLeaveWarning';
import { WodAside } from './WodAside';
import { WodDelete } from './WodDelete';
import { WodPartSettings } from './WodPartSettings';

// The fields, named as the server names them in validation_failed (but the
// time cap, typed in two), in the order of the screen: the first one refused
// takes the focus.
const WOD_FIELDS = ['day', 'title', 'description'] as const;
const PART_FIELDS = ['description', 'score_type', 'cap_minutes', 'load_unit'] as const;
// The refusals of the day itself, shown under it; null: in the words of the
// caller's `errorScope` (an admin's move parting scores from their sessions).
const DAY_REFUSALS = new Map<string, string | null>([
  ['wod_day_taken', 'wodForm.day.taken'],
  ['week_locked', 'wodForm.day.locked'],
  ['wod_session_separated', null],
]);

// A score type to pick: accent once chosen, the ring adding the second pixel.
// Locked, the others greyed, without hover.
const CHIP_FRAME =
  'relative flex min-h-11 items-center rounded-full border border-border px-4 text-sm font-bold has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:checked]:text-accent has-[:checked]:ring-1 has-[:checked]:ring-accent has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent';
const CHIP = `${CHIP_FRAME} cursor-pointer bg-surface hover-choice`;
const CHIP_LOCKED = `${CHIP_FRAME} cursor-not-allowed bg-segment text-muted`;

/**
 * The entry of a WOD of 1 to 10 parts, each field checked once left: a new one,
 * or the change of `wod`, which keeps its day even past, and its day and its
 * parts once one is scored (README backend §2.5, Q9). `wods` are those of the
 * challenge: their days are taken. The caller gives the days a WOD may take
 * besides those (`freeDays`, asked again at each check), the sending (`save`,
 * whose refusals the form shows) and what follows it (`onSaved`, once the
 * leave warning is lifted, which leaves the form: it stays busy). `program` is
 * the way out. Leaving an entry started asks first. An admin's change gives,
 * instead of `wod` (whose locks it does not have, and with `wods` the others),
 * the entry to open with (`initial`, without the creators' tips), its
 * button's words (`submit`), where its refusals' words are (`errorScope`) and
 * the words under the day when they differ (`dayHint`); `started` once that
 * entry was sent for a preview, so leaving it asks too.
 */
export function WodForm({
  timeZone,
  wods,
  wod,
  freeDays,
  save,
  onSaved,
  program,
  programState,
  deleteWod,
  initial,
  submit: submitLabels,
  errorScope,
  started = false,
  dayHint,
}: {
  /** The challenge's, named under the day when it is not the device's. */
  timeZone: string;
  wods: WOD[];
  wod?: WOD;
  freeDays: (taken: readonly WOD[]) => string[];
  save: (entry: WodValues) => Promise<unknown>;
  onSaved: (entry: WodValues) => void;
  program: string;
  /** Given to the program left by "Annuler" (the week to open). */
  programState?: { week: number | undefined };
  deleteWod?: () => Promise<unknown>;
  initial?: WodInput;
  submit?: { label: string; busy: string };
  errorScope?: string;
  started?: boolean;
  dayHint?: string;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? 'fr';
  // The entry once sent: the form is left.
  const [saved, setSaved] = useState<WodValues>();
  const [refusal, setRefusal] = useState<string>();
  // The last part added, removed or moved, said to a screen reader: counted, so the
  // same words said twice (part B removed twice) are a new node, read again.
  const [announced, setAnnounced] = useState<{ message: string; count: number }>();
  const announce = (message: string) =>
    setAnnounced((last) => ({ message, count: (last?.count ?? 0) + 1 }));
  // Once a part is removed, the card at its place (or the one before) takes the
  // focus; once moved, the button used, on its card (moving a node loses the
  // focus). A new object each time, so the same index focuses again.
  const [focusedPart, setFocusedPart] = useState<{ index: number; button?: Move }>();
  const partCards = useRef<(HTMLElement | null)[]>([]);
  useEffect(() => {
    if (!focusedPart) return;
    const { index, button } = focusedPart;
    (button
      ? document.getElementById(`part-${index}-${button}`)
      : partCards.current[index]
    )?.focus();
  }, [focusedPart]);
  // As opened: a score sent meanwhile is refused by the server (wod_scored,
  // wod_part_scored), the fields left free to undo the change. A scored part
  // changes its description only, found by its id so its lock follows it when
  // moved; once one is, none is added or removed (README backend §2.5).
  const [lockedIds] = useState(
    () =>
      new Set<string | undefined>(
        wod?.parts.filter(({ editable }) => !editable).map(({ id }) => id),
      ),
  );
  const scored = lockedIds.size > 0;
  const otherWods = wod ? wods.filter(({ id }) => id !== wod.id) : wods;
  const daysToOffer = () => {
    const free = freeDays(otherWods);
    return wod && !free.includes(wod.day) ? [wod.day, ...free].sort() : free;
  };
  const days = daysToOffer();
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors, dirtyFields, touchedFields, isSubmitted, isSubmitting },
  } = useForm<WodInput, unknown, WodValues>({
    resolver: zodResolver(wodCreateSchema(daysToOffer)),
    mode: 'onTouched',
    defaultValues: initial ?? (wod ? wodInput(wod) : newWodInput(days[0] ?? '')),
  });
  // `append` focuses the first field of the new part, its description.
  const { fields: partFields, append, remove, move } = useFieldArray({ control, name: 'parts' });
  const zone = otherTimeZoneName(timeZone, deviceTimeZone(), locale);
  // Read here, not in each part: a change renders the form, the free days checked again.
  const parts = useWatch({ control, name: 'parts' });
  // The chosen day stays listed once it is no longer free (midnight passed, or
  // taken by another creator), at its place: the list shows the value checked.
  const chosenDay = useWatch({ control, name: 'day' });
  const listedDays = days.includes(chosenDay) ? days : [chosenDay, ...days].sort();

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
      const refused =
        error instanceof ApiError && error.code === 'validation_failed'
          ? (error.params.fields ?? '')
              .split(',')
              .map((field) => field.trim().replace(/time_cap_seconds$/, 'cap_minutes'))
          : [];
      const fields = [
        ...WOD_FIELDS,
        ...partFields.flatMap((_part, partIndex) =>
          PART_FIELDS.map((field) => `parts.${partIndex}.${field}` as const),
        ),
      ];
      fields
        .filter((field) => refused.includes(field))
        .forEach((field, index) =>
          setError(field, { message: 'wodForm.serverInvalid' }, { shouldFocus: index === 0 }),
        );
      const { key, values } =
        error instanceof ApiError
          ? errorMessage(error, (candidate) => i18n.exists(candidate), errorScope)
          : { key: 'errors.unknown', values: {} };
      setRefusal(t(key, values));
    }
  });

  // Not once sent, until the form is left: the WOD may take the last free day.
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

  if (noDay) return <EmptyState message={t('wodForm.noDay')} />;

  const entry = (
    <form
      noValidate
      onSubmit={(event) => void submit(event)}
      className="flex min-w-0 flex-[999_1_560px] flex-col gap-6 md:max-w-page lg:max-w-none lg:rounded-card lg:border lg:border-border lg:bg-surface lg:p-8"
    >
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
          {t('wodForm.title.label')}{' '}
          <span className="font-normal text-muted">{t('wodForm.title.optional')}</span>
        </label>
        <input
          id="title"
          autoComplete="off"
          aria-invalid={errors.title ? true : undefined}
          aria-describedby={errors.title && 'title-error'}
          className={`${inputClass} h-13 w-full md:max-w-96`}
          {...register('title')}
        />
        <FieldError id="title-error" message={errors.title?.message} />
      </div>
      <DescriptionField
        id="description"
        label={t('wodForm.description.label')}
        error={errors.description?.message}
        field={register('description')}
      />
      <div className="flex flex-col gap-4">
        <div>
          <h2 className="font-display text-xl font-bold">{t('wodForm.parts.title')}</h2>
          <p className="mt-1 text-sm text-muted">{t('wodForm.parts.hint')}</p>
        </div>
        {partFields.map((part, index) => (
          <PartFields
            key={part.id}
            index={index}
            cardRef={(card) => {
              partCards.current[index] = card;
            }}
            // A WOD keeps one part at least.
            onRemove={
              partFields.length > 1 && !scored
                ? () => {
                    remove(index);
                    setFocusedPart({ index: Math.min(index, partFields.length - 2) });
                    announce(t('wodForm.parts.removed', { letter: partLetter(index + 1) }));
                  }
                : undefined
            }
            last={index === partFields.length - 1}
            onMove={
              partFields.length > 1
                ? (button) => {
                    const target = button === 'up' ? index - 1 : index + 1;
                    move(index, target);
                    setFocusedPart({ index: target, button });
                    const letters = { from: partLetter(index + 1), to: partLetter(target + 1) };
                    announce(t('wodForm.parts.moved', letters));
                  }
                : undefined
            }
            control={control}
            register={register}
            scoreType={parts[index]?.score_type}
            locked={lockedIds.has(parts[index]?.id)}
            errors={
              isSubmitted
                ? errors.parts?.[index]
                : leftErrors(errors.parts?.[index], touchedFields.parts?.[index])
            }
          />
        ))}
        {scored ? (
          <p className="text-sm text-muted">{t('wodForm.parts.scored')}</p>
        ) : partFields.length < MAX_PARTS ? (
          <button
            type="button"
            onClick={() => {
              append(NEW_PART);
              announce(t('wodForm.parts.added', { letter: partLetter(partFields.length + 1) }));
            }}
            className="flex min-h-13 items-center justify-center gap-2 rounded-card border border-dashed border-border-dashed font-bold hover-border"
          >
            <Plus aria-hidden="true" className="size-5" />
            {t('wodForm.parts.add')}
          </button>
        ) : (
          <p className="text-sm text-muted">{t('wodForm.parts.count')}</p>
        )}
        <p aria-live="polite" className="sr-only">
          {announced && <span key={announced.count}>{announced.message}</span>}
        </p>
      </div>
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
          <Link
            to={program}
            state={programState}
            className="hidden h-11 items-center font-semibold text-muted underline underline-offset-4 hover-link md:inline-flex"
          >
            {t('wodForm.cancel')}
          </Link>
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
        open={blocker.state === 'blocked'}
        title={t('wodForm.leave.title')}
        message={t('wodForm.leave.message')}
        confirmLabel={t('wodForm.leave.confirm')}
        cancelLabel={t('wodForm.leave.cancel')}
        onConfirm={() => blocker.proceed?.()}
        onCancel={() => blocker.reset?.()}
      />
    </form>
  );
  return (
    <div className="flex flex-wrap items-start gap-6">
      {entry}
      <WodAside control={control} admin={initial !== undefined} />
    </div>
  );
}

type Move = 'up' | 'down';
// At its bound, a move button stays, aria-disabled: the focus stays on it.
const CARD_BUTTON =
  'inline-flex size-11 flex-none items-center justify-center rounded-full hover-fill aria-disabled:text-muted aria-disabled:opacity-60';

/**
 * The part at `index`: its letter, description and score type, its moves and
 * removal. Once `locked` (scored), its description only changes.
 */
function PartFields({
  index,
  cardRef,
  onRemove,
  last,
  onMove,
  control,
  register,
  scoreType,
  locked,
  errors,
}: {
  index: number;
  cardRef: Ref<HTMLElement>;
  onRemove: (() => void) | undefined;
  last: boolean;
  onMove: ((button: Move) => void) | undefined;
  control: Control<WodInput, unknown, WodValues>;
  register: UseFormRegister<WodInput>;
  scoreType: WodInput['parts'][number]['score_type'] | undefined;
  locked: boolean;
  errors: FieldErrors<WodInput['parts'][number]> | undefined;
}) {
  const { t } = useTranslation();
  const id = `part-${index}`;
  const letter = partLetter(index + 1);
  return (
    <section
      ref={cardRef}
      tabIndex={-1}
      aria-labelledby={`${id}-title`}
      className="flex flex-col gap-4 rounded-card border border-border bg-surface p-4 lg:p-6"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 id={`${id}-title`} className="font-display text-lg font-bold">
          {t('wodForm.part.title', { letter })}
        </h3>
        <div className="-mr-3 -my-2 flex">
          {onMove &&
            (['up', 'down'] as const).map((button) => {
              const bound = button === 'up' ? index === 0 : last;
              const Icon = button === 'up' ? ArrowUp : ArrowDown;
              return (
                <button
                  key={button}
                  id={`${id}-${button}`}
                  type="button"
                  aria-disabled={bound}
                  onClick={() => {
                    if (!bound) onMove(button);
                  }}
                  aria-label={t(`wodForm.part.${button}`, { letter })}
                  className={CARD_BUTTON}
                >
                  <Icon aria-hidden="true" size={20} />
                </button>
              );
            })}
          {onRemove && (
            <button
              type="button"
              onClick={onRemove}
              aria-label={t('wodForm.part.remove', { letter })}
              className={CARD_BUTTON}
            >
              <Trash2 aria-hidden="true" size={20} />
            </button>
          )}
        </div>
      </div>
      <DescriptionField
        id={`${id}-description`}
        label={t('wodForm.part.description')}
        error={errors?.description?.message}
        field={register(`parts.${index}.description`)}
      />
      {locked && (
        <p id={`${id}-scored`} className="-mt-2 text-sm text-muted">
          {t('wodForm.part.scored')}
        </p>
      )}
      {/* The hint: who wins, once a type is chosen (WodPartSettings). */}
      <fieldset
        aria-describedby={
          [
            locked && `${id}-scored`,
            scoreType && `${id}-hint`,
            errors?.score_type && `${id}-score-type-error`,
          ]
            .filter(Boolean)
            .join(' ') || undefined
        }
      >
        <legend className="font-semibold">{t('wodForm.scoreType.label')}</legend>
        {/* Remounted at a new index: renamed in place, a moved radio would join
            the group of the part it takes the place of, and uncheck its choice. */}
        <div key={index} className="mt-2 flex flex-wrap gap-2">
          {SCORE_TYPES.map((type) => (
            <label key={type} className={locked ? CHIP_LOCKED : CHIP}>
              <input
                type="radio"
                value={type}
                // The attribute, not register's option: the type is still sent.
                disabled={locked}
                className="sr-only"
                {...register(`parts.${index}.score_type`)}
              />
              {t(`challengeProgram.score.${type}`)}
            </label>
          ))}
        </div>
        <FieldError id={`${id}-score-type-error`} message={errors?.score_type?.message} />
      </fieldset>
      <WodPartSettings
        index={index}
        control={control}
        register={register}
        locked={locked}
        capError={errors?.cap_minutes?.message}
        unitError={errors?.load_unit?.message}
      />
    </section>
  );
}

type Part = WodInput['parts'][number];

/**
 * Adding a part checks them all (useFieldArray): before sending, a part shows
 * the errors of the fields left only, the cap's once its minutes or seconds are.
 */
function leftErrors(
  errors: FieldErrors<Part> | undefined,
  left: FieldNamesMarkedBoolean<Part> = {},
) {
  return {
    description: left.description ? errors?.description : undefined,
    score_type: left.score_type ? errors?.score_type : undefined,
    cap_minutes: left.cap_minutes || left.cap_seconds ? errors?.cap_minutes : undefined,
    load_unit: left.load_unit ? errors?.load_unit : undefined,
  };
}

/** A description, of the WOD or of its part, on several lines. */
function DescriptionField({
  id,
  label,
  error,
  field,
}: {
  id: string;
  label: string;
  error: string | undefined;
  field: UseFormRegisterReturn;
}) {
  return (
    <div>
      <label htmlFor={id} className="block font-semibold">
        {label}
      </label>
      <textarea
        id={id}
        rows={3}
        aria-required="true"
        aria-invalid={error ? true : undefined}
        aria-describedby={error && `${id}-error`}
        className={`${inputClass} w-full py-3`}
        {...field}
      />
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}
