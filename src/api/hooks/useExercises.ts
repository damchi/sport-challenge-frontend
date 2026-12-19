import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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

/**
 * Adds an exercise to the user's list (Q-AC), found then in all their
 * challenges: at the top of it, the most recent first.
 */
export function useCreateMyExercise() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    meta: { handlesError: true },
    mutationFn: async (exercise: components['schemas']['MyExerciseCreate']) => {
      const { data } = await client.POST('/api/v1/me/exercises', { body: exercise });
      if (!data) throw new Error('Empty created exercise response');
      return data;
    },
    // At once in the list shown, where the sheet checks it: the server puts it
    // first and changes nothing else. A list not loaded yet is read again.
    onSuccess: async (created) => {
      if (queryClient.getQueryData(queryKeys.exercises.mine)) {
        queryClient.setQueryData<MyExercise[]>(queryKeys.exercises.mine, (exercises = []) => [
          created,
          ...exercises,
        ]);
        return;
      }
      await queryClient.invalidateQueries({ queryKey: queryKeys.exercises.mine });
    },
  });
}
