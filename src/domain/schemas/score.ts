import { z } from 'zod';

// Entry rules of a WOD score of one value (ScoreCreate in the contract), README
// backend §2.5. The form holds text, as typed; the schema gives the request.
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
