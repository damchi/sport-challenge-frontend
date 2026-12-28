import { z } from 'zod';
import type { components } from '../../api/generated/schema';
import { durationPart } from './activity';
import {
  characterCount,
  hasOnlyAllowedCharacters,
  LINE_BREAKS_AND_TAB,
  visibleCount,
} from './text';

// WOD entry rules of the API contract (WODCreate), README backend §2.5. The
// form holds text, as typed; the schema gives the request. Error messages are
// translation keys, so the schema stays free of any language.

/**
 * The parts of a WOD and their exercises, as the API gives them (WODPart, Q-AB,
 * Q-AH): the form keeps them whole, adding and removing exercises, and sends
 * them back, a change replacing the WOD.
 */
export type WodParts = components['schemas']['WODPart'][];
type WodExercise = WodParts[number]['exercises'][number];
type LoadUnit = NonNullable<WodExercise['load']>['unit'];
type HeightUnit = NonNullable<WodExercise['height']>['unit'];
// A value as typed, for the men and the women (empty: as the men).
type Typed = { men: string; women: string };
/**
 * The scaled version of an exercise as the form holds it (Q-AE): another
 * exercise, by its code or its name, none for « Le même »; its values as
 * typed, empty for « idem », a load and a height in the exercise's units;
 * whether it asks for a load and a height for a value it came with.
 */
export type WodScaledEntry = {
  code?: string;
  name?: string;
  quantity: Typed;
  load: Typed;
  height: Typed;
  asks: { load: boolean; height: boolean };
};
/** A scaled version just added: the same exercise, nothing typed. */
export const NO_SCALED_VALUES: WodScaledEntry = {
  quantity: { men: '', women: '' },
  load: { men: '', women: '' },
  height: { men: '', women: '' },
  asks: { load: false, height: false },
};
/**
 * An exercise as the form holds it: its quantity, load and height as typed
 * (Q-AD), a load in lbs and a height in inches at first; whether its card
 * asks for a load and a height, set once (its list's, or a value it came
 * with), never sent; its scaled version, while its box is open; the rest as
 * the API gives it.
 */
export type WodExerciseEntry = Omit<WodExercise, 'quantity' | 'load' | 'height' | 'scaled'> & {
  quantity: Typed;
  load: Typed & { unit: LoadUnit };
  height: Typed & { unit: HeightUnit };
  asks: { load: boolean; height: boolean };
  scaled?: WodScaledEntry;
};
/**
 * A part as the form holds it: its sets as typed, 1 at first (Q-AF), and
 * whether its reps change at each set, then those typed for each, kept for
 * more sets than shown (a count lowered then raised finds them again).
 */
export type WodPartEntry = Omit<WodParts[number], 'exercises' | 'reps_scheme' | 'rounds'> & {
  exercises: WodExerciseEntry[];
  sets: string;
  repsChange: boolean;
  reps: string[];
};
/** A new part's sets: one, the same reps. */
export const ONE_SET: Readonly<Omit<WodPartEntry, 'exercises'>> = {
  sets: '1',
  repsChange: false,
  reps: [],
};

// The bounds of a value in its unit (WODQuantity, WODLoad, WODHeight), and the
// key of its refusal: a whole number, or one to the 0.5.
type Bounds = { min: number; max: number; step: number; message: string };
const whole = (max: number, message: string): Bounds => ({ min: 1, max, step: 1, message });
const halves = (max: number, message: string): Bounds => ({ min: 0.5, max, step: 0.5, message });
const QUANTITY: Record<WodExercise['unit'], Bounds> = {
  reps: whole(10000, 'wodForm.quantity.range'),
  calories: whole(10000, 'wodForm.quantity.range'),
  meters: whole(100000, 'wodForm.quantity.rangeMeters'),
};
/** The bounds of a load, a Max's result included, as those of a height (`HEIGHT`). */
export const LOAD: Record<LoadUnit, Bounds> = {
  lbs: halves(1000, 'wodForm.load.range'),
  kg: halves(1000, 'wodForm.load.range'),
};
// A part's sets (WODPart.rounds) and the reps of each (reps_scheme).
const SETS = whole(50, 'wodForm.sets.range');
const SET_REPS = whole(10000, 'wodForm.sets.repsRange');
export const HEIGHT: Record<HeightUnit, Bounds> = {
  in: halves(200, 'wodForm.height.rangeIn'),
  cm: whole(500, 'wodForm.height.rangeCm'),
};

