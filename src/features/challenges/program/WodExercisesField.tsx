import { useId, useRef, useState } from 'react';
import { useController, useFormState, type Control } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useExercises } from '../../../api/hooks/useExercises';
import type {
  WodExerciseEntry,
  WodInput,
  WodPartEntry,
  WodValues,
} from '../../../domain/schemas/wod';
import { FieldError } from '../create/FieldError';
import { inputClass } from '../create/fields';
import { ExercisePicker, type PickedExercise } from './ExercisePicker';
import { exerciseName } from './exerciseText';

/**
 * A picked exercise as the form holds it: its code or its name, in its
 * default unit, no quantity typed.
 */
function wodExercise(picked: PickedExercise): WodExerciseEntry {
  const quantity = { men: '', women: '' };
  return 'code' in picked
    ? { code: picked.code, unit: picked.units[0] ?? 'reps', quantity }
    : { name: picked.name, unit: picked.unit, quantity };
}

/**
 * The exercises of a WOD (Q-AB, Q-AC; design.md, the WOD form): a numbered
 * card each, with its quantity for the men and the women (Q-AD) in a unit it
 * allows, removed by « Retirer », and « + Ajouter un exercice », which opens
 * the sheet to pick them (ExercisePicker), added at the end in the order
 * checked, the same one as often as wanted. The rest of each part (its sets)
 * stays as it was.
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
  const catalogue = useExercises();
  const parts = field.value;
  // The quantity fields, by path, to focus the first refused.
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
        ? [{ exercises: added }]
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
  // A refusal focuses the first quantity refused, else the add button.
  const focusRefused = () => {
    const first = lines
      .flatMap(({ partIndex, index }) =>
        (['men', 'women'] as const).map(
          (who) => `parts.${partIndex}.exercises.${index}.quantity.${who}` as const,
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
        // A part left without exercises goes: the server refuses one.
        .filter((part) => part.exercises.length > 0),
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
            const path = `parts.${partIndex}.exercises.${index}.quantity` as const;
            const refused = errors.parts?.[partIndex]?.exercises?.[index]?.quantity;
            const units = exercise.code
              ? (catalogue.data?.find(({ code }) => code === exercise.code)?.units ?? [])
              : [];
            // One field of the quantity: the men's, or the women's ("idem" left empty).
            const quantityField = (who: 'men' | 'women') => {
              const id = `${titleId}-${partIndex}-${index}-${who}`;
              const message = refused?.[who]?.message;
              return (
                <input
                  id={id}
                  ref={(element) => {
                    if (element) inputs.current.set(`${path}.${who}`, element);
                    else inputs.current.delete(`${path}.${who}`);
                  }}
                  inputMode="numeric"
                  autoComplete="off"
                  value={exercise.quantity[who]}
                  placeholder={who === 'women' ? t('wodForm.quantity.same') : undefined}
                  onChange={(event) =>
                    change(partIndex, index, {
                      quantity: { ...exercise.quantity, [who]: event.target.value },
                    })
                  }
                  onBlur={field.onBlur}
                  aria-label={t('wodForm.quantity.fieldLabel', {
                    what: t(`wodForm.quantity.label.${exercise.unit}`),
                    who: t(`wodForm.quantity.${who}`),
                    name,
                  })}
                  aria-invalid={message ? true : undefined}
                  aria-describedby={message ? `${titleId}-${partIndex}-${index}-error` : undefined}
                  className={`${inputClass} mt-0! h-11 w-full min-w-0 px-1.5! placeholder:text-muted placeholder:italic`}
                />
              );
            };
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
                {/* Label, men, women, unit: they hold in 360 px. None when the
                    reps change at each set (the part's reps_scheme). */}
                {!parts[partIndex]?.reps_scheme && (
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
                    <span className="text-sm font-semibold">
                      {t(`wodForm.quantity.label.${exercise.unit}`)}
                    </span>
                    {quantityField('men')}
                    {quantityField('women')}
                    {units.length > 1 ? (
                      <select
                        value={exercise.unit}
                        onChange={(event) => {
                          const unit = units.find((value) => value === event.target.value);
                          if (unit) change(partIndex, index, { unit });
                        }}
                        // Checked again then: a quantity typed may leave the new unit's bounds.
                        onBlur={field.onBlur}
                        aria-label={t('wodForm.quantity.unitLabel', { name })}
                        className={`${inputClass} mt-0! h-11 w-15 px-2!`}
                      >
                        {units.map((unit) => (
                          <option key={unit} value={unit}>
                            {t(`wodForm.quantity.unit.${unit}`)}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-sm text-muted">
                        {t(`wodForm.quantity.unit.${exercise.unit}`)}
                      </span>
                    )}
                  </div>
                )}
                <FieldError
                  id={`${titleId}-${partIndex}-${index}-error`}
                  message={refused?.men?.message ?? refused?.women?.message}
                />
              </li>
            );
          })}
        </ol>
      )}
      <button
        // The field's focus, a refusal's: on the first quantity refused, else here.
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
