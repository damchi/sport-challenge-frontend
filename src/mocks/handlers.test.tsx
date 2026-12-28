import { renderHook, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { createApiClient } from '../api/client';
import type { ChallengeCreate } from '../api/hooks/useChallenges';
import {
  mockActivities,
  mockChallenges,
  mockCrossfitChallengeId,
  mockMe,
  mockParticipants,
  mockRideChallengeId,
} from './handlers';
import { server } from './server';
import { createTestQueryClient, renderWithProviders } from '../test/render';

// Validates the mock setup: the shared handlers answer through the real API
// client, inside the app's providers.

const signedOut = {
  getAccessToken: () => Promise.resolve(undefined),
  renew: () => Promise.resolve(false),
};

describe('the challenge creation mock', () => {
  const create = (weeks: number, categories?: ChallengeCreate['categories']) =>
    createApiClient({ baseUrl: 'https://api.test', session: signedOut }).POST(
      '/api/v1/challenges',
      {
        body: {
          title: 'Défi',
          visibility: 'private',
          timezone: 'America/Montreal',
          start_date: '2026-12-07',
          weeks,
          categories,
        },
      },
    );
  const elimination = { elimination: { step_meters: 2000 } };

  it.each([
    [0, undefined, 'weeks'],
    [1.5, undefined, 'weeks'],
    [53, undefined, 'weeks'],
  ])('refuses %d week(s) with %o on %s', async (weeks, categories, fields) => {
    await expect(create(weeks, categories)).rejects.toMatchObject({
      code: 'validation_failed',
      params: { fields },
    });
  });

  it.each([
    [1, undefined],
    [1, elimination],
    [52, elimination],
  ])('creates a challenge of %d week(s) with %o', async (weeks, categories) => {
    const { response } = await create(weeks, categories);
    expect(response.status).toBe(201);
  });

  it('answers the points and the elevation gain asked for, and no description', async () => {
    const { data } = await create(4, {
      points: { criteria: ['session_count'], podium: 5, min_session_minutes: 30 },
      cumulative_elevation: {},
    });

    expect(data?.description).toBeNull();
    expect(data?.categories).toEqual([
      { type: 'cumulative_time', position: 1, params: {} },
      {
        type: 'points',
        position: 4,
        params: { criteria: ['session_count'], podium: 5, min_session_seconds: 1800 },
      },
      { type: 'cumulative_elevation', position: 5, params: {} },
    ]);
  });
});

describe('the activity change mock', () => {
  it('clears the elevation gain left out, and takes the one given', async () => {
    const activity = mockActivities.find(({ elevation_gain_meters }) => elevation_gain_meters);
    if (!activity) throw new Error('No mock activity with an elevation gain');
    const change = async (elevation_gain_meters?: number) => {
      const { data } = await createApiClient({
        baseUrl: 'https://api.test',
        session: signedOut,
      }).PATCH('/api/v1/activities/{activityId}', {
        params: { path: { activityId: activity.id } },
        body: {
          sport_code: 'run',
          started_at: activity.started_at,
          duration_seconds: 3600,
          distance_meters: 10_000,
          elevation_gain_meters,
        },
      });
      return data?.elevation_gain_meters;
    };

    expect(await change()).toBeNull();
    expect(await change(120)).toBe(120);
  });
});

// Stand-in hook of this test only (the real sports hook comes with its screen,
// with its key in src/api/queryKeys.ts).
function useSportCodes() {
  const client = createApiClient({ baseUrl: 'https://api.test', session: signedOut });
  return useQuery({
    queryKey: ['sports'],
    queryFn: async () => {
      const { data } = await client.GET('/api/v1/sports');
      return data?.sports.map((sport) => sport.code) ?? [];
    },
  });
}

function SportCodes() {
  const { data } = useSportCodes();
  return (
    <ul>
      {data?.map((code) => (
        <li key={code}>{code}</li>
      ))}
    </ul>
  );
}

describe('the sports mock', () => {
  it('answers a hook through the API client', async () => {
    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => useSportCodes(), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual([
      'climbing',
      'crossfit',
      'hike',
      'hyrox',
      'other',
      'paragliding',
      'ride',
      'roller',
      'rowing',
      'run',
      'strength',
      'swim',
      'walk',
      'xc_ski',
      'yoga',
    ]);
  });

  it('answers a component rendered with the providers, and can be overridden', async () => {
    server.use(
      http.get('*/api/v1/sports', () =>
        HttpResponse.json({
          sports: [{ code: 'swim', distance_mode: 'required' }],
        }),
      ),
    );

    renderWithProviders(<SportCodes />);

    expect(await screen.findByRole('listitem')).toHaveTextContent('swim');
  });
});

describe('the activity summary mock', () => {
  afterEach(() => vi.useRealTimers());

  it.each([
    // The week of the latest activity, then one with none.
    ['2026-11-19T15:00:00Z', '2026-11-16T05:00:00Z', 4],
    ['2026-12-02T15:00:00Z', '2026-11-30T05:00:00Z', 0],
  ])('sums up at %s the week that starts at %s', async (now, startsAt, sessions) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(now));

    const { data } = await createApiClient({
      baseUrl: 'https://api.test',
      session: signedOut,
    }).GET('/api/v1/me/activities/summary', { params: { query: { tz: 'America/Montreal' } } });

    expect(new Date(data?.current_week.starts_at ?? '')).toEqual(new Date(startsAt));
    expect(data?.current_week.sessions).toBe(sessions);
  });
});

