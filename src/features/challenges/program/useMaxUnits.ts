import { useWatch, type Control } from 'react-hook-form';
import { useExercises, useMyExercises } from '../../../api/hooks/useExercises';
import { maxUnits, type WodInput, type WodValues } from '../../../domain/schemas/wod';

/**
 * The units a Max offers (maxUnits) for its exercise: what its card asks
 * for, else what its list says (one read back asks for none, Q-AD).
 */
export function useMaxUnits(control: Control<WodInput, unknown, WodValues>) {
  const parts = useWatch({ control, name: 'parts' });
  const catalogue = useExercises();
  const mine = useMyExercises();
  const exercise = parts.flatMap(({ exercises }) => exercises)[0];
  const listed = exercise?.code
    ? catalogue.data?.find(({ code }) => code === exercise.code)
    : mine.data?.find(({ name }) => name === exercise?.name);
  return maxUnits({
    load: Boolean(exercise?.asks.load || listed?.takes_load),
    height: Boolean(exercise?.asks.height || listed?.takes_height),
  });
}
