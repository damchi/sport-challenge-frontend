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
/** An exercise as the form holds it: its quantity as typed (Q-AD), the rest as the API gives it. */
export type WodExerciseEntry = Omit<WodExercise, 'quantity'> & {
  quantity: { men: string; women: string };
};
/** A part as the form holds it. */
export type WodPartEntry = Omit<WodParts[number], 'exercises'> & {
  exercises: WodExerciseEntry[];
};

// The most of each unit (WODQuantity), from 1.
const QUANTITY_MAX = { reps: 10000, calories: 10000, meters: 100000 } as const;

// A quantity as typed: null left empty, undefined out of its unit's bounds.
function typedQuantity(text: string, unit: WodExercise['unit']): number | null | undefined {
  if (text.trim() === '') return null;
  return durationPart(text, QUANTITY_MAX[unit]) || undefined;
}

/**
 * The parts sent, each quantity once valid: the women's only when given,
 * empty meaning as the men (Q-AD); none in a part whose reps change at each
 * set (its `reps_scheme`), which takes none.
 */
export function partsRequest(parts: WodPartEntry[]): WodParts {
  return parts.map(({ exercises, ...part }) => ({
    ...part,
    exercises: exercises.map(({ quantity, ...exercise }) => {
      if (part.reps_scheme) return exercise;
      const men = typedQuantity(quantity.men, exercise.unit);
      const women = typedQuantity(quantity.women, exercise.unit);
      return men ? { ...exercise, quantity: women ? { men, women } : { men } } : exercise;
    }),
  }));
}

/**
 * The quantities refused (Q-AD), as the server bounds them: required in a
 * For Time and in a part of an AMRAP of 2 exercises or more (the server
 * counts by part), the men's for the women's;
 * none in a part whose reps change at each set (its `reps_scheme`), its
 * fields hidden.
 */
function quantityRefusals(format: unknown, parts: WodPartEntry[]) {
  return parts.flatMap((part, partIndex) =>
    (part.reps_scheme ? [] : part.exercises).flatMap(({ quantity, unit }, index) => {
      const required = format === 'for_time' || (format === 'amrap' && part.exercises.length >= 2);
      const message = unit === 'meters' ? 'wodForm.quantity.rangeMeters' : 'wodForm.quantity.range';
      const path = ['parts', partIndex, 'exercises', index, 'quantity'];
      const men = typedQuantity(quantity.men, unit);
      const women = typedQuantity(quantity.women, unit);
      return [
        ...(men === undefined || (men === null && (required || women !== null))
          ? [{ path: [...path, 'men'], message }]
          : []),
        ...(women === undefined ? [{ path: [...path, 'women'], message }] : []),
      ];
    }),
  );
}

