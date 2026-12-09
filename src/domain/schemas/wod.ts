import { z } from 'zod';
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

export const SCORE_TYPES = [
  'time',
  'rounds_reps',
  'reps',
  'calories',
  'load',
  'height_distance',
] as const;
export const LOAD_UNITS = ['kg', 'lbs'] as const;

const TITLE_MAX_LENGTH = 80;
const DESCRIPTION_MAX_LENGTH = 2000;
export const MAX_PARTS = 10;
const MAX_TIME_MINUTES = 240;

// Optional: empty, the WOD has no title.
const title = z
  .string()
  .trim()
  .refine(
    (text) => text === '' || (visibleCount(text) > 0 && characterCount(text) <= TITLE_MAX_LENGTH),
    'wodForm.title.length',
  )
  .refine((text) => hasOnlyAllowedCharacters(text, new Set()), 'wodForm.title.characters');

// Of the WOD and of each part.
const description = z
  .string()
  .trim()
  .refine((text) => visibleCount(text) > 0, 'wodForm.description.required')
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

function loadUnit(value: string | null | undefined) {
  return LOAD_UNITS.find((unit) => unit === value);
}

// The cap goes with a time only and the unit with a load only: left from
// another score type, they are neither checked nor sent.
const part = z
  .object({
    // The published part it is (AdminWODPart.id), kept through the form so a
    // change, a creator's or an admin's, keeps its scores; a part added has none.
    id: z.string().optional(),
    description,
    score_type: z.enum(SCORE_TYPES, 'wodForm.scoreType.required'),
    cap_minutes: z.string(),
    cap_seconds: z.string(),
    // A radio's value: no default, the creator chooses it.
    load_unit: z.string().nullish(),
  })
  .superRefine(({ score_type, cap_minutes, cap_seconds, load_unit }, context) => {
    if (score_type === 'load' && !loadUnit(load_unit)) {
      context.addIssue({
        code: 'custom',
        path: ['load_unit'],
        message: 'wodForm.loadUnit.required',
      });
    }
    if (score_type === 'time' && timeSeconds(cap_minutes, cap_seconds) === undefined) {
      // The cap's one error goes on its first field.
      context.addIssue({ code: 'custom', path: ['cap_minutes'], message: 'wodForm.timeCap.range' });
    }
  })
  .transform(({ cap_minutes, cap_seconds, load_unit, ...request }) => {
    const unit = request.score_type === 'load' && loadUnit(load_unit);
    if (unit) return { ...request, load_unit: unit };
    const cap = request.score_type === 'time' && timeSeconds(cap_minutes, cap_seconds);
    return cap ? { ...request, time_cap_seconds: cap } : request;
  });

type WodSchema = ReturnType<typeof wodCreateSchema>;
/** The entry of a WOD as the form holds it. */
export type WodInput = z.input<WodSchema>;
/** The request it gives. */
export type WodValues = z.output<WodSchema>;

/**
 * WOD entry input. `days` gives the days a WOD may be added to (wodDays) at
 * each check: one may have passed since the form opened.
 */
export function wodCreateSchema(days: () => readonly string[]) {
  return z
    .object({
      day: z.string().refine((day) => days().includes(day), 'wodForm.day.required'),
      title,
      description,
      parts: z.array(part).min(1, 'wodForm.parts.count').max(MAX_PARTS, 'wodForm.parts.count'),
    })
    .transform(({ title: name, ...wod }) => (name === '' ? wod : { ...wod, title: name }));
}

/** A WOD as published (WOD of the API) to change it, or as sent (WodValues) to go back to it. */
type PublishedWod = {
  day: string;
  title?: string | null;
  description: string;
  parts: readonly {
    id?: string;
    description: string;
    // Null for a part of a typed WOD, which only describes it (README backend §2.5).
    score_type: (typeof SCORE_TYPES)[number] | null;
    time_cap_seconds?: number | null;
    load_unit?: string | null;
  }[];
};

// A part of the cap, left empty at zero.
const capText = (value: number) => (value === 0 ? '' : String(value));

/** The entry of a published or sent WOD, as the form holds it. */
export function wodInput({ day, title, description, parts }: PublishedWod): WodInput {
  return {
    day,
    title: title ?? '',
    description,
    parts: parts.map(({ time_cap_seconds: cap = null, ...part }) => ({
      id: part.id,
      description: part.description,
      // A part without one opens with none chosen, as a new part (NEW_PART).
      score_type: part.score_type ?? (undefined as unknown as (typeof SCORE_TYPES)[number]),
      cap_minutes: cap === null ? '' : capText(Math.floor(cap / 60)),
      cap_seconds: cap === null ? '' : capText(cap % 60),
      load_unit: part.load_unit,
    })),
  };
}

// No score type at first: the creator chooses it, the schema asks for it. Cast,
// since the form's type holds the type chosen, as `append` asks.
export const NEW_PART = {
  description: '',
  cap_minutes: '',
  cap_seconds: '',
} as WodInput['parts'][number];

/** The entry of a new WOD on `day`, with one empty part. */
export function newWodInput(day: string): WodInput {
  return { day, title: '', description: '', parts: [NEW_PART] };
}

/**
 * The request of a creation (WODCreate), whose parts are all new: without
 * their ids. A change (WODUpdate) sends them, the server finds each part by it.
 */
export function creatorWod({ parts, ...wod }: WodValues) {
  return {
    ...wod,
    parts: parts.map((part) => {
      const partWithoutId = { ...part };
      delete partWithoutId.id;
      return partWithoutId;
    }),
  };
}
