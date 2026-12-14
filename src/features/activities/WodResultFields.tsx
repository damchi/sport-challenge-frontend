import { Info } from 'lucide-react';
import { useId } from 'react';
import { useController, useFormContext, useFormState, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import type { WOD } from '../../api/hooks/useChallenges';
import { Segmented } from '../../components/Segmented';
import type { ActivityCreateInput } from '../../domain/schemas/activity';
import { FieldError } from '../challenges/create/FieldError';
import { inputClass } from '../challenges/create/fields';
import { WodDetails } from '../challenges/program/WodDetails';

const LEVELS = ['rx', 'scaled'] as const;

type ResultField = 'minutes' | 'seconds' | 'rounds' | 'reps' | 'value';

// The fields of a scoring: the reps done replace a time not finished at the cap.
function resultFields(scoring: WOD['scoring'], atCap: boolean): ResultField[] {
  if (scoring === 'max') return ['value'];
  if (scoring === 'rounds_reps') return ['rounds', 'reps'];
  if (scoring === 'reps') return ['reps'];
  return atCap ? ['reps'] : ['minutes', 'seconds'];
}

/**
 * A typed WOD chosen for a session (README backend §2.3, Q-C), as the card
 * « affiche » of the program without its day and title, under its box, out
 * of its label: its type, what sets it, its texts read only; then the text that
 * explains it (its variant's for an EMOM or a Tabata), the fields of its
 * result by its scoring, each named by its variant or type, and Rx or Scaled
 * (Scaled at first), none for a Max (Q-T).
 */
export function WodResultFields({ wod }: { wod: WOD }) {
  const { t } = useTranslation();
  const typeId = useId();
  const kind = wod.variant ? `variant.${wod.variant}` : `format.${wod.format}`;
  return (
    <div className="px-4 pb-4">
      {/* The card « affiche », its title in the label of the choice. */}
      <WodDetails wod={{ ...wod, title: null }} level={4} settingsId={typeId} />
      <p className="mt-4 flex gap-2 rounded-row bg-segment p-3 text-sm">
        <Info aria-hidden="true" size={18} className="mt-0.5 flex-none" />
        {t(`wodForm.${kind}.text`)}
      </p>
      <ResultEntry wod={wod} typeId={typeId} />
    </div>
  );
}

/**
 * The fields of the result of `wod`, each named by its variant or type, and
 * Rx or Scaled. A For Time with a cap can be « not finished »: its reps done
 * are typed instead of its time; the box refers to the line `typeId`, which
 * gives the cap.
 */
function ResultEntry({ wod, typeId }: { wod: WOD; typeId: string }) {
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
  const unit = wod.max_unit && t(`wodForm.maxUnit.${wod.max_unit}.name`);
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
                {unit && (
                  <>
                    {' '}
                    <span className="sr-only">({unit})</span>
                  </>
                )}
              </label>
              {/* The unit of a Max sits in its field. */}
              <div className="relative">
                <input
                  id={`${id}-${field}`}
                  inputMode={unit ? 'decimal' : 'numeric'}
                  autoComplete="off"
                  aria-invalid={message ? true : undefined}
                  aria-describedby={message ? `${id}-${field}-error` : undefined}
                  className={`${inputClass} h-13 w-full ${unit ? 'pr-14' : ''}`}
                  {...register(`${path}.${field}`, {
                    shouldUnregister: true,
                    // The one error of the result moves between its fields.
                    deps: fields
                      .filter((other) => other !== field)
                      .map((other) => `${path}.${other}` as const),
                  })}
                />
                {unit && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-muted"
                  >
                    {unit}
                  </span>
                )}
              </div>
              <FieldError id={`${id}-${field}-error`} message={message} />
            </div>
          );
        })}
      </div>
      {/* A Max has no Rx/Scaled (Q-T). */}
      <div className="md:w-64" hidden={wod.scoring === 'max'}>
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
