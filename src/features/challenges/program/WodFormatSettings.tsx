import type { FieldErrors, UseFormRegister } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import type { WodInput } from '../../../domain/schemas/wod';
import { FieldError } from '../create/FieldError';
import { inputClass, unitClass } from '../create/fields';

const TIME_PARTS = ['minutes', 'seconds'] as const;
const TIME_UNITS = {
  minutes: 'activityForm.fields.duration.unitMinutes',
  seconds: 'activityForm.fields.duration.unitSeconds',
} as const;

/**
 * What the chosen format asks for (README backend §2.5, Q-I): an AMRAP's
 * time given, in minutes and seconds, its one error on the minutes (where a
 * refusal puts the focus), said by the group. `locked`
 * with the format (Q-H): greyed, still sent. `errors` hold translation keys.
 */
export function WodFormatSettings({
  format,
  register,
  errors,
  locked,
}: {
  format: WodInput['format'] | undefined;
  register: UseFormRegister<WodInput>;
  errors: FieldErrors<WodInput>;
  locked: boolean;
}) {
  const { t } = useTranslation();
  if (format !== 'amrap') return null;
  const error = errors.duration_minutes?.message;
  return (
    <fieldset className="min-w-0" aria-describedby={error && 'duration-error'}>
      <legend className="font-semibold">{t('wodForm.duration.amrap')}</legend>
      {/* One under the other when the text is enlarged. */}
      <div className="mt-2 flex flex-wrap gap-3 md:max-w-90">
        {TIME_PARTS.map((part) => (
          <div key={part} className="relative min-w-24 flex-1">
            <label htmlFor={`duration-${part}`} className="sr-only">
              {t(`activityForm.fields.duration.${part}`)}
            </label>
            <input
              id={`duration-${part}`}
              inputMode="numeric"
              autoComplete="off"
              // The attribute, not register's option: the time is still sent.
              disabled={locked}
              // Both, the time being refused whole; the group gives the error.
              aria-invalid={error ? true : undefined}
              className={`${inputClass} mt-0! h-13 w-full pr-14`}
              {...register(`duration_${part}`, {
                deps: part === 'seconds' ? 'duration_minutes' : undefined,
              })}
            />
            <span aria-hidden="true" className={unitClass}>
              {t(TIME_UNITS[part])}
            </span>
          </div>
        ))}
      </div>
      <FieldError id="duration-error" message={error} />
    </fieldset>
  );
}
