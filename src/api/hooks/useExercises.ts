import { useQuery } from '@tanstack/react-query';
import { useApiClient } from '../ApiClientContext';
import type { components } from '../generated/schema';
import { queryKeys } from '../queryKeys';

export type Exercise = components['schemas']['Exercise'];
export type MyExercise = components['schemas']['MyExercise'];

/** The 16 base exercises of a WOD (README §2.5, Q-AC), by code; changes only with a release. */
export function useExercises() {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.exercises.base,
    queryFn: async ({ signal }) => {
      const { data } = await client.GET('/api/v1/exercises', { signal });
      if (!data) throw new Error('Empty exercises response');
      return data.exercises;
    },
    // The server caches it 5 minutes too (Cache-Control).
    staleTime: 5 * 60 * 1000,
  });
}

/** The exercises the user created (Q-AC), the most recent first. */
export function useMyExercises() {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.exercises.mine,
    queryFn: async ({ signal }) => {
      const { data } = await client.GET('/api/v1/me/exercises', { signal });
      if (!data) throw new Error('Empty my exercises response');
      return data.exercises;
    },
  });
}
