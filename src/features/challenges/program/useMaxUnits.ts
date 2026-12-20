import { useEffect, useState } from 'react';
import { useWatch, type Control, type UseFormSetValue } from 'react-hook-form';
import { useExercises, useMyExercises } from '../../../api/hooks/useExercises';
import { MAX_UNITS, maxUnits, type WodInput, type WodValues } from '../../../domain/schemas/wod';

/**
 * The units a Max offers (maxUnits) for its exercise: what its card asks
 * for, else what its list says (one read back asks for none, Q-AD). Another
 * exercise chosen, a unit it does not offer goes; the unit opened with stays
 * while its exercise does, never rewritten unasked, and shows with the others.
 */
export function useMaxUnits(
  control: Control<WodInput, unknown, WodValues>,
  setValue: UseFormSetValue<WodInput>,
) {
  const [format, unit, parts] = useWatch({ control, name: ['format', 'max_unit', 'parts'] });
  const catalogue = useExercises();
  const mine = useMyExercises();
  const exercise = parts.flatMap(({ exercises }) => exercises)[0];
  const listed = exercise?.code
    ? catalogue.data?.find(({ code }) => code === exercise.code)
    : mine.data?.find(({ name }) => name === exercise?.name);
  const offered = maxUnits({
    load: Boolean(exercise?.asks.load || listed?.takes_load),
    height: Boolean(exercise?.asks.height || listed?.takes_height),
  });
  const exerciseKey = exercise?.code ?? exercise?.name;
  const [openedExercise] = useState(exerciseKey);
  const unfit =
    format === 'max' &&
    exerciseKey !== openedExercise &&
    Boolean(unit) &&
    !offered.some((one) => one === unit);
  useEffect(() => {
    if (unfit) setValue('max_unit', null, { shouldDirty: true });
  }, [unfit, setValue]);
  const kept = MAX_UNITS.find((known) => known === unit && !offered.includes(known));
  return kept && !unfit ? [...offered, kept] : offered;
}
