import { useController, useWatch, type Control } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Segmented } from '../../../components/Segmented';
import { LOAD_UNITS, type WodInput, type WodValues } from '../../../domain/schemas/wod';
import { FieldError } from '../create/FieldError';
import { describedBy } from '../create/fields';

/**
 * What the chosen score type of a part asks for, the unit of a load, then who
 * wins. Nothing before the choice. `unitError` is a translation key.
 */
export function WodPartSettings({
  control,
  unitError,
}: {
  control: Control<WodInput, unknown, WodValues>;
  unitError: string | undefined;
}) {
  const { t } = useTranslation();
  const type = useWatch({ control, name: 'parts.0.score_type' });
  // No unit at first: the creator chooses it. Kept when the type changes.
  const { field: unit } = useController({ control, name: 'parts.0.load_unit' });
  if (!type) return null;
  const wins = (
    <p id="part-hint" className="text-sm text-muted">
      {t(`wodForm.wins.${type}`)}
    </p>
  );
  if (type !== 'load') return wins;
  return (
    <div
      // A refused unit takes the focus on its first option.
      ref={(element) => unit.ref({ focus: () => element?.querySelector('input')?.focus() })}
      onBlur={unit.onBlur}
    >
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:gap-4">
        <div className="md:w-64 md:flex-none">
          <Segmented
            legend={t('wodForm.loadUnit.label')}
            options={LOAD_UNITS}
            selected={unit.value ?? undefined}
            onSelect={unit.onChange}
            label={(value) => t(`wodForm.loadUnit.${value}`)}
            inline
            describedBy={describedBy('part', unitError)}
          />
        </div>
        {wins}
      </div>
      <FieldError id="part-error" message={unitError} />
    </div>
  );
}
