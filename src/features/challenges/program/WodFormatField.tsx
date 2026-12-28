import type { ReactNode } from 'react';
import type { UseFormRegister } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { WOD_FORMATS, type WodInput } from '../../../domain/schemas/wod';
import { FieldError } from '../../../components/FieldError';
import { choiceCardClass } from '../../../components/fields';

// Locked, the card greyed, without hover; the choice made keeps its accent.
const LOCKED_CARD =
  'flex min-h-11 cursor-not-allowed items-start gap-3 rounded-row border border-border bg-segment p-4 text-muted has-[:checked]:border-accent has-[:checked]:ring-1 has-[:checked]:ring-accent';

/**
 * The format of the WOD, for all of it (README backend §2.3, Q-A): one card
 * each, with what is done, entered and who wins (Q-G); the Rx hint, but under
 * a Max, which has no Rx (Q-T). `locked` for its creators once a score counts
 * (Q-H): greyed, still sent.
 */
export function WodFormatField({
  format,
  register,
  error,
  locked,
}: {
  format: WodInput['format'] | undefined;
  register: UseFormRegister<WodInput>;
  error: string | undefined;
  locked: boolean;
}) {
  const { t } = useTranslation();
  return (
    <WodChoiceCards
      name="format"
      group="format"
      options={WOD_FORMATS}
      legend={t('wodForm.format.label')}
      hint={
        // A Max has no Rx/Scaled (Q-T): nothing to say, unless locked.
        (format !== 'max' || locked) && (
          <>
            {format !== 'max' && t('wodForm.format.rx')}
            {locked && <span className="block">{t('wodForm.format.scored')}</span>}
          </>
        )
      }
      register={register}
      error={error}
      locked={locked}
    />
  );
}

/**
 * One card per option, with its name and its text
 * (`wodForm.<group>.<option>.name` and `.text`). `locked`: greyed, still sent.
 */
export function WodChoiceCards({
  name,
  group,
  options,
  legend,
  hint,
  register,
  error,
  locked,
}: {
  name: 'format' | 'emom_variant' | 'tabata_variant' | 'max_unit';
  group: 'format' | 'variant' | 'maxUnit';
  options: readonly string[];
  legend: string;
  hint?: ReactNode;
  register: UseFormRegister<WodInput>;
  error: string | undefined;
  locked: boolean;
}) {
  const { t } = useTranslation();
  const described = [hint && `${name}-hint`, error && `${name}-error`].filter(Boolean).join(' ');
  return (
    <fieldset aria-describedby={described || undefined}>
      <legend className="font-semibold">{legend}</legend>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        {options.map((option) => (
          <label key={option} className={locked ? LOCKED_CARD : choiceCardClass}>
            <input
              type="radio"
              value={option}
              // The attribute, not register's option: the choice is still sent.
              disabled={locked}
              aria-invalid={error ? true : undefined}
              aria-labelledby={`${name}-${option}-name`}
              aria-describedby={`${name}-${option}-text`}
              className="mt-0.5 size-5 flex-none accent-accent"
              {...register(name)}
            />
            <span>
              <span id={`${name}-${option}-name`} className="block font-bold">
                {t(`wodForm.${group}.${option}.name`)}
              </span>
              <span id={`${name}-${option}-text`} className="mt-1 block text-sm text-muted">
                {t(`wodForm.${group}.${option}.text`)}
              </span>
            </span>
          </label>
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