/** A new exercise's values: none typed, a load in lbs and a height in inches. */
export const NO_MEASURES = {
  quantity: { men: '', women: '' },
  load: { men: '', women: '', unit: 'lbs' },
  height: { men: '', women: '', unit: 'in' },
} as const satisfies Omit<WodExerciseEntry, 'unit' | 'asks'>;

// A value as typed, a point or a comma before its one decimal (none for a
// whole value, so « 1,000 » is no thousand read as 1): null left empty,
// undefined out of its bounds.
function typedValue(text: string, { min, max, step }: Bounds): number | null | undefined {
  const trimmed = text.trim().replace(',', '.');
  if (trimmed === '') return null;
  const value = Number(trimmed);
  return (step < 1 ? /^\d+(\.\d)?$/ : /^\d+$/).test(trimmed) &&
    value >= min &&
    value <= max &&
    Number.isInteger(value / step)
    ? value
    : undefined;
}

// A Max's reps as checked, the men's only: the form shows no other (WodSeriesSettings).
const menOnly = ({ men }: Typed): Typed => ({ men, women: '' });

// The men's and women's values typed, the women's only when given (Q-AD).
function typedPair(typed: Typed, bounds: Bounds) {
  const men = typedValue(typed.men, bounds);
  const women = typedValue(typed.women, bounds);
  return men ? (women ? { men, women } : { men }) : undefined;
}

/** A For Time or an AMRAP may have several parts (Q-AH). */
export const takesParts = (format: unknown) => format === 'for_time' || format === 'amrap';

/**
 * The parts of `format`: all of them in a For Time or an AMRAP, else the
 * first only, the others kept to come back with a type that takes them.
 */
export const shownParts = <Part>(parts: Part[], format: unknown) =>
  takesParts(format) ? parts : parts.slice(0, 1);

/**
 * Whether the sets of a part are typed (Q-AF): in a For Time and a Max, and
 * in each part of an AMRAP but the last, which repeats until the end.
 */
const typesSets = (format: unknown, index: number, count: number) =>
  format === 'for_time' || format === 'max' || (format === 'amrap' && index < count - 1);

/**
 * The parts sent, each value once valid: the women's only when given, empty
 * meaning as the men (Q-AD); no quantity in a part whose reps change at each
 * set (its `reps_scheme`), which takes none, and no load nor height in a
 * Max, whose result is one.
 */
export function partsRequest(parts: WodPartEntry[], format: unknown): WodParts {
  // A part with no exercise yet (its sets set first) is not sent: the last
  // one sent is an AMRAP's last.
  const sent = shownParts(parts, format).filter(({ exercises }) => exercises.length > 0);
  return sent.map(({ exercises, sets, repsChange, reps, ...part }, index) => {
    const rounds = typesSets(format, index, sent.length) ? typedSets(sets) : undefined;
    const scheme = repsScheme(format, { sets, repsChange, reps });
    return {
      ...part,
      ...(rounds && rounds > 1 && { rounds }),
      ...(scheme && { reps_scheme: scheme }),
      exercises: wodExercises(exercises, format, scheme !== undefined),
    };
  });
}

// The values of an exercise the server names in a refusal, its scaled version's too.
const REFUSED_VALUES = [
  'quantity',
  'load',
  'height',
  'scaled.quantity',
  'scaled.load',
  'scaled.height',
] as const;

/**
 * The field of the form a refusal of the server in `parts` is
 * (parts.<i>.exercises.<j>.<field>, parts.<i>.rounds…), <i> counting the
 * parts sent (partsRequest): a value of an exercise, the men's; the sets or
 * the reps of each set, the sets. Undefined for the rest (an exercise or a
 * unit refused, a part without exercise), said under the exercises.
 */
