import { Fragment, useId, useRef, useState, type ReactNode } from 'react';
import { useController, useFormState, useWatch, type Control } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useExercises, useMyExercises } from '../../../api/hooks/useExercises';
import {
  changingReps,
  NO_MEASURES,
  ONE_SET,
  typedSets,
  type WodExerciseEntry,
  type WodInput,
  type WodPartEntry,
  type WodValues,
} from '../../../domain/schemas/wod';
import { FieldError } from '../create/FieldError';
import { inputClass } from '../create/fields';
import { ExercisePicker, type PickedExercise } from './ExercisePicker';
import { exerciseName } from './exerciseText';
import { setsFieldId } from './setsFieldId';

/**
 * A picked exercise as the form holds it: its code or its name, in its
 * default unit, nothing typed, asking for what its list says it takes.
 */
function wodExercise(picked: PickedExercise): WodExerciseEntry {
  const asks = { load: picked.takes_load, height: picked.takes_height };
  return 'code' in picked
    ? { code: picked.code, unit: picked.units[0] ?? 'reps', ...NO_MEASURES, asks }
    : { name: picked.name, unit: picked.unit, ...NO_MEASURES, asks };
}

// The values of an exercise, in the order of its card.
const MEASURES = ['quantity', 'load', 'height'] as const;
type Measure = (typeof MEASURES)[number];
const LOAD_UNITS = ['lbs', 'kg'] as const;
const HEIGHT_UNITS = ['in', 'cm'] as const;
type ShownUnit =
  WodExerciseEntry['unit'] | (typeof LOAD_UNITS)[number] | (typeof HEIGHT_UNITS)[number];

/**
 * The exercises of a WOD (Q-AB, Q-AC; design.md, the WOD form): a numbered
 * card each, with its quantity for the men and the women (Q-AD) in a unit it
 * allows, and its load and height when it takes them (or already has them,
 * an exercise the lists do not know), removed by « Retirer »; and « + Ajouter
 * un exercice », which opens the sheet to pick them (ExercisePicker), added
 * at the end in the order checked, the same one as often as wanted. The rest
 * of each part (its sets) stays as it was.
 */
