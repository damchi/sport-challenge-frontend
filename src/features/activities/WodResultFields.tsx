import { useId } from 'react';
import { useController, useFormContext, useFormState } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import type { WOD } from '../../api/hooks/useChallenges';
import { Segmented } from '../../components/Segmented';
import type { ActivityCreateInput } from '../../domain/schemas/activity';
import { FieldError } from '../challenges/create/FieldError';
import { inputClass } from '../challenges/create/fields';
import { WodFormatPill } from '../challenges/program/WodDetails';
import { WodParts } from '../challenges/program/WodParts';

const LEVELS = ['rx', 'scaled'] as const;

type ResultField = 'rounds' | 'reps';

// The fields of a scoring; a time's come with SC-WEB-390.
const RESULT_FIELDS: Record<NonNullable<WOD['scoring']>, ResultField[]> = {
  time: [],
  rounds_reps: ['rounds', 'reps'],
  reps: ['reps'],
};

/**
 * A typed WOD chosen for a session (README backend §2.3, Q-C): its type with
 * its variant, the text that explains it (its variant's for an EMOM or a
 * Tabata), its parts read only, then the fields of its result by its
 * scoring, each named by its variant or type, and Rx or Scaled (Scaled at first).
 */
export function WodResultFields({
  wod,
}: {
  wod: WOD & { format: NonNullable<WOD['format']>; scoring: NonNullable<WOD['scoring']> };
}) {
  const { t } = useTranslation();
  const fields = RESULT_FIELDS[wod.scoring];
  const kind = wod.variant ? `variant.${wod.variant}` : `format.${wod.format}`;
  return (
    <div className="px-4 pb-4">
      <WodFormatPill format={wod.format} settings={wod} />
      <p className="mt-2 text-sm text-muted">{t(`wodForm.${kind}.text`)}</p>
      {wod.parts.length > 0 && <WodParts parts={wod.parts} />}
      {/* A time's fields come with SC-WEB-390: until then, nothing to enter nor to ask. */}
      {fields.length > 0 && <ResultEntry wod={wod} fields={fields} />}
    </div>
  );
}

/** The `fields` of the result of `wod`, each named by its variant or type, and Rx or Scaled. */
function ResultEntry({ wod, fields }: { wod: WOD; fields: ResultField[] }) {
  const { t } = useTranslation();
  const id = useId();
  const path = `wod_results.${wod.id}` as const;
  const { register } = useFormContext<ActivityCreateInput>();
  const errors = useFormState<ActivityCreateInput>({ name: path }).errors.wod_results?.[wod.id];
  const rx = useController<ActivityCreateInput, `${typeof path}.rx`>({
    name: `${path}.rx`,
    defaultValue: false,
    shouldUnregister: true,
  });
  return (
    <div className="mt-4 flex flex-col gap-3 border-t border-border pt-4">
      <div className="flex flex-wrap gap-3">
        {fields.map((field) => {
          const message = errors?.[field]?.message;
          return (
            <div key={field} className="min-w-32 flex-1">
              <label htmlFor={`${id}-${field}`} className="block font-semibold">
                {t(`sessionWods.result.${wod.variant ?? wod.format}.${field}`)}
              </label>
              <input
                id={`${id}-${field}`}
                inputMode="numeric"
                autoComplete="off"
                aria-invalid={message ? true : undefined}
                aria-describedby={message ? `${id}-${field}-error` : undefined}
                className={`${inputClass} h-13 w-full`}
                {...register(`${path}.${field}`, {
                  shouldUnregister: true,
                  // The one error of the result moves between its fields.
                  deps: fields
                    .filter((other) => other !== field)
                    .map((other) => `${path}.${other}` as const),
                })}
              />
              <FieldError id={`${id}-${field}-error`} message={message} />
            </div>
          );
        })}
      </div>
      <div className="md:w-64">
        <Segmented
          legend={t('sessionWods.resultLevel')}
          options={LEVELS}
          selected={rx.field.value ? 'rx' : 'scaled'}
          onSelect={(level) => rx.field.onChange(level === 'rx')}
          label={(level) => t(`sessionWods.${level}`)}
          hideLegend
        />
      </div>
    </div>
  );
}