export function refusedPartField(field: string, parts: WodPartEntry[], format: unknown) {
  const [root, sent, ...rest] = field.split('.');
  if (root !== 'parts') return undefined;
  const partIndex = shownParts(parts, format).flatMap(({ exercises }, index) =>
    exercises.length > 0 ? [index] : [],
  )[Number(sent)];
  if (partIndex === undefined) return undefined;
  if (rest[0] === 'rounds' || rest[0] === 'reps_scheme') return `parts.${partIndex}.sets` as const;
  const [exercises, index, ...name] = rest;
  const exerciseIndex = Number(index);
  const value = REFUSED_VALUES.find((candidate) => candidate === name.join('.'));
  return exercises === 'exercises' && value && parts[partIndex]?.exercises[exerciseIndex]
    ? (`parts.${partIndex}.exercises.${exerciseIndex}.${value}.men` as const)
    : undefined;
}

/** A part's sets as typed: null left empty, undefined out of 1 to 50. */
export const typedSets = (sets: string) => typedValue(sets, SETS);

/**
 * The reps of each set of a For Time's part whose reps change, of 2 sets or
 * more (Q-AF), each as typed, a value not valid as undefined; undefined when
 * they do not change.
 */
export function changingReps(
  format: unknown,
  { sets, repsChange, reps }: Pick<WodPartEntry, 'sets' | 'repsChange' | 'reps'>,
): (number | null | undefined)[] | undefined {
  const count = typedSets(sets);
  if (format !== 'for_time' || !repsChange || !count || count < 2) return undefined;
  return Array.from({ length: count }, (_, index) => typedValue(reps[index] ?? '', SET_REPS));
}

// The reps_scheme sent: each set's reps once all are valid.
function repsScheme(format: unknown, part: Pick<WodPartEntry, 'sets' | 'repsChange' | 'reps'>) {
  const reps = changingReps(format, part);
  return reps?.every((value) => typeof value === 'number') ? (reps as number[]) : undefined;
}

// The exercises of a part sent: no quantity when its reps change at each set.
function wodExercises(exercises: WodExerciseEntry[], format: unknown, repsChange: boolean) {
  // `asks` is the form's own, never sent.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  return exercises.map(({ quantity, load, height, asks, scaled, ...exercise }) => {
    const measured = format !== 'max';
    // A Max's women's reps, never shown, go back as read when valid.
    const typedQuantity = repsChange ? undefined : typedPair(quantity, QUANTITY[exercise.unit]);
    const typedLoad = measured ? typedPair(load, LOAD[load.unit]) : undefined;
    const typedHeight = measured ? typedPair(height, HEIGHT[height.unit]) : undefined;
    // None in a Max (Q-AE), its box hidden.
    const typedScaled =
      measured &&
      scaled &&
      scaledRequest(scaled, exercise.unit, load.unit, height.unit, repsChange);
    return {
      ...exercise,
      ...(typedQuantity && { quantity: typedQuantity }),
      ...(typedLoad && { load: { ...typedLoad, unit: load.unit } }),
      ...(typedHeight && { height: { ...typedHeight, unit: height.unit } }),
      ...(typedScaled && { scaled: typedScaled }),
    };
  });
}

/**
 * The scaled version sent (Q-AE): only what changes, its exercise when
 * another and each value once valid, in the exercise's units; none when
 * nothing changes, its box left empty.
 */
function scaledRequest(
  { code, name, quantity, load, height }: WodScaledEntry,
  unit: WodExerciseEntry['unit'],
  loadUnit: LoadUnit,
  heightUnit: HeightUnit,
  repsChange: boolean,
) {
  const typedQuantity = repsChange ? undefined : typedPair(quantity, QUANTITY[unit]);
  const typedLoad = typedPair(load, LOAD[loadUnit]);
  const typedHeight = typedPair(height, HEIGHT[heightUnit]);
  const sent = {
    // Another exercise is one or the other (`identify`), the code first.
    ...(code !== undefined ? { code } : name !== undefined && { name }),
    ...(typedQuantity && { quantity: typedQuantity }),
    ...(typedLoad && { load: { ...typedLoad, unit: loadUnit } }),
    ...(typedHeight && { height: { ...typedHeight, unit: heightUnit } }),
  };
  return Object.keys(sent).length > 0 ? sent : undefined;
}

