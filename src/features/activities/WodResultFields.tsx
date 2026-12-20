import { Info } from 'lucide-react';
import { useId } from 'react';
import { useController, useFormContext, useFormState, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import type { WOD } from '../../api/hooks/useChallenges';
import { Segmented } from '../../components/Segmented';
import type { ActivityCreateInput } from '../../domain/schemas/activity';
import { FieldError } from '../challenges/create/FieldError';
import { inputClass } from '../challenges/create/fields';
import type { Division } from '../../domain/schemas/profile';
import {
  differsByDivision,
  exerciseAt,
  formatMenWomen,
  forTimeReps,
  isMaxReps,
  roundReps,
} from '../../domain/wodExercises';
import { WodDetails } from '../challenges/program/WodDetails';
import { SetTimesFields } from './SetTimesFields';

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
 * A typed WOD chosen for a session (README backend §2.3, Q-C), under its
 * box, out of its label: Rx or Scaled (Scaled at first), none for a Max
 * (Q-T), above the card « affiche » of the program without its day and
 * title, which it changes: its type, what sets it, its exercises as done at
 * that level with the values of `division`, both without one (Q-AD, Q-AE),
 * the division said when they differ; its texts read only; then the text
 * that explains it (its variant's for an EMOM or a Tabata) and the fields
 * of its result by its scoring, each named by its variant or type.
 * `forAdmin` speaks of the account's profile, not of the reader's.
 */
export function WodResultFields({
  wod,
  division,
  forAdmin,
}: {
  wod: WOD;
  division: Division | null | undefined;
  forAdmin: boolean;
}) {
  const { t } = useTranslation();
  const typeId = useId();
  const kind = wod.variant ? `variant.${wod.variant}` : `format.${wod.format}`;
  const rx = useController<ActivityCreateInput, `wod_results.${string}.rx`>({
    name: `wod_results.${wod.id}.rx`,
    defaultValue: false,
    shouldUnregister: true,
  });
  // A Max is done as written: no Scaled (Q-T), its `rx` left false as sent before.
  const level = rx.field.value || wod.scoring === 'max' ? 'rx' : 'scaled';
  const atLevel = (shown: Division | null | undefined) =>
    wod.parts.map((part) => ({
      ...part,
      exercises: part.exercises.map((exercise) => exerciseAt(exercise, level, shown)),
    }));
  const parts = atLevel(division);
  return (
    <div className="px-4 pb-4">
      <div className="mb-3 md:w-64" hidden={wod.scoring === 'max'}>
        <Segmented
          legend={t('sessionWods.resultLevel')}
          options={LEVELS}
          selected={level}
          onSelect={(chosen) => rx.field.onChange(chosen === 'rx')}
          label={(shown) => t(`sessionWods.${shown}`)}
          hideLegend
        />
      </div>
      {division && differsByDivision(atLevel(null)) && (
        <p className="text-sm text-muted">
          {t(`sessionWods.divisionValues.${forAdmin ? 'account' : 'mine'}.${division}`)}
        </p>
      )}
      {/* The card « affiche », its title in the label of the choice. */}
      <WodDetails wod={{ ...wod, title: null, parts }} level={4} settingsId={typeId} />
      <p className="mt-4 flex gap-2 rounded-row bg-segment p-3 text-sm">
        <Info aria-hidden="true" size={18} className="mt-0.5 flex-none" />
        {t(wod.scoring === 'set_times' ? 'sessionWods.setTimes.text' : `wodForm.${kind}.text`)}
      </p>
      {wod.scoring === 'set_times' ? (
        <SetTimesFields wod={wod} />
      ) : (
        <ResultEntry wod={wod} parts={parts} typeId={typeId} />
      )}
    </div>
  );
}

/**
 * The fields of the result of `wod`, each named by its variant or type, and
 * Rx or Scaled. A For Time with a cap can be « not finished »: its reps done
 * are typed instead of its time; the box refers to the line `typeId`, which
 * gives the cap. Hints help count from `parts`, as done (Q-AD), never
 * bounding the entry: the reps of a round of an AMRAP and the part they
 * count in, the reps of a whole For Time not finished; an AMRAP of a single
 * exercise without a quantity takes its reps only, sent with 0 round.
 */
function ResultEntry({ wod, parts, typeId }: { wod: WOD; parts: WOD['parts']; typeId: string }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? 'fr';
  const id = useId();
  const path = `wod_results.${wod.id}` as const;
  const { register } = useFormContext<ActivityCreateInput>();
  const errors = useFormState<ActivityCreateInput>({ name: path }).errors.wod_results?.[wod.id];
  const capped = wod.scoring === 'time' && wod.time_cap_seconds !== null;
  const atCap = useWatch<ActivityCreateInput, `${typeof path}.not_finished`>({
    name: `${path}.not_finished`,
  });
  const counted = wod.format === 'amrap' ? parts.at(-1)?.exercises : undefined;
  const maxReps = counted !== undefined && isMaxReps(wod.format, counted);
  const fields: ResultField[] = maxReps
    ? ['reps']
    : resultFields(wod.scoring, capped && atCap === true);
  const unit = wod.max_unit && t(`wodForm.maxUnit.${wod.max_unit}.name`);
  const total = capped && atCap === true ? forTimeReps(parts) : undefined;
  const suffix =
    unit || (total && t('sessionWods.count.outOf', { total: formatMenWomen(total, locale) }));
  const round = counted && !maxReps ? roundReps(counted) : undefined;
  const hint = [
    counted &&
      !maxReps &&
      parts.length > 1 &&
      t('sessionWods.count.part', { number: parts.length }),
    round &&
      t(
        counted?.some(({ unit: exerciseUnit }) => exerciseUnit === 'calories')
          ? 'sessionWods.count.roundCalories'
          : 'sessionWods.count.round',
        { count: round.men, reps: formatMenWomen(round, locale) },
      ),
  ]
    .filter(Boolean)
    .join(' ');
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
                {t(
                  maxReps
                    ? 'sessionWods.result.amrap.maxReps'
                    : `sessionWods.result.${wod.variant ?? wod.format}.${field}`,
                )}
                {suffix && (
                  <>
                    {' '}
                    <span className="sr-only">({suffix})</span>
                  </>
                )}
              </label>
              {/* The unit of a Max, or the reps of a For Time not finished, sits in its field. */}
              <div className="relative">
                <input
                  id={`${id}-${field}`}
                  inputMode={unit ? 'decimal' : 'numeric'}
                  autoComplete="off"
                  aria-invalid={message ? true : undefined}
                  aria-describedby={
                    [message && `${id}-${field}-error`, hint && `${id}-hint`]
                      .filter(Boolean)
                      .join(' ') || undefined
                  }
                  className={`${inputClass} h-13 w-full ${unit ? 'pr-14' : total ? 'pr-32' : ''}`}
                  {...register(`${path}.${field}`, {
                    shouldUnregister: true,
                    // The one error of the result moves between its fields.
                    deps: fields
                      .filter((other) => other !== field)
                      .map((other) => `${path}.${other}` as const),
                  })}
                />
                {suffix && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-muted"
                  >
                    {suffix}
                  </span>
                )}
              </div>
              <FieldError id={`${id}-${field}-error`} message={message} />
            </div>
          );
        })}
      </div>
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}
