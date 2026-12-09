import type { UseFormRegister } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { WOD_FORMATS, type WodInput } from '../../../domain/schemas/wod';
import { FieldError } from '../create/FieldError';
import { choiceCardClass } from '../create/fields';

// Locked, the card greyed, without hover; the format chosen keeps its accent.
const LOCKED_CARD =
  'flex min-h-11 cursor-not-allowed items-start gap-3 rounded-row border border-border bg-segment p-4 text-muted has-[:checked]:border-accent has-[:checked]:ring-1 has-[:checked]:ring-accent';

/**
 * The format of the WOD, for all of it (README backend §2.3, Q-A): one card
 * each, with what is done, entered and who wins (Q-G). `locked` for its
 * creators once a score counts (Q-H): greyed, still sent.
 */
export function WodFormatField({
  register,
  error,
  locked,
}: {
  register: UseFormRegister<WodInput>;
  error: string | undefined;
  locked: boolean;
}) {
  const { t } = useTranslation();
  return (
    <fieldset aria-describedby={['format-hint', error && 'format-error'].filter(Boolean).join(' ')}>
      <legend className="font-semibold">{t('wodForm.format.label')}</legend>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        {WOD_FORMATS.map((format) => (
          <label key={format} className={locked ? LOCKED_CARD : choiceCardClass}>
            <input
              type="radio"
              value={format}
              // The attribute, not register's option: the format is still sent.
              disabled={locked}
              aria-invalid={error ? true : undefined}
              aria-labelledby={`format-${format}-name`}
              aria-describedby={`format-${format}-text`}
              className="mt-0.5 size-5 flex-none accent-accent"
              {...register('format')}
            />
            <span>
              <span id={`format-${format}-name`} className="block font-bold">
                {t(`wodForm.format.${format}.name`)}
              </span>
              <span id={`format-${format}-text`} className="mt-1 block text-sm text-muted">
                {t(`wodForm.format.${format}.text`)}
              </span>
            </span>
          </label>
        ))}
      </div>
      <p id="format-hint" className="mt-2 text-sm text-muted">
        {t('wodForm.format.rx')}
        {locked && <span className="block">{t('wodForm.format.scored')}</span>}
      </p>
      <FieldError id="format-error" message={error} />
    </fieldset>
  );
}
