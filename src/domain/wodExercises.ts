// What the card of a WOD says of its exercises (README §2, Q-AB to Q-AH),
// as values; the words are the caller's.
import type { Division } from './schemas/profile';
import type { WodScaledEntry } from './schemas/wod';

/** A value for the men, and for the women when it differs (WODQuantity, WODLoad, WODHeight). */
export interface MenWomen {
  men: number;
  women?: number;
}

/** A value in the user's language, the women's after a slash when it differs: « 135/95 », « 22,5 ». */
export function formatMenWomen({ men, women }: MenWomen, locale: string): string {
  const write = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format;
  return women === undefined || women === men ? write(men) : `${write(men)}/${write(women)}`;
}

/**
 * The sets said under the type of a WOD of a single part (Q-AF): their count,
 * and a Max's reps, which its exercise line never shows, even in one set.
 * None for a single set without such reps, nor for several parts, whose
 * headings say theirs.
 */
export function wodSets(
  format: string | undefined,
  parts: readonly { rounds?: number; exercises: readonly { quantity?: MenWomen }[] }[],
): { count: number; reps?: MenWomen } | undefined {
  const [part, ...others] = parts;
  if (!part || others.length > 0) return undefined;
  const count = part.rounds ?? 1;
  const reps = format === 'max' ? part.exercises[0]?.quantity : undefined;
  return count > 1 || reps ? { count, reps } : undefined;
}

/**
 * What heads a part of a WOD of several (Q-AH): done once, its sets, or, for
 * the last part of an AMRAP, rounds until the end.
 */
export type PartHeading =
  { kind: 'once' } | { kind: 'rounds'; count: number } | { kind: 'untilEnd' };

export function partHeading(
  format: string | undefined,
  rounds: number | undefined,
  isLast: boolean,
): PartHeading {
  if (format === 'amrap' && isLast) return { kind: 'untilEnd' };
  return rounds && rounds > 1 ? { kind: 'rounds', count: rounds } : { kind: 'once' };
}

/** An AMRAP of a single exercise without a quantity counts its reps: « Max reps Bar muscle-ups ». */
export function isMaxReps(
  format: string | undefined,
  exercises: readonly { quantity?: MenWomen }[],
): boolean {
  return format === 'amrap' && exercises.length === 1 && !exercises[0]?.quantity;
}

/** An exercise as far as its reps go: its unit (ExerciseUnit) and quantity. */
interface Counted {
  unit: string;
  quantity?: MenWomen;
}

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

/**
 * The reps of `exercises` done once (Q-AD), the women's when they differ:
 * calories count as reps; none with metres or a quantity missing, which no
 * total of reps would say right.
 */
export function roundReps(exercises: readonly Counted[]): MenWomen | undefined {
  const quantities = exercises.flatMap(({ unit, quantity }) =>
    unit !== 'meters' && quantity ? [quantity] : [],
  );
  if (quantities.length === 0 || quantities.length < exercises.length) return undefined;
  return {
    men: sum(quantities.map(({ men }) => men)),
    women: sum(quantities.map(({ men, women }) => women ?? men)),
  };
}

/**
 * The reps of a whole For Time (Q-AD, Q-AF, Q-AH): each part's sets, each
 * exercise at the changing reps of its `reps_scheme` when it has one; none
 * as `roundReps`.
 */
export function forTimeReps(
  parts: readonly { rounds?: number; reps_scheme?: number[]; exercises: readonly Counted[] }[],
): MenWomen | undefined {
  const total = parts.reduce<MenWomen | undefined>(
    (done, { rounds = 1, reps_scheme, exercises }) => {
      const scheme = reps_scheme && { men: sum(reps_scheme) };
      const set = roundReps(
        scheme ? exercises.map((exercise) => ({ ...exercise, quantity: scheme })) : exercises,
      );
      const times = scheme ? 1 : rounds;
      return (
        done &&
        set && {
          men: done.men + set.men * times,
          women: (done.women ?? done.men) + (set.women ?? set.men) * times,
        }
      );
    },
    { men: 0, women: 0 },
  );
  // No part, no total.
  return total?.men ? total : undefined;
}

/** The scaled version of `exercise` counts Max reps unless it gives a quantity (Q-AE). */
export function isScaledMaxReps(
  format: string | undefined,
  exercises: readonly { quantity?: MenWomen }[],
  exercise: { scaled?: { quantity?: MenWomen } },
): boolean {
  return isMaxReps(format, exercises) && !exercise.scaled?.quantity;
}

/**
 * What leads a part in the one-line summary of a WOD (SC-WEB-456): its reps
 * when they change, then, among several parts, its heading but « once », or
 * the sets of a single part; nothing otherwise.
 */
export type SummaryLead =
  Exclude<PartHeading, { kind: 'once' }> | { kind: 'scheme'; scheme: number[] };

