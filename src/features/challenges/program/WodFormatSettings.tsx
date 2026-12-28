import type { ReactNode } from 'react';
import { useWatch, type Control, type FieldErrors, type UseFormRegister } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { formatTimeCap } from '../../../domain/format/duration';
import {
  EMOM_VARIANTS,
  startInterval,
  TABATA_VARIANTS,
  typedSets,
  type MaxUnit,
  type WodInput,
  type WodValues,
} from '../../../domain/schemas/wod';
import { FieldError } from '../../../components/FieldError';
import { inputClass, unitClass } from '../../../components/fields';
import { WodChoiceCards } from './WodFormatField';
import { WodSeriesSettings } from './WodSeriesSettings';

const TIME_PARTS = ['minutes', 'seconds'] as const;
const TIME_UNITS = {
  minutes: 'activityForm.fields.duration.unitMinutes',
  seconds: 'activityForm.fields.duration.unitSeconds',
} as const;

/**
 * What the chosen format asks for (README backend §2.5, Q-B, Q-I): an
 * AMRAP's time given, an EMOM's variant and duration, a Tabata's variant, a
 * For Time's sets and optional start interval (Q-AF, Q-AG; maquette « Lundi
 * For Time en séries »), then its optional time cap, hidden with an interval;
 * a Max's unit among its exercise's (Q-O,
 * Q-AD; maquette « Lundi Max »), its sets, reps and start interval (Q-AF) and
 * optional time given (Q-Y). `locked` with the format (Q-H): greyed, still
 * sent. `errors` hold translation keys.
 */
export function WodFormatSettings({
  format,
  maxUnits: offeredUnits,
  control,
  register,
  errors,
  locked,
}: {
  format: WodInput['format'] | undefined;
  /** A Max's, its exercise's (useMaxUnits). */
  maxUnits: readonly MaxUnit[];
  control: Control<WodInput, unknown, WodValues>;
  register: UseFormRegister<WodInput>;
  errors: FieldErrors<WodInput>;
  locked: boolean;
}) {
  const { t, i18n } = useTranslation();
  const [parts, intervalMinutes, intervalSeconds] = useWatch({
    control,
    name: ['parts', 'interval_minutes', 'interval_seconds'],
  });
  const field = { register, locked };
  const intervalField = (
    <TimeField
      {...field}
      name="interval"
      legend={
        <>
          {t('wodForm.interval.label')}{' '}
          <span className="font-normal text-muted">{t('wodForm.title.optional')}</span>
        </>
      }
      error={errors.interval_minutes?.message}
    />
  );
  if (format === 'amrap') {
    return (
      <TimeField
        {...field}
        name="duration"
        legend={t('wodForm.duration.amrap')}
        error={errors.duration_minutes?.message}
      />
    );
  }
  if (format === 'emom') {
    return (
      <>
        <WodChoiceCards
          {...field}
          name="emom_variant"
          group="variant"
          options={EMOM_VARIANTS}
          legend={t('wodForm.variant.label')}
          error={errors.emom_variant?.message}
        />
        <MinutesField {...field} error={errors.duration_minutes?.message} />
      </>
    );
  }
  if (format === 'tabata') {
    return (
      <WodChoiceCards
        {...field}
        name="tabata_variant"
        group="variant"
        options={TABATA_VARIANTS}
        legend={t('wodForm.variant.label')}
        error={errors.tabata_variant?.message}
      />
    );
  }
  if (format === 'max') {
    return (
      <>
        {/* No unit known yet (useMaxUnits): no empty group, but for its error. */}
        {(offeredUnits.length > 0 || errors.max_unit) && (
          <WodChoiceCards
            {...field}
            name="max_unit"
            group="maxUnit"
            options={offeredUnits}
            legend={t('wodForm.maxUnit.label')}
            error={errors.max_unit?.message}
          />
        )}
        <WodSeriesSettings control={control} interval={intervalField} locked={locked} />
        <TimeField
          {...field}
          name="duration"
          legend={
            <>
              {t('wodForm.duration.amrap')}{' '}
              <span className="font-normal text-muted">{t('wodForm.title.optional')}</span>
            </>
          }
          hint={t('wodForm.duration.maxHint')}
          error={errors.duration_minutes?.message}
        />
      </>
    );
  }
  if (format !== 'for_time') return null;
  const interval = startInterval({
    format,
    parts,
    interval_minutes: intervalMinutes,
    interval_seconds: intervalSeconds,
  });
  const sets = typedSets(parts[0]?.sets ?? '') ?? 0;
  return (
    <>
      {/* Several parts have theirs, and no start (Q-AH): WodPartsField. */}
      {parts.length <= 1 && (
        <WodSeriesSettings
          control={control}
          locked={locked}
          interval={intervalField}
          summary={
            interval
              ? t('wodForm.interval.forTimeSummary', {
                  sets,
                  total: formatTimeCap(sets * interval, i18n.resolvedLanguage ?? 'fr'),
                })
              : undefined
          }
        />
      )}
      {/* The start interval already bounds the WOD (Q-AG). */}
      {interval === null && (
        <TimeField
          {...field}
          name="cap"
          legend={
            <>
              {t('wodForm.timeCap.label')}{' '}
              <span className="font-normal text-muted">{t('wodForm.title.optional')}</span>
            </>
          }
          error={errors.cap_minutes?.message}
        />
      )}
    </>
  );
}