describe('the leaderboard mock', () => {
  const leaderboard = async (
    query: { category?: 'overall' | 'cumulative_time'; limit?: number },
    challengeId = mockRideChallengeId,
  ) => {
    const { data } = await createApiClient({ baseUrl: 'https://api.test', session: signedOut }).GET(
      '/api/v1/challenges/{challengeId}/leaderboard',
      { params: { path: { challengeId }, query } },
    );
    return data;
  };
  const medals = (entry: { rank: number | null; gold: number; silver: number; bronze: number }) => [
    entry.rank,
    entry.gold,
    entry.silver,
    entry.bronze,
  ];

  it('ranks everyone by the medals of the category podiums, with the categories', async () => {
    const data = await leaderboard({});

    expect(data?.categories).toHaveLength(3);
    const overall = data?.overall;
    expect(overall?.podium).toBeNull();
    expect(overall?.me?.user.id).toBe(mockMe.id);
    // Gold in all three; gold, gold, silver; bronze, gold, bronze.
    expect(overall?.entries.slice(0, 4).map(medals)).toEqual([
      [1, 3, 0, 0],
      [2, 2, 1, 0],
      [3, 1, 0, 2],
      [4, 0, 0, 0],
    ]);
    expect(overall?.entries.at(-1)).toMatchObject({ rank: null, abandoned: true, gold: 0 });
    expect(overall?.ranked_count).toBe(overall?.entries.filter((line) => !line.abandoned).length);
  });

  it('answers the overall ranking alone with category=overall, cut after its podium', async () => {
    const data = await leaderboard({ category: 'overall', limit: 2 });

    expect(data?.categories).toEqual([]);
    expect(data?.overall?.podium?.map(medals)).toEqual([
      [1, 3, 0, 0],
      [2, 2, 1, 0],
      [3, 1, 0, 2],
    ]);
    expect(data?.overall?.entries).toHaveLength(2);
    expect(data?.overall?.next_cursor).toBe('2');
  });

  it('has no overall ranking in a CrossFit challenge', async () => {
    expect((await leaderboard({}, mockCrossfitChallengeId))?.overall).toBeNull();
  });

  it('has no overall ranking when another category is asked for', async () => {
    const data = await leaderboard({ category: 'cumulative_time' });

    expect(data?.categories.map((category) => category.type)).toEqual(['cumulative_time']);
    expect(data?.overall).toBeNull();
  });
});

describe('the activities of a challenge mock', () => {
  it('keeps every activity in the weeks of the challenge', async () => {
    const client = createApiClient({ baseUrl: 'https://api.test', session: signedOut });
    const [challenge] = mockChallenges;
    const [participant] = mockParticipants;
    if (!challenge || !participant) throw new Error('No mock challenge or participant');
    const path = { challengeId: challenge.id };
    const query = { limit: 100 };
    const everyone = await client.GET('/api/v1/challenges/{challengeId}/activities', {
      params: { path, query },
    });
    const one = await client.GET(
      '/api/v1/challenges/{challengeId}/participants/{userId}/activities',
      { params: { path: { ...path, userId: participant.user_id }, query } },
    );

    for (const { data } of [everyone, one]) {
      const weeks = new Set(data?.items.map(({ week }) => week));
      expect([...weeks].sort()).toEqual([1, 2, 3]);
      expect(Math.max(...weeks)).toBeLessThanOrEqual(challenge.week_count);
    }
  });
});
