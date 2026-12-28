import { useEffect, useState } from 'react';
import { useWatch, type Control, type UseFormSetValue } from 'react-hook-form';
import { useExercises, useMyExercises } from '../../../api/hooks/useExercises';
import {
  MAX_UNITS,
  maxUnits,
  shownParts,
  type WodInput,
  type WodValues,
} from '../../../domain/schemas/wod';

/**
 * The units a Max offers (maxUnits) for its exercise: what its card asks
 * for, else what its list says (one read back asks for none, Q-AD). Another
 * exercise chosen, a unit it does not offer goes; the unit opened with stays
 * while its exercise does, never rewritten unasked, and shows with the others.
 * Until its list loads, what an exercise read back takes is unknown: no other
 * unit is offered.
 */
export function useMaxUnits(
  control: Control<WodInput, unknown, WodValues>,
  setValue: UseFormSetValue<WodInput>,
) {
  const [format, unit, parts] = useWatch({ control, name: ['format', 'max_unit', 'parts'] });
  const catalogue = useExercises();
  const mine = useMyExercises();
  // Of the part a Max shows: the others are kept, hidden (shownParts).
  const exercise = shownParts(parts, 'max')[0]?.exercises[0];
  const listed = exercise?.code
    ? catalogue.data?.find(({ code }) => code === exercise.code)
    : mine.data?.find(({ name }) => name === exercise?.name);
  const asked = exercise?.asks.load || exercise?.asks.height;
  const unknown = exercise && !asked && !(exercise.code ? catalogue.data : mine.data);
  const offered = unknown
    ? []
    : maxUnits({
        load: Boolean(exercise?.asks.load || listed?.takes_load),
        height: Boolean(exercise?.asks.height || listed?.takes_height),
      });
  const exerciseKey = exercise?.code ?? exercise?.name;
  const [opened] = useState({ exerciseKey, unit });
  const kept =
    exerciseKey === opened.exerciseKey &&
    MAX_UNITS.find((known) => known === opened.unit && !offered.includes(known));
  const units = kept ? [...offered, kept] : offered;
  const unfit = format === 'max' && Boolean(unit) && !units.some((one) => one === unit);
  useEffect(() => {
    if (unfit) setValue('max_unit', null, { shouldDirty: true });
  }, [unfit, setValue]);
  return units;
}
