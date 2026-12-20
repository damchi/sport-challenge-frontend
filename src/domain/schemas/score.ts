import { z } from 'zod';
import type { components } from '../../api/generated/schema';
import { durationPart } from './activity';
import { timeSeconds } from './wod';

// Entry rules of a typed WOD's result (WODResultCreate in the contract),
// README backend §2.5. The form holds text, as typed; the schema gives the
// request. Error messages are translation keys, so the schema stays free of
// any language.

const MAX_COUNT = 10_000;
// A Max as typed: a point or a comma, one decimal at most (a load to 0.5).
const MAX_VALUE = /^\d+(?:[.,]\d)?$/;

/** A typed WOD (README backend §2.3, Q-C), as far as its result goes. */
export interface ResultWod {
  id: string;
  scoring: components['schemas']['WODScoring'];
  variant: string | null;
  duration_seconds: number | null;
  time_cap_seconds: number | null;
  max_unit: 'kg' | 'lbs' | 'cm' | 'in' | null;
  /** A set starts every so many seconds: the longest time of a set (Q-AG). */
  start_interval_seconds: number | null;
  /** Its parts: the sets of a `set_times` WOD are the rounds of its one part. */
  parts: readonly { rounds?: number }[];
}

/** The time of each set of a `set_times` result, as typed. */
export const typedSets = z.array(
  z.object({ minutes: z.string(), seconds: z.string() }).partial().optional(),
);

type TypedSet = NonNullable<z.infer<typeof typedSets>[number]>;

// Each set's time typed for a `set_times` WOD, one per set: null when empty,
// undefined when it does not read as 1 s to the start interval.
function setTimes(wod: ResultWod, sets: readonly (TypedSet | undefined)[]) {
  const interval = wod.start_interval_seconds ?? 0;
  return Array.from({ length: wod.parts[0]?.rounds ?? 1 }, (_set, index) => {
    const time = timeSeconds(sets[index]?.minutes ?? '', sets[index]?.seconds ?? '');
    return time === null || (time !== undefined && time <= interval) ? time : undefined;
  });
}

/**
 * The sets typed so far of a `set_times` WOD (README backend §2.5, Q-AG):
 * the sum of those that read as a time, and how many they are of its sets.
 */
export function setTimesTotal(wod: ResultWod, sets: readonly (TypedSet | undefined)[]) {
  const times = setTimes(wod, sets);
  const done = times.filter((time) => typeof time === 'number');
  return {
    seconds: done.reduce((sum, time) => sum + time, 0),
    done: done.length,
    count: times.length,
  };
}

/**
 * The value of a Max in `unit` (README §2, Q-O, Q-AD): a load in kg or lbs
 * from 0.5 to 1,000 to the 0.5, a height in cm from 1 to 500, whole, or in
 * inches from 0.5 to 200 to the 0.5.
 */
function maxValue(value: string, unit: ResultWod['max_unit']): number | undefined {
  const text = value.trim();
  if (!MAX_VALUE.test(text)) return undefined;
  const number = Number(text.replace(',', '.'));
  if (unit === 'cm')
    return Number.isInteger(number) && number >= 1 && number <= 500 ? number : undefined;
  const max = unit === 'in' ? 200 : 1000;
  return Number.isInteger(number * 2) && number >= 0.5 && number <= max ? number : undefined;
}

/**
 * Result of a typed WOD (WODResultCreate in the contract): the fields of its
 * scoring, and Rx (Scaled without a choice). README backend §2.5, Q-D, Q-I:
 * - `time`, minutes and seconds, at most the time cap of a For Time (equal
 *   to it, the WOD is finished) or the duration of an EMOM Cumulative time;
 *   with a cap only, `not_finished` gives the reps done at the cap instead;
 * - `rounds_reps`, rounds and reps, an empty field counting as 0; the
 *   rounds of an EMOM Death by, its minutes done, at most its minutes;
 * - `reps`, reps; 0 is a result;
 * - `max`, a value in the WOD's unit, without Rx/Scaled (Q-T);
 * - `set_times`, a time per set, 1 s to the start interval (equal to it,
 *   the set is finished, Q-AG); an empty set is refused, unless
 *   `not_finished` says some were not finished in time: it is then null.
 * Nothing typed, the WOD has no result: undefined (but no set finished, the box checked).
 */
