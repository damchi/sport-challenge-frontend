import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch, type UseFormRegisterReturn } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import type { ChallengeDetail, WOD } from '../../../api/hooks/useChallenges';
import { wodDays } from '../../../domain/challenge';
import { challengeStartDay, otherTimeZoneName } from '../../../domain/format/challengeDates';
import { SCORE_TYPES, wodCreateSchema } from '../../../domain/schemas/wod';
import { deviceTimeZone } from '../../../domain/timeZones';
import { FieldError } from '../create/FieldError';
import { describedBy, inputClass } from '../create/fields';

// A score type to pick: accent once chosen, the ring adding the second pixel.
const CHIP =
  'relative flex min-h-11 cursor-pointer items-center rounded-full border border-border bg-surface px-4 text-sm font-bold hover-choice has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:checked]:text-accent has-[:checked]:ring-1 has-[:checked]:ring-accent has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent';

/**
 * The entry of a WOD of one part, each field checked once left. `wods` are
 * those of the challenge: their days are taken.
 */
export function WodForm({ challenge, wods }: { challenge: ChallengeDetail; wods: WOD[] }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? 'fr';
  const freeDays = () => wodDays(challenge, wods, new Date());
  const days = freeDays();
  const {
    register,
    control,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(wodCreateSchema(freeDays)),
    mode: 'onTouched',
    defaultValues: { day: days[0], title: '', description: '', parts: [{ description: '' }] },
  });
  const zone = otherTimeZoneName(challenge.timezone, deviceTimeZone(), locale);
  const part = errors.parts?.[0];
  // The chosen day stays listed once it is no longer free (midnight passed, or
  // taken by another creator), at its place: the list shows the value checked.
  const chosenDay = useWatch({ control, name: 'day' });
  const listedDays = days.includes(chosenDay) ? days : [chosenDay, ...days].sort();

  return (
    <div className="flex flex-col gap-6 md:max-w-page lg:rounded-card lg:border lg:border-border lg:bg-surface lg:p-8">
      <div>
        <label htmlFor="day" className="block font-semibold">
          {t('wodForm.day.label')}
        </label>
        <select
          id="day"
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
          {t('wodForm.day.hint')}
          {zone && <span className="block">{zone}</span>}
        </p>
        <FieldError id="day-error" message={errors.day?.message} />
      </div>
      <DescriptionField
        id="description"
        label={t('wodForm.description.label')}
        error={errors.description?.message}
        field={register('description')}
      />
      <section
        aria-labelledby="part-title"
        className="flex flex-col gap-4 rounded-card border border-border bg-surface p-4 lg:p-6"
      >
        <h2 id="part-title" className="font-display text-lg font-bold">
          {t('wodForm.part.title', { letter: 'A' })}
        </h2>
        <DescriptionField
          id="part-description"
          label={t('wodForm.part.description')}
          error={part?.description?.message}
          field={register('parts.0.description')}
        />
        <fieldset aria-describedby={part?.score_type && 'score-type-error'}>
          <legend className="font-semibold">{t('wodForm.scoreType.label')}</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {SCORE_TYPES.map((type) => (
              <label key={type} className={CHIP}>
                <input
                  type="radio"
                  value={type}
                  className="sr-only"
                  {...register('parts.0.score_type')}
                />
                {t(`challengeProgram.score.${type}`)}
              </label>
            ))}
          </div>
          <FieldError id="score-type-error" message={part?.score_type?.message} />
        </fieldset>
      </section>
    </div>
  );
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
