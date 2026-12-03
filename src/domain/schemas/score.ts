import { z } from 'zod';
import { durationPart } from './activity';
import { timeSeconds } from './wod';

// Entry rules of a WOD score (ScoreCreate in the contract), README backend §2.3
// and §2.5. The form holds text, as typed; the schema gives the request.
// Error messages are translation keys, so the schema stays free of any language.

/** A part of a WOD scored by one value, as far as its score goes. */
export interface OneValuePart {
  id: string;
  score_type: 'reps' | 'calories' | 'load' | 'height_distance';
  load_unit: 'kg' | 'lbs' | null;
}

const MAX_COUNT = 10_000;
const MAX_METERS = 10_000;
const MAX_KILOS = 500;
// 500 kg too: the server keeps a load in grams, whatever the unit of the part.
const MAX_POUNDS = 1102.31;

const WHOLE = /^\d+$/;
// With a point or a comma. No more decimals than the API gives back, or a
// score sent again as recorded would change.
const TWO_DECIMALS = /^\d+(?:[.,]\d{1,2})?$/;
const THREE_DECIMALS = /^\d+(?:[.,]\d{1,3})?$/;

// How the value of a part is typed, above 0 and `max` at most, and sent.
function valueRule({ score_type, load_unit }: OneValuePart) {
  switch (score_type) {
    case 'reps':
      return {
        request: (reps: number) => ({ reps }),
        format: WHOLE,
        max: MAX_COUNT,
        message: 'wodScore.reps',
      };
    case 'calories':
      return {
        request: (calories: number) => ({ calories }),
        format: WHOLE,
        max: MAX_COUNT,
        message: 'wodScore.calories',
      };
    case 'load': {
      const request = (load: number) => ({ load });
      // A load always has its unit in the contract: kg or lbs.
      return load_unit === 'lbs'
        ? { request, format: TWO_DECIMALS, max: MAX_POUNDS, message: 'wodScore.load.lbs' }
        : { request, format: THREE_DECIMALS, max: MAX_KILOS, message: 'wodScore.load.kg' };
    }
    case 'height_distance':
      return {
        request: (meters: number) => ({ height_distance_meters: meters }),
        format: TWO_DECIMALS,
        max: MAX_METERS,
        message: 'wodScore.heightDistance',
      };
  }
}

/**
 * Score of `part`: its value as typed, and Rx (Scaled without a choice). Left
 * empty, the part has no score: undefined.
 */
export function wodScoreSchema(part: OneValuePart) {
  const { request, format, max, message } = valueRule(part);
  const read = (text: string) => Number(text.replace(',', '.'));
  return z
    .object({
      value: z
        .string()
        .trim()
        .refine(
          (text) => text === '' || (format.test(text) && read(text) > 0 && read(text) <= max),
          message,
        ),
      rx: z.boolean().default(false),
    })
    .transform(({ value, rx }) =>
      value === '' ? undefined : { part_id: part.id, rx, ...request(read(value)) },
    );
}

/**
 * Score of a part in time: its minutes and seconds, at most its time cap
 * (equal to it, the part is finished). With a cap only, `not_finished` gives
 * the reps done at the cap instead, then required. Otherwise, without a time,
 * the part has no score: undefined.
 */
export function timeScoreSchema(part: { id: string; time_cap_seconds: number | null }) {
  const cap = part.time_cap_seconds;
  return z
    .object({
      // Gone, and so absent, while the part is not finished at the cap.
      minutes: z.string().default(''),
      seconds: z.string().default(''),
      not_finished: z.boolean().default(false),
      reps: z.string().default(''),
      rx: z.boolean().default(false),
    })
    .transform(({ minutes, seconds, not_finished, reps, rx }, context) => {
      if (not_finished && cap !== null) {
        const count = durationPart(reps, MAX_COUNT);
        if (count) return { part_id: part.id, rx, reps: count };
        context.addIssue({ code: 'custom', path: ['reps'], message: 'wodScore.reps' });
        return z.NEVER;
      }
      const time = timeSeconds(minutes, seconds);
      if (time === null) return undefined;
      if (time !== undefined && (cap === null || time <= cap)) {
        return { part_id: part.id, rx, time_seconds: time };
      }
      // The time's one error goes on its first field.
      const message = cap === null ? 'wodScore.time.range' : 'wodScore.time.cap';
      context.addIssue({ code: 'custom', path: ['minutes'], message });
      return z.NEVER;
    });
}

/**
 * Score of a part in rounds + reps, an empty field counting as 0. Both left
 * empty, the part has no score: undefined.
 */
export function roundsScoreSchema(part: { id: string }) {
  return z
    .object({ rounds: z.string(), reps: z.string(), rx: z.boolean().default(false) })
    .transform(({ rounds, reps, rx }, context) => {
      if (rounds.trim() === '' && reps.trim() === '') return undefined;
      const fullRounds = durationPart(rounds, MAX_COUNT);
      const lastReps = durationPart(reps, MAX_COUNT);
      if (fullRounds !== undefined && lastReps !== undefined && fullRounds + lastReps > 0) {
        return { part_id: part.id, rx, rounds: fullRounds, reps: lastReps };
      }
      // On the field to correct: the rounds, unless only the reps are wrong.
      const path = fullRounds !== undefined && lastReps === undefined ? ['reps'] : ['rounds'];
      context.addIssue({ code: 'custom', path, message: 'wodScore.roundsReps' });
      return z.NEVER;
    });
}
