import { useWatch, type Control } from 'react-hook-form';
import { useExercises, useMyExercises } from '../../../api/hooks/useExercises';
import { ErrorState } from '../../../components/states/ErrorState';
import type { WodInput, WodValues } from '../../../domain/schemas/wod';

/**
 * The exercise lists could not load, with a retry: without them, the
 * exercises read back miss their load, their height and their units. Once for
 * all the parts; with no exercise yet, the sheet to pick one says it.
 */
export function ExerciseListsError({
  control,
}: {
  control: Control<WodInput, unknown, WodValues>;
}) {
  const parts = useWatch({ control, name: 'parts' });
  // Only with nothing loaded: a failed refresh keeps the lists.
  const failed = [useExercises(), useMyExercises()].filter((list) => list.isError && !list.data);
  if (failed.length === 0 || parts.every(({ exercises }) => exercises.length === 0)) return null;
  return (
    <ErrorState
      error={failed[0]?.error}
      onRetry={() => failed.forEach((list) => void list.refetch())}
    />
  );
}
