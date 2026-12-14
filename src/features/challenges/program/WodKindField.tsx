import { useController, type Control } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { WOD_KINDS, type WodInput, type WodValues } from '../../../domain/schemas/wod';
import { FieldError } from '../create/FieldError';

const CHIP = 'flex h-11 items-center rounded-full border px-4 text-sm font-bold';
const CHIP_ON = 'border-accent bg-accent-soft text-accent';
const CHIP_OFF = 'border-border bg-surface text-muted hover-border';

/**
 * The nature of the WOD, optional (README backend §2.5, Q-N): one chip pressed
 * at most, the pressed one released by a second press (mockup « Ajouter un WOD »).
 */
export function WodKindField({
  id,
  control,
}: {
  id: string;
  control: Control<WodInput, unknown, WodValues>;
}) {
  const { t } = useTranslation();
  const { field, fieldState } = useController({ control, name: 'kind' });
  const error = fieldState.error?.message;
  return (
    <div>
      <p id={`${id}-label`} className="font-semibold">
        {t('wodForm.kind.label')}{' '}
        <span className="font-normal text-muted">{t('wodForm.title.optional')}</span>
      </p>
      <div
        role="group"
        aria-labelledby={`${id}-label`}
        aria-describedby={error && `${id}-error`}
        className="mt-2 flex flex-wrap gap-2"
      >
        {WOD_KINDS.map((kind, position) => {
          const on = field.value === kind;
          return (
            <button
              key={kind}
              // The first takes the focus of a refusal.
              ref={position === 0 ? field.ref : undefined}
              type="button"
              aria-pressed={on}
              onClick={() => field.onChange(on ? null : kind)}
              onBlur={field.onBlur}
              className={`${CHIP} ${on ? CHIP_ON : CHIP_OFF}`}
            >
              {t(`wodForm.kind.${kind}`)}
            </button>
          );
        })}
      </div>
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}
