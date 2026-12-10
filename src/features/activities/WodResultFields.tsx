import { useId } from 'react';
import { useController, useFormContext, useFormState, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import type { WOD } from '../../api/hooks/useChallenges';
import { Segmented } from '../../components/Segmented';
import type { ActivityCreateInput } from '../../domain/schemas/activity';
import { FieldError } from '../challenges/create/FieldError';
import { inputClass } from '../challenges/create/fields';
import { WodFormatPill } from '../challenges/program/WodDetails';
import { WodParts } from '../challenges/program/WodParts';

const LEVELS = ['rx', 'scaled'] as const;

type ResultField = 'minutes' | 'seconds' | 'rounds' | 'reps';

type TypedWod = WOD & {
  format: NonNullable<WOD['format']>;
  scoring: NonNullable<WOD['scoring']>;
};

// The fields of a scoring: the reps done replace a time not finished at the cap.
function resultFields(scoring: TypedWod['scoring'], atCap: boolean): ResultField[] {
  if (scoring === 'rounds_reps') return ['rounds', 'reps'];
  if (scoring === 'reps') return ['reps'];
  return atCap ? ['reps'] : ['minutes', 'seconds'];
}

/**
 * A typed WOD chosen for a session (README backend §2.3, Q-C): its type with
 * its variant, the text that explains it (its variant's for an EMOM or a
 * Tabata), its parts read only, then the fields of its result by its
 * scoring, each named by its variant or type, and Rx or Scaled (Scaled at first).
 * The pill recalls the time cap of a For Time or the duration of an EMOM.
 */
export function WodResultFields({ wod }: { wod: TypedWod }) {
  const { t } = useTranslation();
  const typeId = useId();
  const kind = wod.variant ? `variant.${wod.variant}` : `format.${wod.format}`;
  return (
    <div className="px-4 pb-4">
      <WodFormatPill id={typeId} format={wod.format} settings={wod} />
      <p className="mt-2 text-sm text-muted">{t(`wodForm.${kind}.text`)}</p>
      {wod.parts.length > 0 && <WodParts parts={wod.parts} />}
      <ResultEntry wod={wod} typeId={typeId} />
    </div>
  );
}

/**
 * The fields of the result of `wod`, each named by its variant or type, and
 * Rx or Scaled. A For Time with a cap can be « not finished »: its reps done
 * are typed instead of its time; the box refers to the pill `typeId`, which
 * gives the cap.
 */
function ResultEntry({ wod, typeId }: { wod: TypedWod; typeId: string }) {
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
  const capped = wod.scoring === 'time' && wod.time_cap_seconds !== null;
  const atCap = useWatch<ActivityCreateInput, `${typeof path}.not_finished`>({
    name: `${path}.not_finished`,
  });
  const fields = resultFields(wod.scoring, capped && atCap === true);
  return (
    <div className="mt-4 flex flex-col gap-3 border-t border-border pt-4">
      {capped && (
        <label className="flex min-h-11 cursor-pointer items-center gap-3">
          <input
            type="checkbox"
            aria-describedby={typeId}
            className="size-5 flex-none accent-accent"
            {...register(`${path}.not_finished`, { shouldUnregister: true })}
          />
          {t('sessionWods.notFinished')}
        </label>
      )}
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
