import type { TFunction } from 'i18next';
import type { Activity } from '../../api/hooks/useActivities';
import { formatStopwatch, hoursAndMinutes } from '../../domain/format/duration';

export type WodResult = NonNullable<Activity['wod_results']>[number];

/** A value written, and as a screen reader says it when the written form reads badly. */
type ResultValue = { written: string; spoken?: string };

/**
 * The result of a typed WOD by its scoring and variant (README backend
 * §2.3, §2.5): « 12:41 » or « Pas fini · 143 reps » (For Time, the reps
 * entered when not finished at the cap), « 3:12 de travail » (EMOM
 * Cumulative time), « 5 + 25 » (AMRAP), « 37 reps » (AMRAP without a
 * round done), « 9 min + 4 reps » (EMOM Death by,
 * its minutes done in `rounds`), « 86 reps » (EMOM Max reps, Tabata),
 * « 112,5 kg » (Max, in its unit), « 12:48 » or « 3 séries sur 5 · 7:13 »
 * (a time per set, setTimesValue). The API gives the values of its scoring,
 * the others null.
 */
export function wodResultValue(
  // `set_times` optional: the admin journal does not read them yet (SC-WEB-475).
  result: Pick<
    WodResult,
    'scoring' | 'variant' | 'time_seconds' | 'rounds' | 'reps' | 'max_value' | 'max_unit'
  > & { set_times?: WodResult['set_times'] },
  t: TFunction,
): ResultValue {
  if (result.scoring === 'max') {
    // The API always gives both; without them, nothing rather than a guessed « 0 kg ».
    if (result.max_value === null || result.max_unit === null) return { written: '' };
    // Not `unit`: i18next hands the values to Intl.NumberFormat, where it is an option.
    const symbol = t(`wodForm.maxUnit.${result.max_unit}.name`);
    return { written: t('wodResult.value.max', { value: result.max_value, symbol }) };
  }
  if (result.scoring === 'set_times') return setTimesValue(result.set_times ?? [], t);
  const reps = t('wodResult.value.reps', { count: result.reps ?? 0 });
  if (result.scoring === 'reps') return { written: reps };
  if (result.scoring === 'time') {
    if (result.time_seconds === null) {
      return {
        written: t('wodResult.value.notFinished', { reps }),
        spoken: t('wodResult.value.spokenNotFinished', { reps }),
      };
    }
    const time = formatStopwatch(result.time_seconds);
    const spoken = spokenDuration(result.time_seconds, t);
    if (result.variant !== 'cumulative_time') return { written: time, spoken };
    return {
      written: t('wodResult.value.workTime', { time }),
      spoken: t('wodResult.value.workTime', { time: spoken }),
    };
  }
  const rounds = result.rounds ?? 0;
  if (result.variant === 'death_by') {
    return {
      written: t('wodResult.value.minutesReps', { minutes: rounds, reps }),
      spoken: t('wodResult.value.spokenAnd', {
        first: t('activities.spoken.minutes', { count: rounds }),
        second: reps,
      }),
    };
  }
  // No round done, its reps only, whatever the AMRAP: one at the max of reps sends 0 round
  // (SC-WEB-472), and the result does not say which it is.
  if (rounds === 0) return { written: reps };
  return {
    written: t('wodResult.value.roundsReps', { rounds, reps: result.reps ?? 0 }),
    spoken: t('wodResult.value.spokenAnd', {
      first: t('wodResult.value.rounds', { count: rounds }),
      second: reps,
    }),
  };
}

/**
 * A time per set (Q-AG): all finished, their total, « 12:48 »; some, how many
 * and their total, « 3 séries sur 5 · 7:13 »; none, « 0 série sur 5 ».
 * Without its times (a line of the journal written before them), nothing
 * rather than a guessed « 0:00 ».
 */
function setTimesValue(times: readonly (number | null)[], t: TFunction): ResultValue {
  if (times.length === 0) return { written: '' };
  const done = times.filter((time) => time !== null);
  const seconds = done.reduce((sum, time) => sum + time, 0);
  const time = formatStopwatch(seconds);
  const spokenTime = spokenDuration(seconds, t);
  if (done.length === times.length) return { written: time, spoken: spokenTime };
  const counts = { count: done.length, sets: times.length };
  const sets = t('wodResult.value.sets', counts);
  const spokenSets = t('wodResult.value.spokenSets', counts);
  if (done.length === 0) return { written: sets, spoken: spokenSets };
  return {
    written: t('wodResult.value.setsTime', { sets, time }),
    spoken: t('wodResult.value.spokenSetsTime', { sets: spokenSets, time: spokenTime }),
  };
}

/** A time as a screen reader says it: « 11 minutes 42 secondes ». */
export function spokenDuration(totalSeconds: number, t: TFunction): string {
  const { hours, minutes } = hoursAndMinutes(totalSeconds);
  const seconds = totalSeconds % 60;
  return [
    ...(hours > 0 ? [t('activities.spoken.hours', { count: hours })] : []),
    ...(minutes > 0 ? [t('activities.spoken.minutes', { count: minutes })] : []),
    // "0 seconde" rather than nothing for a time under a second.
    ...(seconds > 0 || totalSeconds < 60
      ? [t('activities.spoken.seconds', { count: seconds })]
      : []),
  ].join(' ');
}
