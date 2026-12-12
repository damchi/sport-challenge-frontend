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

// The format of the WOD, for all of it (README backend §2.3, Q-A).
export const WOD_FORMATS = ['amrap', 'for_time', 'emom', 'tabata'] as const;
type WodFormat = (typeof WOD_FORMATS)[number];
// The variants of an EMOM and of a Tabata (README backend §2.5, Q-B), a
// Tabata's first its default.
export const EMOM_VARIANTS = ['max_reps', 'death_by', 'cumulative_time'] as const;
export const TABATA_VARIANTS = ['total', 'lowest_interval'] as const;
type WodVariant = (typeof EMOM_VARIANTS)[number] | (typeof TABATA_VARIANTS)[number];

const TITLE_MAX_LENGTH = 80;
const DESCRIPTION_MAX_LENGTH = 2000;
const PART_NAME_MAX_LENGTH = 60;
const COACH_NOTE_MAX_LENGTH = 500;
export const PART_KINDS = ['strength_skill', 'metcon', 'other'] as const;
export const MAX_PARTS = 10;
const MAX_TIME_MINUTES = 240;
// An AMRAP's time given: 1 min at least (Q-I).
const MIN_DURATION_SECONDS = 60;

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
  .refine(
    (text) => characterCount(text) <= DESCRIPTION_MAX_LENGTH,
    'challengeCreate.fields.description.length',
  )
  .refine(
    (text) => hasOnlyAllowedCharacters(text, LINE_BREAKS_AND_TAB),
    'challengeCreate.fields.description.characters',
  );

// Of the WOD, optional (Q-K): empty, it has none; written, it shows
// something, as the server checks.
const wodDescription = description.refine(
  (text) => text === '' || visibleCount(text) > 0,
  'challengeCreate.fields.description.characters',
);

// Of each part, required.
const partDescription = description.refine(
  (text) => visibleCount(text) > 0,
  'wodForm.description.required',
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

// Of each part, optional, on one line.
const partName = z
  .string()
  .trim()
  .refine(
    (text) =>
      text === '' || (visibleCount(text) > 0 && characterCount(text) <= PART_NAME_MAX_LENGTH),
    'wodForm.part.name.length',
  )
  .refine((text) => hasOnlyAllowedCharacters(text, new Set()), 'wodForm.part.name.characters');

// Of each part, optional, on several lines.
const coachNote = z
  .string()
  .trim()
  .refine(
    (text) =>
      text === '' || (visibleCount(text) > 0 && characterCount(text) <= COACH_NOTE_MAX_LENGTH),
    'wodForm.part.coachNote.length',
  )
  .refine(
    (text) => hasOnlyAllowedCharacters(text, LINE_BREAKS_AND_TAB),
    'wodForm.part.coachNote.characters',
  );

// The parts of a typed WOD only describe its exercises (README backend §2.5):
// no score type, cap or unit; a name, a kind and a coach note, optional,
// displayed only, sent when given.
const part = z
  .object({
    // The published part it is (AdminWODPart.id), kept through the form so a
    // change, a creator's or an admin's, keeps its scores; a part added has none.
    id: z.string().optional(),
    description: partDescription,
    name: partName.optional(),
    kind: z.enum(PART_KINDS).nullish(),
    coach_note: coachNote.optional(),
  })
  .transform(({ name, kind, coach_note: note, ...written }) => ({
    ...written,
    ...(name ? { name } : {}),
    ...(kind ? { kind } : {}),
    ...(note ? { coach_note: note } : {}),
  }));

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
});
type Settings = z.infer<typeof settings>;
type SettingsRequest = {
  variant?: WodVariant;
  duration_seconds?: number;
  time_cap_seconds?: number;
};
type Refusal = { field: keyof Settings; message: string };

const variantOf = <Variant extends WodVariant>(variants: readonly Variant[], value: unknown) =>
  variants.find((variant) => variant === value);

/**
 * The settings `format` sends (README backend §2.5, Q-B, Q-I), and the fields
 * refused: an AMRAP's time given, 1 min to 4 h, to the second; an EMOM's
 * variant and duration, 1 to 240 whole minutes; a Tabata's variant; a For
 * Time's optional time cap, 1 s to 4 h.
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
      description: wodDescription,
      parts: z.array(part).min(1, 'wodForm.parts.count').max(MAX_PARTS, 'wodForm.parts.count'),
      ...settings.shape,
    })
    .superRefine((entry, context) => {
      for (const { field, message } of formatSettings(entry.format, entry).refusals) {
        context.addIssue({ code: 'custom', path: [field], message });
      }
    })
    .transform(({ title: name, day, description: text, format, parts, ...typed }) => ({
      format,
      day,
      ...(name === '' ? {} : { title: name }),
      ...(text === '' ? {} : { description: text }),
      parts,
      ...formatSettings(format, typed).request,
    }));
}

/** A WOD as published (WOD of the API) to change it, or as sent (WodValues) to go back to it. */
type PublishedWod = {
  day: string;
  title?: string | null;
  description?: string | null;
  format: WodFormat;
  variant?: string | null;
  duration_seconds?: number | null;
  time_cap_seconds?: number | null;
  parts: readonly {
    id?: string;
    description: string;
    name?: string | null;
    kind?: string | null;
    coach_note?: string | null;
  }[];
};

// A kind the form offers, none otherwise.
const partKind = (kind: string | null | undefined) =>
  PART_KINDS.find((known) => known === kind) ?? null;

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
  const { day, title, description, format, variant, parts } = wod;
  const [durationMinutes, durationSeconds] = timeText(wod.duration_seconds);
  const [capMinutes, capSeconds] = timeText(wod.time_cap_seconds);
  return {
    format,
    day,
    title: title ?? '',
    description: description ?? '',
    parts: parts.map((published) => ({
      id: published.id,
      description: published.description,
      name: published.name ?? '',
      kind: partKind(published.kind),
      coach_note: published.coach_note ?? '',
    })),
    emom_variant: format === 'emom' ? variant : undefined,
    tabata_variant: format === 'tabata' && variant ? variant : 'total',
    duration_minutes: durationMinutes,
    duration_seconds: durationSeconds,
    cap_minutes: capMinutes,
    cap_seconds: capSeconds,
  };
}

export const NEW_PART: WodInput['parts'][number] = {
  description: '',
  name: '',
  kind: null,
  coach_note: '',
};

/** The entry of a new WOD on `day`, with one empty part. */
export function newWodInput(day: string): WodInput {
  return {
    format: NO_FORMAT,
    day,
    title: '',
    description: '',
    parts: [NEW_PART],
    tabata_variant: 'total',
    duration_minutes: '',
    duration_seconds: '',
    cap_minutes: '',
    cap_seconds: '',
  };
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
