import { useId, useRef, useState } from 'react';
import { useController, type Control } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import type { WodInput, WodParts, WodValues } from '../../../domain/schemas/wod';
import { FieldError } from '../create/FieldError';
import { ExercisePicker, type PickedExercise } from './ExercisePicker';
import { exerciseName } from './exerciseText';

type WodExercise = WodParts[number]['exercises'][number];

/** A picked exercise as a WOD holds it (WODExercise): its code or its name, in its default unit. */
function wodExercise(picked: PickedExercise): WodExercise {
  return 'code' in picked
    ? { code: picked.code, unit: picked.units[0] ?? 'reps' }
    : { name: picked.name, unit: picked.unit };
}

/**
 * The exercises of a WOD (Q-AB, Q-AC; design.md, the WOD form): a numbered
 * line each, removed by « Retirer », and « + Ajouter un exercice », which
 * opens the sheet to pick them (ExercisePicker), added at the end in the order
 * checked, the same one as often as wanted. The rest of each part (its sets,
 * an exercise's quantity) stays as it was.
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
  const parts = field.value;
  const [picking, setPicking] = useState(false);
  const addButton = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const errorId = `${titleId}-error`;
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
    <div role="group" aria-labelledby={titleId} aria-describedby={error ? errorId : undefined}>
      <p id={titleId} className="font-semibold">
        {t('wodForm.exercises.label')}
      </p>
      {lines.length > 0 && (
        <ol className="mt-2 flex flex-col">
          {lines.map(({ exercise, partIndex, index }, number) => {
            const name = exerciseName(t, exercise);
            return (
              <li
                key={`${partIndex}-${index}`}
                className="flex min-h-11 items-center gap-3 border-b border-border py-1 last:border-0"
              >
                <span
                  aria-hidden="true"
                  className="flex size-7 flex-none items-center justify-center rounded-full bg-segment text-sm font-bold"
                >
                  {number + 1}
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
              </li>
            );
          })}
        </ol>
      )}
      <button
        // Focused by a refusal of the server too.
        ref={(element) => {
          addButton.current = element;
          field.ref(element);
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
