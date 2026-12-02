import { z } from 'zod';
import {
  characterCount,
  hasOnlyAllowedCharacters,
  LINE_BREAKS_AND_TAB,
  visibleCount,
} from './text';

// WOD entry rules of the API contract (WODCreate), README backend §2.5. The
// form holds text, as typed; the schema gives the request. Error messages are
// translation keys, so the schema stays free of any language.

// Without `load`, which needs its unit (SC-WEB-188).
export const SCORE_TYPES = ['time', 'rounds_reps', 'reps', 'calories', 'height_distance'] as const;

const TITLE_MAX_LENGTH = 80;
const DESCRIPTION_MAX_LENGTH = 2000;
const MAX_PARTS = 10;

// Optional: empty, the WOD has no title.
const title = z
  .string()
  .trim()
  .refine(
    (text) => text === '' || (visibleCount(text) > 0 && characterCount(text) <= TITLE_MAX_LENGTH),
    'wodForm.title.length',
  )
  .refine(
    (text) => hasOnlyAllowedCharacters(text, new Set()),
    'challengeCreate.fields.title.characters',
  );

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

const part = z.object({
  description,
  score_type: z.enum(SCORE_TYPES, 'wodForm.scoreType.required'),
});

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