/**
 * The values refused (Q-AD), as the server bounds them. A quantity is
 * required in a For Time and in a part of an AMRAP of 2 exercises or more
 * (the server counts by part), never in a part whose reps change at each set
 * (its `reps_scheme`, its fields hidden); a load and a height, never, and
 * none in a Max (its fields hidden). The women's value needs the men's.
 */
function measureRefusals(format: unknown, parts: WodPartEntry[]) {
  return shownParts(parts, format).flatMap((part, partIndex) =>
    part.exercises.flatMap((exercise, index) => {
      const required = format === 'for_time' || (format === 'amrap' && part.exercises.length >= 2);
      const measures = [
        ...(changingReps(format, part)
          ? []
          : [
              {
                name: 'quantity' as const,
                typed: format === 'max' ? menOnly(exercise.quantity) : exercise.quantity,
                bounds: QUANTITY[exercise.unit],
                required,
              },
            ]),
        ...(format === 'max'
          ? []
          : [
              {
                name: 'load' as const,
                typed: exercise.load,
                bounds: LOAD[exercise.load.unit],
                required: false,
              },
              {
                name: 'height' as const,
                typed: exercise.height,
                bounds: HEIGHT[exercise.height.unit],
                required: false,
              },
            ]),
      ];
      // Its scaled version's, all optional, in the exercise's units (Q-AE).
      const scaled = exercise.scaled;
      const scaledMeasures =
        format === 'max' || !scaled
          ? []
          : measures.map(({ name, bounds }) => ({
              name: `scaled.${name}`,
              typed: scaled[name],
              bounds,
              required: false,
            }));
      return [...measures, ...scaledMeasures].flatMap(
        ({ name, typed, bounds, required: asked }) => {
          const path = ['parts', partIndex, 'exercises', index, ...name.split('.')];
          const men = typedValue(typed.men, bounds);
          const women = typedValue(typed.women, bounds);
          const { message } = bounds;
          return [
            ...(men === undefined || (men === null && (asked || women !== null))
              ? [{ path: [...path, 'men'], message }]
              : []),
            ...(women === undefined ? [{ path: [...path, 'women'], message }] : []),
          ];
        },
      );
    }),
  );
}

/**
 * The sets refused of each part whose sets are typed (Q-AF): 1 to 50, and
 * once a For Time's reps change, those of each set.
 */
function setsRefusals(format: unknown, parts: WodPartEntry[]) {
  const shown = shownParts(parts, format);
  return shown.flatMap((part, partIndex) => {
    if (!typesSets(format, partIndex, shown.length)) return [];
    const sets = typedSets(part.sets);
    return [
      // Optional in a Max (Q-AF): empty, one set.
      ...(sets || (format === 'max' && sets === null)
        ? []
        : [{ path: ['parts', partIndex, 'sets'], message: SETS.message }]),
      ...(changingReps(format, part) ?? []).flatMap((value, index) =>
        typeof value === 'number'
          ? []
          : [{ path: ['parts', partIndex, 'reps', index], message: SET_REPS.message }],
      ),
    ];
  });
}

// A value read back as the form shows it, none as empty.
const text = (value: number | undefined) => (value === undefined ? '' : String(value));
const typedText = (value: { men: number; women?: number } | undefined): Typed => ({
  men: text(value?.men),
  women: text(value?.women),
});

