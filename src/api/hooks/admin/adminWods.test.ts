import { QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { createElement, type ReactNode } from 'react';
import { server } from '../../../mocks/server';
import { createTestQueryClient } from '../../../test/render';
import { createApiClient } from '../../client';
import { ApiError } from '../../errors';
import { queryKeys } from '../../queryKeys';
import { sendAdminWodUpdate, useReloadStaleProgram } from './adminWods';

const BASE_URL = 'https://api.test';
const WOD_URL = `${BASE_URL}/api/v1/admin/challenges/challenge-1/wods/wod-1`;
const session = {
  getAccessToken: () => Promise.resolve('token'),
  renew: () => Promise.resolve(false),
};

describe('sendAdminWodUpdate', () => {
  it('sends the WOD with the ids of its parts, previewed then with the reason', async () => {
    const bodies: unknown[] = [];
    const correction = { dry_run: true, challenges: [] };
    server.use(
      http.patch(WOD_URL, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json(correction);
      }),
    );
    const client = createApiClient({ baseUrl: BASE_URL, session });
    const wod = {
      day: '2026-12-03',
      description: 'For time',
      // A new part first, then a published one, moved after it.
      parts: [
        { description: 'Squats', score_type: 'reps' as const },
        {
          id: 'part-1',
          description: 'Fran',
          score_type: 'load' as const,
          load_unit: 'kg' as const,
        },
      ],
    };

    const preview = await sendAdminWodUpdate(client, 'challenge-1', 'wod-1', wod, {
      dry_run: true,
    });
    await sendAdminWodUpdate(client, 'challenge-1', 'wod-1', wod, {
      reason: 'Wrong score type',
      dry_run: false,
    });

    expect(preview).toEqual(correction);
    expect(bodies).toEqual([
      { ...wod, dry_run: true },
      { ...wod, reason: 'Wrong score type', dry_run: false },
    ]);
  });
});

describe('useReloadStaleProgram', () => {
  it.each([
    ['wod_day_taken', true],
    ['wod_session_separated', true],
    ['wod_part_scored', true],
    ['validation_failed', false],
  ])('after %s, reloads the program: %s, and gives the refusal', async (code, reloads) => {
    const queryClient = createTestQueryClient();
    const program = queryKeys.challenges.wods('challenge-1');
    queryClient.setQueryData(program, []);
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, children);
    const { result } = renderHook(() => useReloadStaleProgram('challenge-1'), { wrapper });

    const refusal = new ApiError(code, 409);
    await expect(result.current(Promise.reject(refusal))).rejects.toBe(refusal);
    expect(queryClient.getQueryState(program)?.isInvalidated).toBe(reloads);
  });
});
