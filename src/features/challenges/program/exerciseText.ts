import type { TFunction } from 'i18next';
import type { WOD } from '../../../api/hooks/useChallenges';
import { formatMenWomen, type wodSets } from '../../../domain/wodExercises';

/** What is shown of a WOD's exercises; a WOD being written may have none yet. */
export type ShownExercises = Partial<Pick<WOD, 'format' | 'parts' | 'start_interval_seconds'>>;

type Exercise = WOD['parts'][number]['exercises'][number];

/** « 5 séries », « 4 séries de 8 reps » for a Max. */
export function setsText(
  t: TFunction,
  { count, reps }: NonNullable<ReturnType<typeof wodSets>>,
  locale: string,
): string {
  const rounds = t('challengeProgram.card.rounds', { count });
  // « rep » agrees with the men's reps, those shown first.
  return reps
    ? t('challengeProgram.card.roundsOfReps', {
        rounds,
        reps: t('challengeProgram.card.reps', {
          count: reps.men,
          value: formatMenWomen(reps, locale),
        }),
      })
    : rounds;
}

/** A base exercise translated by its code, a created one as written (Q-AC). */
export function exerciseName(t: TFunction, exercise: Pick<Exercise, 'code' | 'name'>): string {
  // A code newer than this app keeps its code rather than a raw key.
  return exercise.code
    ? t(`exercises.${exercise.code}`, { defaultValue: exercise.code })
    : (exercise.name ?? '');
}
