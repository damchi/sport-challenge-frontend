import type { ReactNode } from 'react';
import { useController, useFormState, useWatch, type Control } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import {
  ONE_SET,
  typedSets,
  type WodInput,
  type WodPartEntry,
  type WodValues,
} from '../../../domain/schemas/wod';
import { FieldError } from '../../../components/FieldError';
import { inputClass } from '../../../components/fields';
import { setsFieldId } from './setsFieldId';

/**
 * A For Time's sets (Q-AF, Q-AG; maquette « Lundi For Time en séries »):
 * « Nombre de séries », 1 at first; from 2 sets, its `interval` beside it and
 * its `summary` under, then whether the reps change at each (21-15-9), with a
 * field for each set; the exercises then hide their
 * quantities, kept to come back once unchecked. A Max's (maquette « Lundi
 * Max »): « Séries » and its exercise's « Reps », both optional, then from 2
 * sets its `interval`. An AMRAP's part but the last (Q-AH): its sets only.
 * Of the part `partIndex`, the first by default; set before any exercise, it
 * makes it. `locked` once a result counts (Q-AI): greyed, still sent.
 */
export function WodSeriesSettings({
  control,
  partIndex = 0,
  interval,
  summary,
  locked = false,
}: {
  control: Control<WodInput, unknown, WodValues>;
  partIndex?: number;
  locked?: boolean;
  interval?: ReactNode;
  /** A For Time's, its sets and their total with a valid interval. */
  summary?: string;
}) {
  const { t } = useTranslation();
  const format = useWatch({ control, name: 'format' });
  // A second controller of the parts: its ref stays the exercises field's,
  // whose focus of a refusal covers these fields too.
  const { field } = useController({ control, name: 'parts' });
  const { errors } = useFormState({ control, name: 'parts' });
  const parts = field.value;
  const part = parts[partIndex] ?? { ...ONE_SET, exercises: [] };
  const refused = errors.parts?.[partIndex];
  const count = typedSets(part.sets) ?? 0;

  const change = (changed: Partial<WodPartEntry>) => {
    const updated = { ...part, ...changed };
    field.onChange(
      parts.length === 0
        ? [updated]
        : parts.map((kept, index) => (index === partIndex ? updated : kept)),
    );
  };
  const setsId = setsFieldId(`parts.${partIndex}.sets`);
  const repsErrorId = setsFieldId(`parts.${partIndex}.reps-error`);
  const repsError = refused?.reps?.find?.((error) => error?.message)?.message;
  // Half of the Max's row, a For Time's narrow.
  const setsField = (label: string, width = 'md:w-28') => (
    <div>
      <label htmlFor={setsId} className="block font-semibold">
        {label}
      </label>
      <input
        id={setsId}
        inputMode="numeric"
        autoComplete="off"
        disabled={locked}
        value={part.sets}
        onChange={(event) => change({ sets: event.target.value })}
        onBlur={field.onBlur}
        aria-invalid={refused?.sets ? true : undefined}
        aria-describedby={refused?.sets ? `${setsId}-error` : undefined}
        className={`${inputClass} h-11 w-full ${width}`}
      />
      <FieldError id={`${setsId}-error`} message={refused?.sets?.message} />
    </div>
  );

  if (format === 'max') {
    // Its one exercise's reps (Q-AF), for the men: none to type before it is chosen.
    const [exercise, ...others] = part.exercises;
    const maxRepsId = setsFieldId(`parts.${partIndex}.exercises.0.quantity.men`);
    const maxRepsError = refused?.exercises?.[0]?.quantity?.men?.message;
    const maxRepsHintId = `${maxRepsId}-hint`;
    return (
      <>
        <div className="grid grid-cols-2 gap-3 md:max-w-90">
          {setsField(t('wodForm.sets.maxLabel'), '')}
          <div>
            <label htmlFor={maxRepsId} className="block font-semibold">
              {t('wodForm.sets.maxReps')}{' '}
              <span className="font-normal text-muted">{t('wodForm.title.optional')}</span>
            </label>
            <input
              id={maxRepsId}
              inputMode="numeric"
              autoComplete="off"
              disabled={!exercise || locked}
              value={exercise?.quantity.men ?? ''}
              onChange={(event) =>
                exercise &&
                change({
                  exercises: [
                    { ...exercise, quantity: { ...exercise.quantity, men: event.target.value } },
                    ...others,
                  ],
                })
              }
              onBlur={field.onBlur}
              aria-invalid={maxRepsError ? true : undefined}
              aria-describedby={
                exercise ? (maxRepsError ? `${maxRepsId}-error` : undefined) : maxRepsHintId
              }
              className={`${inputClass} h-11 w-full disabled:opacity-60`}
            />
            {!exercise && (
              <p id={maxRepsHintId} className="mt-2 text-sm text-muted">
                {t('wodForm.sets.maxRepsHint')}
              </p>
            )}
          </div>
          <div className="col-span-2 empty:hidden">
            <FieldError id={`${maxRepsId}-error`} message={maxRepsError} />
          </div>
        </div>
        {count >= 2 && interval}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Side by side on the web, one under the other on a phone. */}
      <div className="flex flex-col gap-3 md:flex-row md:gap-4">
        {setsField(t('wodForm.sets.label'))}
        {count >= 2 && interval}
      </div>
      {/* Said as it comes, with a valid start. */}
      {count >= 2 && (
        <p aria-live="polite" className="text-sm text-muted empty:hidden">
          {summary}
        </p>
      )}
      {count >= 2 && format === 'for_time' && (
        <div>
          <label className="flex min-h-11 cursor-pointer items-center gap-3">
            <input
              type="checkbox"
              checked={part.repsChange}
              disabled={locked}
              onChange={(event) => change({ repsChange: event.target.checked })}
              className="size-5 flex-none accent-accent"
            />
            <span>
              {t('wodForm.sets.repsChange')}{' '}
              <span className="text-muted">{t('wodForm.sets.repsExample')}</span>
            </span>
          </label>
          {part.repsChange && (
            <fieldset className="mt-2" aria-describedby={repsError ? repsErrorId : undefined}>
              <legend className="text-sm font-semibold">{t('wodForm.sets.reps')}</legend>
              <div className="mt-1 flex flex-wrap gap-3">
                {Array.from({ length: count }, (_, index) => {
                  const id = setsFieldId(`parts.${partIndex}.reps.${index}`);
                  const invalid = Boolean(refused?.reps?.[index]);
                  return (
                    <div key={index} className="w-20">
                      <label htmlFor={id} className="text-sm text-muted">
                        {t('wodForm.sets.set', { number: index + 1 })}
                      </label>
                      <input
                        id={id}
                        inputMode="numeric"
                        autoComplete="off"
                        disabled={locked}
                        value={part.reps[index] ?? ''}
                        onChange={(event) => {
                          const reps = Array.from(
                            { length: Math.max(part.reps.length, index + 1) },
                            (_, position) => part.reps[position] ?? '',
                          );
                          reps[index] = event.target.value;
                          change({ reps });
                        }}
                        onBlur={field.onBlur}
                        aria-invalid={invalid || undefined}
                        aria-describedby={invalid ? repsErrorId : undefined}
                        className={`${inputClass} mt-1! h-11 w-full px-3!`}
                      />
                    </div>
                  );
                })}
              </div>
              <FieldError id={repsErrorId} message={repsError} />
            </fieldset>
          )}
        </div>
      )}
    </div>
  );
}