export function wodResultSchema(wod: ResultWod) {
  return z
    .object({
      // Gone, and so absent, when the fields of another scoring are shown.
      minutes: z.string().default(''),
      seconds: z.string().default(''),
      not_finished: z.boolean().default(false),
      rounds: z.string().default(''),
      reps: z.string().default(''),
      value: z.string().default(''),
      sets: typedSets.default([]),
      rx: z.boolean().default(false),
    })
    .transform(({ minutes, seconds, not_finished, rounds, reps, value, sets, rx }, context) => {
      const refuse = (field: 'minutes' | 'rounds' | 'reps' | 'value', message: string) => {
        context.addIssue({ code: 'custom', path: [field], message });
        return z.NEVER;
      };
      const result = <Values extends object>(values: Values) => ({ wod_id: wod.id, rx, ...values });
      if (wod.scoring === 'set_times') {
        const times = setTimes(wod, sets);
        // No set finished is a result too, once the box says so (Q-AG).
        if (!not_finished && times.every((time) => time === null)) return undefined;
        const refused = times.flatMap((time, index) => {
          if (time === null && not_finished) return [];
          if (time === null) return [{ index, message: 'wodResult.setTime.required' }];
          return time === undefined ? [{ index, message: 'wodResult.setTime.range' }] : [];
        });
        // Each refused set on its own field.
        refused.forEach(({ index, message }) =>
          context.addIssue({ code: 'custom', path: ['sets', index, 'minutes'], message }),
        );
        return refused.length > 0
          ? z.NEVER
          : result({ set_times: times.map((time) => time ?? null) });
      }
      if (wod.scoring === 'max') {
        if (value.trim() === '') return undefined;
        const max = maxValue(value, wod.max_unit);
        if (max !== undefined) return { wod_id: wod.id, max_value: max };
        return refuse(
          'value',
          wod.max_unit === 'cm'
            ? 'wodResult.max.height'
            : wod.max_unit === 'in'
              ? 'wodResult.max.inches'
              : 'wodResult.max.load',
        );
      }
      const cap = wod.time_cap_seconds;
      if (wod.scoring === 'time' && not_finished && cap !== null) {
        // Required: the reps done replace the time.
        const count = reps.trim() === '' ? undefined : durationPart(reps, MAX_COUNT);
        return count === undefined ? refuse('reps', 'wodResult.reps') : result({ reps: count });
      }
      if (wod.scoring === 'time') {
        const time = timeSeconds(minutes, seconds);
        if (time === null) return undefined;
        const limit = cap ?? wod.duration_seconds;
        if (time !== undefined && (limit === null || time <= limit)) {
          return result({ time_seconds: time });
        }
        // The time's one error goes on its first field.
        if (limit === null) return refuse('minutes', 'wodResult.time.range');
        return refuse('minutes', cap === null ? 'wodResult.time.duration' : 'wodResult.time.cap');
      }
      if (wod.scoring === 'reps') {
        if (reps.trim() === '') return undefined;
        const count = durationPart(reps, MAX_COUNT);
        return count === undefined ? refuse('reps', 'wodResult.reps') : result({ reps: count });
      }
      if (rounds.trim() === '' && reps.trim() === '') return undefined;
      const emomMinutes =
        wod.variant === 'death_by' && wod.duration_seconds !== null
          ? Math.floor(wod.duration_seconds / 60)
          : undefined;
      const fullRounds = durationPart(rounds, emomMinutes ?? MAX_COUNT);
      const lastReps = durationPart(reps, MAX_COUNT);
      // On the field to correct: the rounds, unless only the reps are wrong.
      if (fullRounds === undefined) {
        return refuse(
          'rounds',
          emomMinutes === undefined ? 'wodResult.rounds' : 'wodResult.minutes',
        );
      }
      if (lastReps === undefined) return refuse('reps', 'wodResult.reps');
      return result({ rounds: fullRounds, reps: lastReps });
    });
}