/** The parts of a WOD as the form holds them, each value as text. */
function partEntries(parts: WodParts): WodPartEntry[] {
  return parts.map(({ exercises, reps_scheme: scheme, rounds, ...part }) => ({
    ...part,
    sets: String(rounds ?? 1),
    repsChange: scheme !== undefined,
    reps: (scheme ?? []).map(String),
    exercises: exercises.map(({ quantity, load, height, scaled, ...exercise }) => ({
      ...exercise,
      quantity: typedText(quantity),
      // A unit only its scaled version gives is the exercise's (one unit for both).
      load: { ...typedText(load), unit: load?.unit ?? scaled?.load?.unit ?? 'lbs' },
      height: { ...typedText(height), unit: height?.unit ?? scaled?.height?.unit ?? 'in' },
      asks: { load: load !== undefined, height: height !== undefined },
      ...(scaled && {
        scaled: {
          ...(scaled.code !== undefined && { code: scaled.code }),
          ...(scaled.name !== undefined && { name: scaled.name }),
          quantity: typedText(scaled.quantity),
          load: typedText(scaled.load),
          height: typedText(scaled.height),
          asks: { load: scaled.load !== undefined, height: scaled.height !== undefined },
        },
      }),
    })),
  }));
}

// The format of the WOD, for all of it (README backend §2.3, Q-A).
export const WOD_FORMATS = ['amrap', 'for_time', 'emom', 'tabata', 'max'] as const;
type WodFormat = (typeof WOD_FORMATS)[number];
// The variants of an EMOM and of a Tabata (README backend §2.5, Q-B), a
// Tabata's first its default.
export const EMOM_VARIANTS = ['max_reps', 'death_by', 'cumulative_time'] as const;
export const TABATA_VARIANTS = ['total', 'lowest_interval'] as const;
// The unit of a Max (README backend §2.5, Q-O, Q-AD): a load in lbs or kg, a
// height in inches or cm.
export const MAX_UNITS = ['lbs', 'kg', 'in', 'cm'] as const;
export type MaxUnit = (typeof MAX_UNITS)[number];

/**
 * The units a Max offers for its exercise (Q-AD): a load's when it takes one,
 * a height's when it takes one, all four when it takes neither.
 */
export function maxUnits(takes: { load: boolean; height: boolean }): readonly MaxUnit[] {
  if (takes.load) return ['lbs', 'kg'];
  return takes.height ? ['in', 'cm'] : MAX_UNITS;
}
type WodVariant = (typeof EMOM_VARIANTS)[number] | (typeof TABATA_VARIANTS)[number];

const TITLE_MAX_LENGTH = 80;
const COACH_NOTE_MAX_LENGTH = 500;
const MAX_TIME_MINUTES = 240;
// The time given of an AMRAP (Q-I) or a Max (Q-Y): 1 min at least.
const MIN_DURATION_SECONDS = 60;
// A set starts every so many seconds (WODStartInterval, Q-AF).
const MIN_INTERVAL_SECONDS = 10;
const MAX_INTERVAL_SECONDS = 3600;

// Empty, the WOD has no title: it is named by its format and day (Q-AB).
const title = z
  .string()
  .trim()
  .refine(
    (text) => text === '' || (visibleCount(text) > 0 && characterCount(text) <= TITLE_MAX_LENGTH),
    'wodForm.title.length',
  )
  .refine((text) => hasOnlyAllowedCharacters(text, new Set()), 'wodForm.title.characters');

/**
 * Seconds of a time, a score or a cap, typed in minutes and seconds, 4 h at
 * most: null without one (both empty), undefined when it is not one.
 */
export function timeSeconds(minutes: string, seconds: string): number | null | undefined {
  if (minutes.trim() === '' && seconds.trim() === '') return null;
  const wholeMinutes = durationPart(minutes, MAX_TIME_MINUTES);
  const wholeSeconds = durationPart(seconds, 59);
  if (wholeMinutes === undefined || wholeSeconds === undefined) return undefined;
  const total = wholeMinutes * 60 + wholeSeconds;
  return total >= 1 && total <= MAX_TIME_MINUTES * 60 ? total : undefined;
}

// Of the WOD, optional, on several lines.
const coachNote = z
  .string()
  .trim()
  .refine(
    (text) =>
      text === '' || (visibleCount(text) > 0 && characterCount(text) <= COACH_NOTE_MAX_LENGTH),
    'wodForm.coachNote.length',
  )
  .refine(
    (text) => hasOnlyAllowedCharacters(text, LINE_BREAKS_AND_TAB),
    'wodForm.coachNote.characters',
  );