export function summaryLead(
  format: string | undefined,
  part: { rounds?: number; reps_scheme?: number[] },
  isLast: boolean,
  several: boolean,
): SummaryLead | undefined {
  if (part.reps_scheme) return { kind: 'scheme', scheme: part.reps_scheme };
  const heading = several
    ? partHeading(format, part.rounds, isLast)
    : partHeading(undefined, part.rounds, false);
  return heading.kind === 'once' ? undefined : heading;
}

/** A value of an exercise with its unit (WODLoad, WODHeight). */
interface Measured extends MenWomen {
  unit: string;
}

/** What an exercise is done as: its own values, or those of its scaled version (WODScaled). */
interface ExerciseValues {
  code?: string;
  name?: string;
  quantity?: MenWomen;
  load?: Measured;
  height?: Measured;
}

/**
 * An exercise as done in Scaled (Q-AE): another exercise, quantity, load or
 * height when given, else its own; undefined without a scaled version.
 */
export function scaledExercise<Exercise extends ExerciseValues & { scaled?: ExerciseValues }>(
  exercise: Exercise,
): Exercise | undefined {
  const { scaled } = exercise;
  if (!scaled) return undefined;
  const replaced = scaled.code !== undefined || scaled.name !== undefined;
  // A load or a height given in Scaled replaces the exercise's measure, whichever it was.
  const measured = scaled.load !== undefined || scaled.height !== undefined;
  return {
    ...exercise,
    code: replaced ? scaled.code : exercise.code,
    name: replaced ? scaled.name : exercise.name,
    quantity: scaled.quantity ?? exercise.quantity,
    load: measured ? scaled.load : exercise.load,
    height: measured ? scaled.height : exercise.height,
  };
}

/**
 * Whether a scaled version asks for a load or a height (Q-AE): the one it came
 * with, else what the exercise that replaces its own takes (`replacing`, as
 * listed), or, for the same exercise, what that one shows (`shown`).
 */
export function scaledAsks(
  measure: 'load' | 'height',
  scaled: { code?: string; name?: string; asks: { load: boolean; height: boolean } } | undefined,
  replacing: { takes_load: boolean; takes_height: boolean } | undefined,
  shown: boolean,
): boolean {
  if (scaled?.asks[measure]) return true;
  const replaced = scaled?.code !== undefined || scaled?.name !== undefined;
  return replaced ? (replacing?.[`takes_${measure}`] ?? false) : shown;
}

/**
 * Whether the base exercise of a scaled version refuses `unit`, the one just
 * chosen (`units`, those that base exercise takes): the version goes back to
 * « Le même », as the server would refuse it.
 */
export function scaledRefusesUnit<Unit extends string>(
  scaled: { code?: string; name?: string } | undefined,
  units: readonly Unit[] | undefined,
  unit: Unit,
): boolean {
  return scaled?.code !== undefined && !units?.includes(unit);
}

/**
 * A scaled version whose exercise changed: the load or the height its box no
 * longer shows (`shown`, what its exercise takes) is emptied, never sent unseen.
 */
export function hiddenEmptied(
  scaled: WodScaledEntry,
  shown: { load: boolean; height: boolean },
): WodScaledEntry {
  const kept = (measure: 'load' | 'height') =>
    scaled.asks[measure] || shown[measure] ? scaled[measure] : { men: '', women: '' };
  return { ...scaled, load: kept('load'), height: kept('height') };
}

/** A value as `division` does it (the women's when given, else the men's); both without one. */
function divisionValue<Value extends MenWomen>(
  value: Value | undefined,
  division: Division | null | undefined,
): Value | undefined {
  if (!value || !division) return value;
  const men = division === 'women' ? (value.women ?? value.men) : value.men;
  return { ...value, men, women: undefined };
}

/**
 * An exercise as a participant does it (Q-AD, Q-AE): at `level`, Scaled
 * taking its scaled version, Rx its own (its scaled version dropped either
 * way), with the values of `division`, both without one.
 */
export function exerciseAt<Exercise extends ExerciseValues & { scaled?: ExerciseValues }>(
  exercise: Exercise,
  level: 'rx' | 'scaled',
  division: Division | null | undefined,
): Exercise {
  const done = (level === 'scaled' && scaledExercise(exercise)) || exercise;
  return {
    ...done,
    scaled: undefined,
    quantity: divisionValue(done.quantity, division),
    load: divisionValue(done.load, division),
    height: divisionValue(done.height, division),
  };
}

/** Whether a value of the WOD's exercises differs between men and women. */
export function differsByDivision(
  parts: readonly { exercises: readonly ExerciseValues[] }[],
): boolean {
  return parts.some(({ exercises }) =>
    exercises.some(({ quantity, load, height }) =>
      [quantity, load, height].some(
        (value) => value?.women !== undefined && value.women !== value.men,
      ),
    ),
  );
}