/** The parts of a WOD as the form holds them, each quantity as text. */
function partEntries(parts: WodParts): WodPartEntry[] {
  return parts.map(({ exercises, ...part }) => ({
    ...part,
    exercises: exercises.map(({ quantity, ...exercise }) => ({
      ...exercise,
      quantity: { men: String(quantity?.men ?? ''), women: String(quantity?.women ?? '') },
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
// The unit of a Max (README backend §2.5, Q-O): a load in kg or lbs, a height in cm.
export const MAX_UNITS = ['kg', 'lbs', 'cm'] as const;
type WodVariant = (typeof EMOM_VARIANTS)[number] | (typeof TABATA_VARIANTS)[number];

const TITLE_MAX_LENGTH = 80;
const DESCRIPTION_MAX_LENGTH = 2000;
const COACH_NOTE_MAX_LENGTH = 500;
const MAX_TIME_MINUTES = 240;
// The time given of an AMRAP (Q-I) or a Max (Q-Y): 1 min at least.
const MIN_DURATION_SECONDS = 60;

// Empty, the WOD has no title: then it needs a description (Q-Z).
const title = z
  .string()
  .trim()
  .refine(
    (text) => text === '' || (visibleCount(text) > 0 && characterCount(text) <= TITLE_MAX_LENGTH),
    'wodForm.title.length',
  )
  .refine((text) => hasOnlyAllowedCharacters(text, new Set()), 'wodForm.title.characters');

// Of the WOD.
const description = z
  .string()
  .trim()
  .refine(
    (text) => characterCount(text) <= DESCRIPTION_MAX_LENGTH,
    'challengeCreate.fields.description.length',
  )
  .refine(
    (text) => hasOnlyAllowedCharacters(text, LINE_BREAKS_AND_TAB),
    'challengeCreate.fields.description.characters',
  );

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
  max_unit?: (typeof MAX_UNITS)[number];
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

type WodSchema = ReturnType<typeof wodCreateSchema>;
/** The entry of a WOD as the form holds it. */
export type WodInput = z.input<WodSchema>;
/** The request it gives. */
export type WodValues = z.output<WodSchema>;

// The title and description of an entry, read before the rest is valid.
const texts = z.object({ title: z.string(), description: z.string() });

/**
 * WOD entry input. `days` gives the days a WOD may be added to (wodDays) at
 * each check: one may have passed since the form opened.
 */
export function wodCreateSchema(days: () => readonly string[]) {
  return z
    .object({
      format: z.enum(WOD_FORMATS, 'wodForm.format.required'),
      day: z.string().refine((day) => days().includes(day), 'wodForm.day.required'),
      title,
      // Its movements and loads; a title or a description, at least one (Q-Z).
      description,
      coach_note: coachNote,
      parts: z.custom<WodPartEntry[]>((value) => Array.isArray(value)),
      // Kept as given, until the form sets it (SC-WEB-465).
      start_interval_seconds: z.number().nullish(),
      ...settings.shape,
    })
    .refine((entry) => entry.title !== '' || visibleCount(entry.description) > 0, {
      path: ['title'],
      message: 'wodForm.title.required',
      // Said with the other refusals (a format not chosen yet), as soon as both are read.
      when: ({ value }) => texts.safeParse(value).success,
    })
    .superRefine((entry, context) => {
      for (const { field, message } of formatSettings(entry.format, entry).refusals) {
        context.addIssue({ code: 'custom', path: [field], message });
      }
      for (const { path, message } of quantityRefusals(entry.format, entry.parts)) {
        context.addIssue({ code: 'custom', path, message });
      }
    })
    .transform(
      ({
        title: name,
        day,
        description,
        coach_note: note,
        format,
        parts,
        start_interval_seconds: interval,
        ...typed
      }) => ({
        format,
        day,
        ...(name === '' ? {} : { title: name }),
        ...(visibleCount(description) === 0 ? {} : { description }),
        ...(note === '' ? {} : { coach_note: note }),
        ...formatSettings(format, typed).request,
        ...(parts.length === 0 ? {} : { parts: partsRequest(parts) }),
        // A Max's only (WODStartInterval): another format no longer sends it.
        ...(format === 'max' && interval ? { start_interval_seconds: interval } : {}),
      }),
    );
}

/** A WOD as published (WOD of the API) to change it, or as sent (WodValues) to go back to it. */
type PublishedWod = {
  day: string;
  title?: string | null;
  description?: string | null;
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
  const { day, title, description, format, variant } = wod;
  const [durationMinutes, durationSeconds] = timeText(wod.duration_seconds);
  const [capMinutes, capSeconds] = timeText(wod.time_cap_seconds);
  return {
    format,
    day,
    title: title ?? '',
    description: description ?? '',
    coach_note: wod.coach_note ?? '',
    emom_variant: format === 'emom' ? variant : undefined,
    tabata_variant: format === 'tabata' && variant ? variant : 'total',
    duration_minutes: durationMinutes,
    duration_seconds: durationSeconds,
    cap_minutes: capMinutes,
    cap_seconds: capSeconds,
    max_unit: format === 'max' ? wod.max_unit : undefined,
    parts: partEntries(wod.parts ?? []),
    start_interval_seconds: wod.start_interval_seconds,
  };
}

/** The entry of a new WOD on `day`. */
export function newWodInput(day: string): WodInput {
  return {
    format: NO_FORMAT,
    day,
    title: '',
    description: '',
    coach_note: '',
    tabata_variant: 'total',
    duration_minutes: '',
    duration_seconds: '',
    cap_minutes: '',
    cap_seconds: '',
    parts: [],
  };
}
