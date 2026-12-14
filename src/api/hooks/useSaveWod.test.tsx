import { QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { server } from '../../mocks/server';
import { createTestQueryClient } from '../../test/render';
import { ApiClientContext } from '../ApiClientContext';
import { createApiClient } from '../client';
import { queryKeys } from '../queryKeys';
import { useSaveWod, type WODCreate } from './useChallenges';

const challengeId = 'c1';
const wodId = 'w1';
const wod: WODCreate = {
  day: '2026-12-04',
  title: 'Fran',
  description: '21-15-9 thrusters et tractions',
  kind: 'metcon',
  coach_note: 'Rythme régulier',
  format: 'for_time',
  time_cap_seconds: 600,
};

function setup() {
  const queryClient = createTestQueryClient();
  // Every list showing the WOD's title, the program, and one never showing it.
  const keys = {
    program: queryKeys.challenges.wods(challengeId),
    mine: queryKeys.activities.mine(undefined, '10'),
    challengeActivities: queryKeys.challenges.activities(challengeId, '10'),
    participantActivities: queryKeys.challenges.participantActivities(challengeId, 'u1', '10'),
    sports: queryKeys.sports,
  };
  for (const key of Object.values(keys)) queryClient.setQueryData(key, {});
  server.use(
    http.post('*/api/v1/challenges/:challengeId/wods', () =>
      HttpResponse.json({}, { status: 201 }),
    ),
    http.patch('*/api/v1/challenges/:challengeId/wods/:wodId', () => HttpResponse.json({})),
  );
  const apiClient = createApiClient({
    baseUrl: 'https://api.test',
    session: {
      getAccessToken: () => Promise.resolve('token'),
      renew: () => Promise.resolve(false),
    },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ApiClientContext.Provider value={apiClient}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </ApiClientContext.Provider>
  );
  const invalidated = (key: readonly unknown[]) => queryClient.getQueryState(key)?.isInvalidated;
  return { keys, wrapper, invalidated };
}

describe('useSaveWod', () => {
  it('reloads the program and the activities showing its title once changed', async () => {
    const { keys, wrapper, invalidated } = setup();
    const { result } = renderHook(() => useSaveWod(challengeId, wodId), { wrapper });

    await result.current.mutateAsync(wod);

    expect(invalidated(keys.program)).toBe(true);
    expect(invalidated(keys.mine)).toBe(true);
    expect(invalidated(keys.challengeActivities)).toBe(true);
    expect(invalidated(keys.participantActivities)).toBe(true);
    expect(invalidated(keys.sports)).toBe(false);
  });

  it('reloads the program only once created', async () => {
    const { keys, wrapper, invalidated } = setup();
    const { result } = renderHook(() => useSaveWod(challengeId), { wrapper });

    await result.current.mutateAsync(wod);

    expect(invalidated(keys.program)).toBe(true);
    expect(invalidated(keys.mine)).toBe(false);
    expect(invalidated(keys.challengeActivities)).toBe(false);
    expect(invalidated(keys.participantActivities)).toBe(false);
  });
});
