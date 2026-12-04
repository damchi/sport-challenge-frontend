import { useController, useWatch, type Control, type UseFormRegister } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Segmented } from '../../../components/Segmented';
import { LOAD_UNITS, type WodInput, type WodValues } from '../../../domain/schemas/wod';
import { FieldError } from '../create/FieldError';
import { describedBy, inputClass, unitClass } from '../create/fields';

const CAP_PARTS = ['minutes', 'seconds'] as const;
const CAP_UNITS = {
  minutes: 'activityForm.fields.duration.unitMinutes',
  seconds: 'activityForm.fields.duration.unitSeconds',
} as const;

/**
 * What the chosen score type of the part at `index` asks for, the time cap of
 * a time or the unit of a load, then who wins. Nothing before the choice.
 * `locked` (scored), they are greyed, described by the sentence of the part.
 * `capError` and `unitError` are translation keys.
 */
export function WodPartSettings({
  index,
  control,
  register,
  locked,
  capError,
  unitError,
}: {
  index: number;
  control: Control<WodInput, unknown, WodValues>;
  register: UseFormRegister<WodInput>;
  locked: boolean;
  capError: string | undefined;
  unitError: string | undefined;
}) {
  const { t } = useTranslation();
  const type = useWatch({ control, name: `parts.${index}.score_type` });
  // No unit at first: the creator chooses it. Kept when the type changes.
  const { field: unit } = useController({ control, name: `parts.${index}.load_unit` });
  const id = `part-${index}`;
  // The sentence of a scored part first, then the hint and the error.
  const described = (error: string | undefined) =>
    [locked && `${id}-scored`, describedBy(id, error)].filter(Boolean).join(' ');
  if (!type) return null;
  const wins = (
    <p id={`${id}-hint`} className="text-sm text-muted">
      {t(`wodForm.wins.${type}`)}
    </p>
  );
  if (type === 'time') {
    return (
      <div>
        <TimeCap
          index={index}
          register={register}
          locked={locked}
          described={described(capError)}
          error={capError}
        />
        <div className="mt-2">{wins}</div>
        <FieldError id={`${id}-error`} message={capError} />
      </div>
    );
  }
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
            disabled={locked}
            describedBy={described(unitError)}
          />
        </div>
        {wins}
      </div>
      <FieldError id={`${id}-error`} message={unitError} />
    </div>
  );
}

/** The optional time cap of a part, its minutes and seconds side by side. */
function TimeCap({
  index,
  register,
  locked,
  described,
  error,
}: {
  index: number;
  register: UseFormRegister<WodInput>;
  locked: boolean;
  described: string;
  error: string | undefined;
}) {
  const { t } = useTranslation();
  return (
    <fieldset className="min-w-0" aria-describedby={described}>
      <legend className="font-semibold">
        {t('wodForm.timeCap.label')}{' '}
        <span className="font-normal text-muted">{t('wodForm.title.optional')}</span>
      </legend>
      {/* One under the other when the text is enlarged. */}
      <div className="mt-2 flex flex-wrap gap-3 md:max-w-90">
        {CAP_PARTS.map((part) => (
          <div key={part} className="relative min-w-24 flex-1">
            <label htmlFor={`cap-${index}-${part}`} className="sr-only">
              {t(`activityForm.fields.duration.${part}`)}
            </label>
            <input
              id={`cap-${index}-${part}`}
              inputMode="numeric"
              autoComplete="off"
              // The attribute, not register's option: the cap is still sent.
              disabled={locked}
              aria-invalid={error ? true : undefined}
              // The group gives the sentence; its one error is on the minutes.
              aria-describedby={part === 'minutes' && error ? `part-${index}-error` : undefined}
              className={`${inputClass} mt-0! h-13 w-full pr-14`}
              {...register(`parts.${index}.cap_${part}`, {
                // The one error of the cap is on its minutes.
                deps: part === 'seconds' ? `parts.${index}.cap_minutes` : undefined,
              })}
            />
            <span aria-hidden="true" className={unitClass}>
              {t(CAP_UNITS[part])}
            </span>
          </div>
        ))}
      </div>
    </fieldset>
  );
}