/**
 * A time in minutes and seconds side by side, its one error on the minutes
 * (where a refusal puts the focus), said by the group with its `hint`.
 */
function TimeField({
  name,
  legend,
  hint,
  error,
  register,
  locked,
}: {
  name: 'duration' | 'cap' | 'interval';
  legend: ReactNode;
  hint?: string;
  error: string | undefined;
  register: UseFormRegister<WodInput>;
  locked: boolean;
}) {
  const { t } = useTranslation();
  const described = [hint && `${name}-hint`, error && `${name}-error`].filter(Boolean).join(' ');
  return (
    <fieldset className="min-w-0" aria-describedby={described || undefined}>
      <legend className="font-semibold">{legend}</legend>
      {/* One under the other when the text is enlarged. */}
      <div className="mt-2 flex flex-wrap gap-3 md:max-w-90">
        {TIME_PARTS.map((part) => (
          <div key={part} className="relative min-w-24 flex-1">
            <label htmlFor={`${name}-${part}`} className="sr-only">
              {t(`activityForm.fields.duration.${part}`)}
            </label>
            <input
              id={`${name}-${part}`}
              inputMode="numeric"
              autoComplete="off"
              // The attribute, not register's option: the time is still sent.
              disabled={locked}
              // Both, the time being refused whole; the group gives the error.
              aria-invalid={error ? true : undefined}
              className={`${inputClass} mt-0! h-13 w-full pr-14`}
              {...register(`${name}_${part}`, {
                deps: part === 'seconds' ? `${name}_minutes` : undefined,
              })}
            />
            <span aria-hidden="true" className={unitClass}>
              {t(TIME_UNITS[part])}
            </span>
          </div>
        ))}
      </div>
      {hint && (
        <p id={`${name}-hint`} className="mt-2 text-sm text-muted">
          {hint}
        </p>
      )}
      <FieldError id={`${name}-error`} message={error} />
    </fieldset>
  );
}

/** An EMOM's duration, in whole minutes. */
function MinutesField({
  error,
  register,
  locked,
}: {
  error: string | undefined;
  register: UseFormRegister<WodInput>;
  locked: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div>
      <label htmlFor="emom-duration" className="block font-semibold">
        {t('wodForm.duration.emom')}
      </label>
      <div className="relative mt-2 md:max-w-90">
        <input
          id="emom-duration"
          inputMode="numeric"
          autoComplete="off"
          // The attribute, not register's option: the duration is still sent.
          disabled={locked}
          aria-invalid={error ? true : undefined}
          aria-describedby={error && 'emom-duration-error'}
          className={`${inputClass} mt-0! h-13 w-full pr-14`}
          {...register('duration_minutes')}
        />
        <span aria-hidden="true" className={unitClass}>
          {t(TIME_UNITS.minutes)}
        </span>
      </div>
      <FieldError id="emom-duration-error" message={error} />
    </div>
  );
}