// What the format asks for, as typed; the fields of another format stay
// there, neither checked nor sent.
const settings = z.object({
  // An EMOM's, a radio's value: none at first, the creator chooses it.
  emom_variant: z.string().nullish(),
  // A Tabata's, Total at first.
  tabata_variant: z.string(),
  // An AMRAP's time given in minutes and seconds, an EMOM's duration in whole
  // minutes; a For Time's optional cap in minutes and seconds.
  duration_minutes: z.string(),
  duration_seconds: z.string(),
  cap_minutes: z.string(),
  cap_seconds: z.string(),
  // A Max's, a radio's value: none at first, the creator chooses it.
  max_unit: z.string().nullish(),
});
type Settings = z.infer<typeof settings>;
type SettingsRequest = {
  variant?: WodVariant;
  duration_seconds?: number;
  time_cap_seconds?: number;
  max_unit?: MaxUnit;
};
type Refusal = { field: keyof Settings; message: string };

const variantOf = <Variant extends WodVariant>(variants: readonly Variant[], value: unknown) =>
  variants.find((variant) => variant === value);

/**
 * The settings `format` sends (README backend §2.5, Q-B, Q-I), and the fields
 * refused: an AMRAP's time given, 1 min to 4 h, to the second; an EMOM's
 * variant and duration, 1 to 240 whole minutes; a Tabata's variant; a For
 * Time's optional time cap, 1 s to 4 h; a Max's unit (Q-O) and optional time
 * given, 1 min to 4 h, to the second (Q-Y).
 */
function formatSettings(format: WodFormat, input: Settings) {
  const refusals: Refusal[] = [];
  const request: SettingsRequest = {};
  if (format === 'amrap') {
    const duration = timeSeconds(input.duration_minutes, input.duration_seconds);
    if (duration === null) {
      refusals.push({ field: 'duration_minutes', message: 'wodForm.duration.required' });
    } else if (duration === undefined || duration < MIN_DURATION_SECONDS) {
      refusals.push({ field: 'duration_minutes', message: 'wodForm.duration.amrapRange' });
    } else request.duration_seconds = duration;
  }
  if (format === 'emom') {
    request.variant = variantOf(EMOM_VARIANTS, input.emom_variant);
    if (!request.variant) {
      refusals.push({ field: 'emom_variant', message: 'wodForm.variant.required' });
    }
    // In whole minutes: an AMRAP's seconds left there are not read.
    const minutes = input.duration_minutes.trim();
    const duration = durationPart(minutes, MAX_TIME_MINUTES);
    if (minutes === '') {
      refusals.push({ field: 'duration_minutes', message: 'wodForm.duration.emomRequired' });
    } else if (!duration) {
      refusals.push({ field: 'duration_minutes', message: 'wodForm.duration.emomRange' });
    } else request.duration_seconds = duration * 60;
  }
  if (format === 'tabata') {
    // Always one: Total at first.
    request.variant = variantOf(TABATA_VARIANTS, input.tabata_variant) ?? 'total';
  }
  if (format === 'max') {
    request.max_unit = MAX_UNITS.find((unit) => unit === input.max_unit);
    if (!request.max_unit)
      refusals.push({ field: 'max_unit', message: 'wodForm.maxUnit.required' });
    const duration = timeSeconds(input.duration_minutes, input.duration_seconds);
    if (duration === undefined || (duration !== null && duration < MIN_DURATION_SECONDS)) {
      refusals.push({ field: 'duration_minutes', message: 'wodForm.duration.maxRange' });
    } else if (duration !== null) request.duration_seconds = duration;
  }
  if (format === 'for_time') {
    const cap = timeSeconds(input.cap_minutes, input.cap_seconds);
    // The cap's one error goes on its first field.
    if (cap === undefined)
      refusals.push({ field: 'cap_minutes', message: 'wodForm.timeCap.range' });
    else if (cap !== null) request.time_cap_seconds = cap;
  }
  return { request, refusals };
}

