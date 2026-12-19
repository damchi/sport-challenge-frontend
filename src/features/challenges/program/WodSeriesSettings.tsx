import { useController, useFormState, type Control } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import {
  ONE_SET,
  typedSets,
  type WodInput,
  type WodPartEntry,
  type WodValues,
} from '../../../domain/schemas/wod';
import { FieldError } from '../create/FieldError';
import { inputClass } from '../create/fields';
import { setsFieldId } from './setsFieldId';

/**
 * A For Time's sets (Q-AF; maquette « Lundi For Time en séries »): « Nombre
 * de séries », 1 at first, and from 2 sets, whether the reps change at each
 * (21-15-9), then a field for each set; the exercises then hide their
 * quantities, kept to come back once unchecked. Of the part the exercises go
 * to, the last; set before any exercise, it makes it.
 */
export function WodSeriesSettings({ control }: { control: Control<WodInput, unknown, WodValues> }) {
  const { t } = useTranslation();
  // A second controller of the parts: its ref stays the exercises field's,
  // whose focus of a refusal covers these fields too.
  const { field } = useController({ control, name: 'parts' });
  const { errors } = useFormState({ control, name: 'parts' });
  const parts = field.value;
  const partIndex = Math.max(parts.length - 1, 0);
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

  return (
    <div className="flex flex-col gap-3">
      <div>
        <label htmlFor={setsId} className="block font-semibold">
          {t('wodForm.sets.label')}
        </label>
        <input
          id={setsId}
          inputMode="numeric"
          autoComplete="off"
          value={part.sets}
          onChange={(event) => change({ sets: event.target.value })}
          onBlur={field.onBlur}
          aria-invalid={refused?.sets ? true : undefined}
          aria-describedby={refused?.sets ? `${setsId}-error` : undefined}
          className={`${inputClass} h-11 w-full md:w-28`}
        />
        <FieldError id={`${setsId}-error`} message={refused?.sets?.message} />
      </div>
      {count >= 2 && (
        <div>
          <label className="flex min-h-11 cursor-pointer items-center gap-3">
            <input
              type="checkbox"
              checked={part.repsChange}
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
