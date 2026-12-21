import { z } from 'zod';
import type { components } from '../../api/generated/schema';
import { characterCount, hasOnlyAllowedCharacters, visibleCount } from './text';

// An exercise a user creates (MyExerciseCreate), README backend §2.5, Q-AC.
// Error messages are translation keys.

const NAME_MIN = 2;
const NAME_MAX = 60;

export const EXERCISE_UNITS = ['reps', 'meters', 'calories'] as const;
// What it asks besides its quantity: a load or a height, never both (Q-AD).
export const EXERCISE_MEASURES = ['none', 'load', 'height'] as const;

export const exerciseCreateSchema = z
  .object({
    // Checked as typed, as the server does (a tab or a line break is refused,
    // never made a space), then cleaned as it keeps it: no surrounding
    // spaces, inner runs made one.
    name: z
      .string()
      .refine((text) => hasOnlyAllowedCharacters(text, new Set()), 'exerciseCreate.name.characters')
      .transform((text) => text.trim().replace(/\s+/g, ' '))
      .refine(
        (text) => visibleCount(text) >= NAME_MIN && characterCount(text) <= NAME_MAX,
        'exerciseCreate.name.length',
      ),
    unit: z.enum(EXERCISE_UNITS),
    measure: z.enum(EXERCISE_MEASURES),
  })
  .transform(({ name, unit, measure }): components['schemas']['MyExerciseCreate'] => ({
    name,
    unit,
    takes_load: measure === 'load',
    takes_height: measure === 'height',
  }));

export type ExerciseCreateInput = z.input<typeof exerciseCreateSchema>;
export type ExerciseCreate = z.output<typeof exerciseCreateSchema>;
