import { useId, useState } from 'react';
import { useFormContext, useFormState, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import type { WOD } from '../../api/hooks/useChallenges';
import { formatStopwatch } from '../../domain/format/duration';
import type { ActivityCreateInput } from '../../domain/schemas/activity';
import { setTimesTotal } from '../../domain/schemas/score';
import { FieldError } from '../challenges/create/FieldError';
import { inputClass } from '../challenges/create/fields';
import { spokenDuration } from './wodResultValue';

/**
 * The result of a For Time with a start interval (`set_times`, README
 * backend §2.5, Q-AG): a time per set, in minutes and seconds, their sum
 * below; a box for sets not all finished in time, then left empty. The sum
 * is told to screen readers when a field is left, not at each digit.
 */
export function SetTimesFields({ wod }: { wod: WOD }) {
  const { t } = useTranslation();
  const id = useId();
  const path = `wod_results.${wod.id}` as const;
  const { register } = useFormContext<ActivityCreateInput>();
  const errors = useFormState<ActivityCreateInput>({ name: path }).errors.wod_results?.[wod.id];
  const [sets, notFinished] = useWatch<
    ActivityCreateInput,
    [`${typeof path}.sets`, `${typeof path}.not_finished`]
  >({ name: [`${path}.sets`, `${path}.not_finished`] });
  const total = setTimesTotal(wod, sets ?? []);
  // Once some sets may stay empty, the sets finished; else the sets typed so far.
  const label = notFinished
    ? t('sessionWods.setTimes.done', { count: total.done, sets: total.count })
    : total.done === total.count
      ? t('sessionWods.setTimes.total')
      : t('sessionWods.setTimes.partialTotal', { done: total.done, count: total.count });
  const [announced, setAnnounced] = useState('');
  return (
    <div
      className="mt-4 flex flex-col gap-3 border-t border-border pt-4"
      onBlur={() => setAnnounced(`${label}, ${spokenDuration(total.seconds, t)}`)}
    >
      <label className="flex min-h-11 cursor-pointer items-center gap-3">
        <input
          type="checkbox"
          className="size-5 flex-none accent-accent"
          {...register(`${path}.not_finished`, { shouldUnregister: true })}
        />
        {t('sessionWods.setTimes.notFinished')}
      </label>
      {notFinished && <p className="text-sm text-muted">{t('sessionWods.setTimes.leaveEmpty')}</p>}
      {Array.from({ length: total.count }, (_set, index) => {
        const number = index + 1;
        const message = errors?.sets?.[index]?.minutes?.message;
        const errorId = `${id}-${index}-error`;
        // Its unit sits in the field.
        const field = (part: 'minutes' | 'seconds') => (
          <div className="relative min-w-24 flex-1">
            <input
              aria-label={t(`sessionWods.setTimes.${part}`, { number })}
              inputMode="numeric"
              autoComplete="off"
              aria-invalid={message ? true : undefined}
              aria-describedby={message ? errorId : undefined}
              className={`${inputClass} h-13 w-full pr-12`}
              {...register(`${path}.sets.${index}.${part}`, { shouldUnregister: true })}
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-muted"
            >
              {t(`sessionWods.setTimes.unit.${part}`)}
            </span>
          </div>
        );
        return (
          <div key={number}>
            <div
              role="group"
              aria-labelledby={`${id}-${index}`}
              // One under the other when the text is enlarged.
              className="flex flex-wrap items-center gap-3"
            >
              <span id={`${id}-${index}`} className="min-w-16 flex-none font-semibold">
                {t('sessionWods.setTimes.set', { number })}
              </span>
              {field('minutes')}
              {field('seconds')}
            </div>
            <FieldError id={errorId} message={message} />
          </div>
        );
      })}
      <p className="flex items-baseline justify-between border-t border-border pt-3">
        <span className="font-semibold">{label}</span>
        <span className="text-2xl font-bold tabular-nums">{formatStopwatch(total.seconds)}</span>
      </p>
      {notFinished && (
        <p className="-mt-2 text-sm text-muted">
          {t('sessionWods.setTimes.behind', { sets: total.count })}
        </p>
      )}
      <p className="sr-only" aria-live="polite">
        {announced}
      </p>
    </div>
  );
}
