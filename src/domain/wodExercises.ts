// What the card of a WOD says of its exercises (README §2, Q-AB to Q-AH),
// as values; the words are the caller's.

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