/**
 * The format of a WOD being written, with those of its settings already
 * valid (the program shows them as they come); null before it is chosen.
 */
export function shownFormat(input: Pick<WodInput, 'format'> & Settings) {
  const format = WOD_FORMATS.find((value) => value === input.format);
  return format ? { format, ...formatSettings(format, input).request } : null;
}

/**
 * The start interval as typed of a Max (Q-AF) or of a For Time of a single
 * part (Q-AG), shown from 2 sets: null without one (or fewer sets, or another
 * format), undefined out of 10 s to 1 h or when the sets times it pass 4 h.
 */
export function startInterval({
  format,
  parts,
  interval_minutes: minutes = '',
  interval_seconds: seconds = '',
}: Pick<WodInput, 'format' | 'parts' | 'interval_minutes' | 'interval_seconds'>) {
  const sets = typedSets(parts[0]?.sets ?? '');
  const spaced = format === 'max' || (format === 'for_time' && parts.length <= 1);
  if (!spaced || !sets || sets < 2) return null;
  const interval = timeSeconds(minutes, seconds);
  return interval === null ||
    (interval !== undefined &&
      interval >= MIN_INTERVAL_SECONDS &&
      interval <= MAX_INTERVAL_SECONDS &&
      sets * interval <= MAX_TIME_MINUTES * 60)
    ? interval
    : undefined;
}

/**
 * A For Time with a start interval, even refused, has no time cap (Q-AG): the
 * typed one is kept to come back without it, neither checked nor sent.
 */
export function uncapped<Input extends Settings>(
  input: Input,
  interval: number | null | undefined,
) {
  return interval === null ? input : { ...input, cap_minutes: '', cap_seconds: '' };
}

type WodSchema = ReturnType<typeof wodCreateSchema>;
/** The entry of a WOD as the form holds it. */
export type WodInput = z.input<WodSchema>;
/** The request it gives. */
export type WodValues = z.output<WodSchema>;

// The exercises of an entry, read before the rest is valid.
const exercisesRead = z.object({ parts: z.array(z.object({ exercises: z.array(z.unknown()) })) });

// The exercises a part, then a WOD, hold at most (WODPart, WODParts).
const MAX_PART_EXERCISES = 20;
const MAX_EXERCISES = 30;

/**
 * WOD entry input. `days` gives the days a WOD may be added to (wodDays) at
 * each check: one may have passed since the form opened.
 */