export function WodExercisesField({
  control,
  error,
}: {
  control: Control<WodInput, unknown, WodValues>;
  error?: string;
}) {
  const { t } = useTranslation();
  const { field } = useController({ control, name: 'parts' });
  const { errors } = useFormState({ control, name: 'parts' });
  const format = useWatch({ control, name: 'format' });
  // A Max's result is its load or its height: its exercise takes neither (Q-AD).
  const measured = format !== 'max';
  const unitText = (unit: ShownUnit) => t(`wodForm.units.${unit}`);
  const catalogue = useExercises();
  const mine = useMyExercises();
  const parts = field.value;
  // The value fields, by path, to focus the first refused.
  const inputs = useRef(new Map<string, HTMLInputElement>());
  const [picking, setPicking] = useState(false);
  const addButton = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const errorId = `${titleId}-error`;
  const hintId = `${titleId}-hint`;
  const lines = parts.flatMap((part, partIndex) =>
    part.exercises.map((exercise, index) => ({ exercise, partIndex, index })),
  );

  const close = () => {
    setPicking(false);
    addButton.current?.focus();
  };
  const add = (picked: PickedExercise[]) => {
    const added = picked.map(wodExercise);
    const last = parts.length - 1;
    field.onChange(
      last < 0
        ? [{ ...ONE_SET, exercises: added }]
        : parts.map((part, partIndex) =>
            partIndex === last ? { ...part, exercises: [...part.exercises, ...added] } : part,
          ),
    );
    close();
  };
  const change = (partIndex: number, index: number, changed: Partial<WodExerciseEntry>) =>
    field.onChange(
      parts.map((part, position): WodPartEntry =>
        position === partIndex
          ? {
              ...part,
              exercises: part.exercises.map((exercise, kept) =>
                kept === index ? { ...exercise, ...changed } : exercise,
              ),
            }
          : part,
      ),
    );
  // A refusal focuses the first value refused, the sets' above the
  // exercises (WodSeriesSettings), else the add button.
  const focusRefused = () => {
    const refusedSets = parts
      .flatMap((part, partIndex) => [
        `parts.${partIndex}.sets` as const,
        // Each set shown, typed or not (WodSeriesSettings).
        ...Array.from(
          { length: typedSets(part.sets) ?? 0 },
          (_, index) => `parts.${partIndex}.reps.${index}` as const,
        ),
      ])
      .find((path) => control.getFieldState(path).invalid);
    if (refusedSets) {
      document.getElementById(setsFieldId(refusedSets))?.focus();
      return;
    }
    const first = lines
      .flatMap(({ partIndex, index }) =>
        MEASURES.flatMap((measure) =>
          (['men', 'women'] as const).map(
            (who) => `parts.${partIndex}.exercises.${index}.${measure}.${who}` as const,
          ),
        ),
      )
      .find((path) => control.getFieldState(path).invalid);
    (first ? inputs.current.get(first) : addButton.current)?.focus();
  };
  const remove = (partIndex: number, index: number) => {
    field.onChange(
      parts
        .map((part, position) =>
          position === partIndex
            ? { ...part, exercises: part.exercises.filter((_, kept) => kept !== index) }
            : part,
        )
        // A part left without exercises goes, but the only one, which keeps
        // its sets (not sent without exercises).
        .filter((part, _, keptParts) => part.exercises.length > 0 || keptParts.length === 1),
    );
    addButton.current?.focus();
  };

  return (
    <div
      role="group"
      aria-labelledby={titleId}
      aria-describedby={error ? `${hintId} ${errorId}` : hintId}
    >
      <p id={titleId} className="font-semibold">
        {t('wodForm.exercises.label')}
      </p>
      <p id={hintId} className="mt-1 text-sm text-muted">
        {t('wodForm.exercises.hint')}
      </p>
      {lines.length > 0 && (
        <ol className="mt-3 flex flex-col gap-3">
          {lines.map(({ exercise, partIndex, index }, number) => {
            const name = exerciseName(t, exercise);
            const refused = errors.parts?.[partIndex]?.exercises?.[index];
            const listed = exercise.code
              ? catalogue.data?.find(({ code }) => code === exercise.code)
              : mine.data?.find((created) => created.name === exercise.name);
            const units = listed && 'units' in listed ? listed.units : [];
            const rowId = (measure: Measure) => `${titleId}-${partIndex}-${index}-${measure}`;
            // One value for the men or the women ("idem" left empty).
            const valueField = (measure: Measure, label: string, who: 'men' | 'women') => {
              const path = `parts.${partIndex}.exercises.${index}.${measure}.${who}` as const;
              const message = refused?.[measure]?.[who]?.message;
              return (
                <input
                  ref={(element) => {
                    if (element) inputs.current.set(path, element);
                    else inputs.current.delete(path);
                  }}
                  inputMode={measure === 'quantity' ? 'numeric' : 'decimal'}
                  autoComplete="off"
                  value={exercise[measure][who]}
                  placeholder={who === 'women' ? t('wodForm.quantity.same') : undefined}
                  onChange={(event) =>
                    change(partIndex, index, {
                      [measure]: { ...exercise[measure], [who]: event.target.value },
                    })
                  }
                  onBlur={field.onBlur}
                  aria-label={t('wodForm.quantity.fieldLabel', {
                    what: label,
                    who: t(`wodForm.quantity.${who}`),
                    name,
                  })}
                  aria-invalid={message ? true : undefined}
                  aria-describedby={message ? `${rowId(measure)}-error` : undefined}
                  className={`${inputClass} mt-0! h-11 w-full min-w-0 px-1.5! placeholder:text-muted placeholder:italic`}
                />
              );
            };
            // A line of the card: its label, the men's and women's values,
            // its unit, and its refusal under it.
            const row = (measure: Measure, label: string, unit: ReactNode) => (
              <Fragment key={measure}>
                <span className="text-sm font-semibold">{label}</span>
                {valueField(measure, label, 'men')}
                {valueField(measure, label, 'women')}
                {unit}
                <div className="col-span-4 empty:hidden">
                  <FieldError
                    id={`${rowId(measure)}-error`}
                    message={refused?.[measure]?.men?.message ?? refused?.[measure]?.women?.message}
                  />
                </div>
              </Fragment>
            );
            // The unit of a line, a list when there is a choice.
            const unitChoice = <Unit extends ShownUnit>(
              measure: Measure,
              choices: readonly Unit[],
              chosen: Unit,
              choose: (unit: Unit) => void,
            ) =>
              choices.length > 1 ? (
                <select
                  value={chosen}
                  onChange={(event) => {
                    const unit = choices.find((value) => value === event.target.value);
                    if (unit) choose(unit);
                  }}
                  // Checked again then: a value typed may leave the new unit's bounds.
                  onBlur={field.onBlur}
                  aria-label={t(`wodForm.${measure}.unitLabel`, { name })}
                  className={`${inputClass} mt-0! h-11 w-15 px-2!`}
                >
                  {choices.map((unit) => (
                    <option key={unit} value={unit}>
                      {unitText(unit)}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-sm text-muted">{unitText(chosen)}</span>
              );
            const rows = [
              // None when the reps change at each set (the part's reps_scheme).
              !(parts[partIndex] && changingReps(format, parts[partIndex])) &&
                row(
                  'quantity',
                  t(`wodForm.quantity.label.${exercise.unit}`),
                  unitChoice('quantity', units, exercise.unit, (unit) =>
                    change(partIndex, index, { unit }),
                  ),
                ),
              measured &&
                (exercise.asks.load || (listed?.takes_load ?? false)) &&
                row(
                  'load',
                  t('wodForm.load.label'),
                  unitChoice('load', LOAD_UNITS, exercise.load.unit, (unit) =>
                    change(partIndex, index, { load: { ...exercise.load, unit } }),
                  ),
                ),
              measured &&
                (exercise.asks.height || (listed?.takes_height ?? false)) &&
                row(
                  'height',
                  t('wodForm.height.label'),
                  unitChoice('height', HEIGHT_UNITS, exercise.height.unit, (unit) =>
                    change(partIndex, index, { height: { ...exercise.height, unit } }),
                  ),
                ),
            ].filter(Boolean);
            return (
              <li
                key={`${partIndex}-${index}`}
                className="rounded-card border border-border bg-surface p-3 md:p-4"
              >
                <div className="flex min-h-11 items-center gap-2">
                  <span aria-hidden="true" className="font-bold text-muted">
                    {number + 1}.
                  </span>
                  <span className="min-w-0 flex-1 font-bold [overflow-wrap:anywhere]">{name}</span>
                  <button
                    type="button"
                    onClick={() => remove(partIndex, index)}
                    aria-label={t('wodForm.exercises.removeLabel', { number: number + 1, name })}
                    className="h-11 px-2 font-semibold text-muted underline underline-offset-4 hover-link"
                  >
                    {t('wodForm.exercises.remove')}
                  </button>
                </div>
                {/* Label, men, women, unit: they hold in 360 px. */}
                {rows.length > 0 && (
                  <div className="mt-2 grid grid-cols-[4.25rem_minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-x-1.5 gap-y-1">
                    <span />
                    {(['men', 'women'] as const).map((who) => (
                      <span
                        key={who}
                        aria-hidden="true"
                        className="text-xs font-bold tracking-[0.6px] text-muted uppercase"
                      >
                        {t(`wodForm.quantity.${who}`)}
                      </span>
                    ))}
                    <span />
                    {rows}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      <button
        // The field's focus, a refusal's: on the first value refused, else here.
        ref={(element) => {
          addButton.current = element;
          field.ref(element && { focus: focusRefused });
        }}
        type="button"
        onClick={() => setPicking(true)}
        aria-describedby={error ? errorId : undefined}
        className="mt-3 h-11 rounded-full border border-border bg-surface px-5 font-bold hover-fill"
      >
        {t('wodForm.exercises.add')}
      </button>
      <FieldError id={errorId} message={error} />
      <ExercisePicker open={picking} onClose={close} onAdd={add} />
    </div>
  );
}
