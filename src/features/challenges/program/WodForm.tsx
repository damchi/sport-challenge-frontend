import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, type UseFormRegisterReturn } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import type { ChallengeDetail, WOD } from '../../../api/hooks/useChallenges';
import { wodDays } from '../../../domain/challenge';
import { challengeStartDay, otherTimeZoneName } from '../../../domain/format/challengeDates';
import { wodCreateSchema } from '../../../domain/schemas/wod';
import { deviceTimeZone } from '../../../domain/timeZones';
import { FieldError } from '../create/FieldError';
import { describedBy, inputClass } from '../create/fields';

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
    formState: { errors },
  } = useForm({
    resolver: zodResolver(wodCreateSchema(freeDays)),
    mode: 'onTouched',
    defaultValues: { day: days[0], title: '', description: '', parts: [{ description: '' }] },
  });
  const zone = otherTimeZoneName(challenge.timezone, deviceTimeZone(), locale);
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
          {days.map((day) => (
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
          error={errors.parts?.[0]?.description?.message}
          field={register('parts.0.description')}
        />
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