export function wodCreateSchema(days: () => readonly string[]) {
  return (
    z
      .object({
        format: z.enum(WOD_FORMATS, 'wodForm.format.required'),
        day: z.string().refine((day) => days().includes(day), 'wodForm.day.required'),
        title,
        coach_note: coachNote,
        parts: z.custom<WodPartEntry[]>((value) => Array.isArray(value)),
        // A start interval in minutes and seconds (startInterval).
        interval_minutes: z.string().default(''),
        interval_seconds: z.string().default(''),
        ...settings.shape,
      })
      // At least one exercise (Q-AB); a part left empty is not sent (partsRequest).
      .refine(
        (entry) =>
          shownParts(entry.parts, entry.format).some(({ exercises }) => exercises.length > 0),
        {
          path: ['parts'],
          message: 'wodForm.exercises.required',
          // Said with the other refusals (a format not chosen yet), as soon as they are read.
          when: ({ value }) => exercisesRead.safeParse(value).success,
        },
      )
      // The last part of an AMRAP repeats: left empty, the one before would take
      // its place and lose its sets (decision of 2026-12-28).
      .refine(
        ({ format, parts }) =>
          format !== 'amrap' ||
          parts.at(-1)?.exercises.length !== 0 ||
          parts.every(({ exercises }) => exercises.length === 0),
        {
          path: ['parts'],
          message: 'wodForm.parts.lastEmpty',
          when: ({ value }) => exercisesRead.safeParse(value).success,
        },
      )
      .superRefine((entry, context) => {
        const interval = startInterval(entry);
        for (const { field, message } of formatSettings(entry.format, uncapped(entry, interval))
          .refusals) {
          context.addIssue({ code: 'custom', path: [field], message });
        }
        if (interval === undefined) {
          context.addIssue({
            code: 'custom',
            path: ['interval_minutes'],
            message: 'wodForm.interval.range',
          });
        }
        const counts = shownParts(entry.parts, entry.format).map(
          ({ exercises }) => exercises.length,
        );
        const total = counts.reduce((sum, count) => sum + count, 0);
        // A Max is of a single exercise (Q-AF).
        const tooMany =
          entry.format === 'max' && total > 1
            ? 'maxOne'
            : counts.some((count) => count > MAX_PART_EXERCISES)
              ? 'maxInPart'
              : total > MAX_EXERCISES
                ? 'maxInAll'
                : undefined;
        if (tooMany) {
          context.addIssue({
            code: 'custom',
            path: ['parts'],
            message: `wodForm.exercises.${tooMany}`,
          });
        }
        for (const { path, message } of [
          ...setsRefusals(entry.format, entry.parts),
          ...measureRefusals(entry.format, entry.parts),
        ]) {
          context.addIssue({ code: 'custom', path, message });
        }
      })
      .transform(
        ({
          title: name,
          day,
          coach_note: note,
          format,
          parts,
          interval_minutes: intervalMinutes,
          interval_seconds: intervalSeconds,
          ...typed
        }) => {
          const interval = startInterval({
            format,
            parts,
            interval_minutes: intervalMinutes,
            interval_seconds: intervalSeconds,
          });
          return {
            format,
            day,
            ...(name === '' ? {} : { title: name }),
            ...(note === '' ? {} : { coach_note: note }),
            ...formatSettings(format, uncapped(typed, interval)).request,
            parts: partsRequest(parts, format),
            ...(interval && { start_interval_seconds: interval }),
          };
        },
      )
  );
}

/** A WOD as published (WOD of the API) to change it, or as sent (WodValues) to go back to it. */
type PublishedWod = {
  day: string;
  title?: string | null;
  coach_note?: string | null;
  format: WodFormat;
  variant?: string | null;
  duration_seconds?: number | null;
  time_cap_seconds?: number | null;
  max_unit?: string | null;
  parts?: WodParts;
  start_interval_seconds?: number | null;
};

// A time in minutes and seconds, each left empty at zero.
function timeText(total: number | null | undefined): [string, string] {
  if (!total) return ['', ''];
  const text = (value: number) => (value === 0 ? '' : String(value));
  return [text(Math.floor(total / 60)), text(total % 60)];
}

// No format at first: the creator chooses it, the schema asks for it. Cast,
// since the form's type holds the format chosen.
const NO_FORMAT = undefined as unknown as WodFormat;

/** The entry of a published or sent WOD, as the form holds it. */
export function wodInput(wod: PublishedWod): WodInput {
  const { day, title, format, variant } = wod;
  const [durationMinutes, durationSeconds] = timeText(wod.duration_seconds);
  const [capMinutes, capSeconds] = timeText(wod.time_cap_seconds);
  const [intervalMinutes, intervalSeconds] = timeText(wod.start_interval_seconds);
  return {
    format,
    day,
    title: title ?? '',
    coach_note: wod.coach_note ?? '',
    emom_variant: format === 'emom' ? variant : undefined,
    tabata_variant: format === 'tabata' && variant ? variant : 'total',
    duration_minutes: durationMinutes,
    duration_seconds: durationSeconds,
    cap_minutes: capMinutes,
    cap_seconds: capSeconds,
    max_unit: format === 'max' ? wod.max_unit : undefined,
    parts: partEntries(wod.parts ?? []),
    interval_minutes: intervalMinutes,
    interval_seconds: intervalSeconds,
  };
}

/** The entry of a new WOD on `day`. */
export function newWodInput(day: string): WodInput {
  return {
    format: NO_FORMAT,
    day,
    title: '',
    coach_note: '',
    tabata_variant: 'total',
    duration_minutes: '',
    duration_seconds: '',
    cap_minutes: '',
    cap_seconds: '',
    interval_minutes: '',
    interval_seconds: '',
    parts: [],
  };
}
