import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type {
  ChallengeDetail,
  Leaderboard,
  LeaderboardEntry,
  ParticipantWeek,
  ParticipantWeeks,
} from '../../api/hooks/useChallenges';
import type { components } from '../../api/generated/schema';
import { timeZoneName } from '../../domain/format/challengeDates';
import { mockChallengeDetail, mockChallenges, mockMe } from '../../mocks/handlers';
import { answerLeaderboard } from '../../mocks/leaderboard';
import { server } from '../../mocks/server';
import { routes } from '../../routes/routes';
import { AppProviders } from '../../test/AppProviders';
import { createFakeAuth } from '../../test/fakeAuth';
import type { WeeksCategory } from './weeksCategory';

type ApiErrorBody = components['schemas']['Error'];

const found = mockChallenges[1];
if (!found) throw new Error('No mock challenge');
const summary = found;
const id = summary.id;
const JULIE = '10000000-0000-4000-8000-000000000001';
const LEO = '10000000-0000-4000-8000-000000000003';
const PATH = `/challenges/${id}?category=cumulative_time`;

function answer(detail: Partial<ChallengeDetail> = {}) {
  server.use(
    http.get('*/api/v1/challenges/:challengeId', () =>
      HttpResponse.json<ChallengeDetail>({
        ...mockChallengeDetail(summary),
        my_role: 'participant',
        my_status: 'active',
        categories: [{ type: 'cumulative_time', position: 1, params: {} }],
        ...detail,
      }),
    ),
  );
}

function entry(pseudo: string, userId: string, rank: number | null, seconds: number | null) {
  const line: LeaderboardEntry = {
    rank,
    user: { id: userId, pseudo, first_name: 'Alex', last_name: 'Gagnon', avatar: null },
    value: seconds,
    abandoned: rank === null,
    elimination: null,
    provisional_points: null,
    score: null,
  };
  return line;
}

function leaderboard(type: WeeksCategory = 'cumulative_time') {
  const entries = [
    entry('julie', JULIE, 1, 9_000),
    entry('marc', '10000000-0000-4000-8000-000000000004', 2, 7_200),
    entry('sofia', '10000000-0000-4000-8000-000000000005', 3, 5_400),
    entry('marie_92', mockMe.id, 4, 3_600),
    entry('leo', LEO, null, null),
  ];
  server.use(
    http.get('*/api/v1/challenges/:challengeId/leaderboard', ({ request }) =>
      HttpResponse.json<Leaderboard>(
        answerLeaderboard(
          '2026-11-18T15:00:00Z',
          [{ type, ranked_count: 0, entries }],
          new URL(request.url).searchParams,
          mockMe.id,
        ),
      ),
    ),
  );
}

/** Week 1 (2 nov.) locked, week 2 not yet. */
const week1: ParticipantWeek = {
  number: 1,
  starts_at: '2026-11-02T05:00:00Z',
  ends_at: '2026-11-09T05:00:00Z',
  locked: true,
  value: 5_400,
  elimination: null,
};
const week2: ParticipantWeek = {
  number: 2,
  starts_at: '2026-11-09T05:00:00Z',
  ends_at: '2026-11-16T05:00:00Z',
  locked: false,
  value: 3_600,
  elimination: null,
};

function weeks(body: Partial<ParticipantWeeks> = {}) {
  const asked: string[] = [];
  server.use(
    http.get(
      '*/api/v1/challenges/:challengeId/participants/:userId/weeks',
      ({ params, request }) => {
        asked.push(`${String(params.userId)} ${new URL(request.url).searchParams.get('category')}`);
        return HttpResponse.json<ParticipantWeeks>({
          category: 'cumulative_time',
          computed_at: '2026-11-18T15:00:00Z',
          frozen: false,
          abandoned: false,
          total: 9_000,
          weeks: [week1, week2],
          ...body,
        });
      },
    ),
  );
  return asked;
}

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <AppProviders auth={createFakeAuth({ isAuthenticated: true, user: { id: 'auth0|1' } })}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return router;
}

function deviceIn(timeZone: string) {
  const resolved = Intl.DateTimeFormat.prototype.resolvedOptions;
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(function (
    this: Intl.DateTimeFormat,
  ) {
    return { ...resolved.call(this), timeZone };
  });
}

async function openFromPodium(name: RegExp) {
  // The first test loads the challenge page cold: slow under the whole suite.
  const podium = await screen.findByRole('region', { name: 'Podium' }, { timeout: 5_000 });
  fireEvent.click(within(podium).getByRole('button', { name }));
  return screen.findByRole('dialog');
}

describe('WeeksBreakdownSheet', () => {
  beforeEach(() => {
    deviceIn(summary.timezone);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('opens from a podium card with the total and each week, the open one current', async () => {
    answer();
    leaderboard();
    const asked = weeks();
    renderAt(PATH);

    const sheet = await openFromPodium(/julie/);
    expect(sheet).toHaveAccessibleName('Temps de julie');
    expect(await within(sheet).findByText('2:30')).toBeInTheDocument();
    expect(asked).toEqual([`${JULIE} cumulative_time`]);

    const [first, second] = within(sheet).getAllByRole('listitem');
    expect(first).toHaveTextContent('Semaine 12 nov. – 8 nov.1:30');
    expect(first).not.toHaveTextContent('en cours');
    expect(second).toHaveTextContent('Semaine 29 nov. – 15 nov.en cours1:00');
  });

  it('opens from my row as « Ton temps », a week without activity at 0, and closes', async () => {
    answer();
    leaderboard();
    const asked = weeks({
      total: 3_600,
      weeks: [
        { ...week1, value: 3_600 },
        { ...week2, value: 0 },
      ],
    });
    renderAt(PATH);

    const rest = await screen.findByRole('region', { name: 'Suite du classement' });
    fireEvent.click(within(rest).getByRole('button', { name: /Toi/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Ton temps' });
    const [, second] = await within(sheet).findAllByRole('listitem');
    expect(second).toHaveTextContent('0:00');
    expect(asked).toEqual([`${mockMe.id} cumulative_time`]);

    fireEvent.click(within(sheet).getByRole('button', { name: 'Fermer' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('shows only the weeks the server gives for a participant who abandoned', async () => {
    answer();
    leaderboard();
    weeks({ abandoned: true, total: 5_400, weeks: [week1] });
    renderAt(PATH);

    const out = await screen.findByRole('region', { name: 'Éliminés' });
    fireEvent.click(within(out).getByRole('button', { name: /leo/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Temps de leo' });
    expect(await within(sheet).findAllByRole('listitem')).toHaveLength(1);
    expect(within(sheet).getByText('1:30', { selector: 'p' })).toBeInTheDocument();
  });

  it('shows the frozen weeks of a finished challenge, none current', async () => {
    answer({ status: 'finished', current_week: null, week_ends_at: null });
    leaderboard();
    weeks({ frozen: true, weeks: [week1, { ...week2, locked: true }] });
    renderAt(PATH);

    const sheet = await openFromPodium(/julie/);
    expect(await within(sheet).findAllByRole('listitem')).toHaveLength(2);
    expect(within(sheet).queryByText('en cours')).not.toBeInTheDocument();
  });

  it('names the challenge time zone of the weeks when the device is elsewhere', async () => {
    vi.restoreAllMocks();
    deviceIn('Europe/Paris');
    answer();
    leaderboard();
    weeks();
    renderAt(PATH);

    const sheet = await openFromPodium(/julie/);
    expect(
      await within(sheet).findByText(
        `Semaines à l'heure du défi : ${timeZoneName(summary.timezone, 'fr')}.`,
      ),
    ).toBeInTheDocument();
  });

  it('leads a participant of the challenge to the activities', async () => {
    answer();
    leaderboard();
    weeks();
    const router = renderAt(PATH);

    const sheet = await openFromPodium(/julie/);
    fireEvent.click(await within(sheet).findByRole('link', { name: 'Voir les activités' }));
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/challenges/${id}/participants/${JULIE}`),
    );
  });

  it('shows the weeks without the activities to a visitor', async () => {
    answer({ my_role: 'outsider', my_status: null });
    leaderboard();
    weeks();
    renderAt(PATH);

    const sheet = await openFromPodium(/julie/);
    expect(await within(sheet).findByText('2:30')).toBeInTheDocument();
    expect(within(sheet).queryByRole('link')).not.toBeInTheDocument();
  });

  it('says when no week is given', async () => {
    answer();
    leaderboard();
    weeks({ total: 0, weeks: [] });
    renderAt(PATH);

    const sheet = await openFromPodium(/julie/);
    expect(await within(sheet).findByText('Aucune semaine')).toBeInTheDocument();
  });

  it('offers a retry when the weeks cannot load', async () => {
    answer();
    leaderboard();
    let calls = 0;
    server.use(
      http.get('*/api/v1/challenges/:challengeId/participants/:userId/weeks', () => {
        calls += 1;
        if (calls === 1) {
          const body: ApiErrorBody = { error: { code: 'internal_error', message: 'boom' } };
          return HttpResponse.json(body, { status: 500 });
        }
        return HttpResponse.json<ParticipantWeeks>({
          category: 'cumulative_time',
          computed_at: '2026-11-18T15:00:00Z',
          frozen: false,
          abandoned: false,
          total: 5_400,
          weeks: [week1],
        });
      }),
    );
    renderAt(PATH);

    const sheet = await openFromPodium(/julie/);
    fireEvent.click(await within(sheet).findByRole('button', { name: 'Réessayer' }));
    expect(await within(sheet).findByText('Semaine 1')).toBeInTheDocument();
  });

  it('speaks English', async () => {
    server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language: 'en' })));
    answer();
    leaderboard();
    weeks();
    renderAt(PATH);

    const sheet = await openFromPodium(/julie/);
    expect(sheet).toHaveAccessibleName("julie's time");
    expect(await within(sheet).findByText('current')).toBeInTheDocument();
  });
});

describe('WeeksBreakdownSheet in cumulative distance', () => {
  const DISTANCE = `/challenges/${id}?category=cumulative_distance`;
  const inDistance = {
    categories: [{ type: 'cumulative_distance' as const, position: 1, params: {} }],
  };

  beforeEach(() => {
    deviceIn(summary.timezone);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("opens a participant's km week by week, the total first", async () => {
    answer(inDistance);
    leaderboard('cumulative_distance');
    const asked = weeks({
      category: 'cumulative_distance',
      total: 12_500,
      weeks: [
        { ...week1, value: 7_500 },
        { ...week2, value: 5_000 },
      ],
    });
    renderAt(DISTANCE);

    const sheet = await openFromPodium(/julie/);
    expect(sheet).toHaveAccessibleName('Distance de julie');
    expect(await within(sheet).findByText('12,5 km')).toBeInTheDocument();
    expect(asked).toEqual([`${JULIE} cumulative_distance`]);
    const [first, second] = within(sheet).getAllByRole('listitem');
    expect(first).toHaveTextContent('Semaine 12 nov. – 8 nov.7,5 km');
    expect(second).toHaveTextContent('Semaine 29 nov. – 15 nov.en cours5 km');
  });

  it('opens my row as « Ta distance », a week without activity at 0 km', async () => {
    answer(inDistance);
    leaderboard('cumulative_distance');
    weeks({
      category: 'cumulative_distance',
      total: 3_600,
      weeks: [
        { ...week1, value: 3_600 },
        { ...week2, value: 0 },
      ],
    });
    renderAt(DISTANCE);

    const rest = await screen.findByRole('region', { name: 'Suite du classement' });
    fireEvent.click(within(rest).getByRole('button', { name: /Toi/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Ta distance' });
    const [, second] = await within(sheet).findAllByRole('listitem');
    expect(second).toHaveTextContent('Semaine 29 nov. – 15 nov.en cours0 km');
  });

  it('opens a participant who abandoned with only the weeks the server gives', async () => {
    answer(inDistance);
    leaderboard('cumulative_distance');
    weeks({ category: 'cumulative_distance', abandoned: true, total: 5_400, weeks: [week1] });
    renderAt(DISTANCE);

    const out = await screen.findByRole('region', { name: 'Éliminés' });
    fireEvent.click(within(out).getByRole('button', { name: /leo/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Distance de leo' });
    expect(await within(sheet).findAllByRole('listitem')).toHaveLength(1);
    expect(within(sheet).getByText('5,4 km', { selector: 'p' })).toBeInTheDocument();
  });

  it('writes the km in English', async () => {
    server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language: 'en' })));
    answer(inDistance);
    leaderboard('cumulative_distance');
    weeks({ category: 'cumulative_distance', total: 12_500, weeks: [{ ...week1, value: 12_500 }] });
    renderAt(DISTANCE);

    const sheet = await openFromPodium(/julie/);
    expect(sheet).toHaveAccessibleName("julie's distance");
    expect(await within(sheet).findByText('12.5 km', { selector: 'p' })).toBeInTheDocument();
  });
});

describe('WeeksBreakdownSheet in cumulative elevation', () => {
  const ELEVATION = `/challenges/${id}?category=cumulative_elevation`;
  const inElevation = {
    categories: [{ type: 'cumulative_elevation' as const, position: 1, params: {} }],
  };

  beforeEach(() => {
    deviceIn(summary.timezone);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("opens a participant's meters climbed week by week, the total first", async () => {
    answer(inElevation);
    leaderboard('cumulative_elevation');
    const asked = weeks({
      category: 'cumulative_elevation',
      total: 1_250,
      weeks: [
        { ...week1, value: 1_000 },
        { ...week2, value: 250 },
      ],
    });
    renderAt(ELEVATION);

    const sheet = await openFromPodium(/julie/);
    expect(sheet).toHaveAccessibleName('D+ de julie');
    expect(await within(sheet).findByText('1 250 m D+')).toBeInTheDocument();
    expect(asked).toEqual([`${JULIE} cumulative_elevation`]);
    const [first, second] = within(sheet).getAllByRole('listitem');
    expect(first).toHaveTextContent('Semaine 12 nov. – 8 nov.1 000 m D+');
    expect(second).toHaveTextContent('Semaine 29 nov. – 15 nov.en cours250 m D+');
  });

  it('opens my row as « Ton D+ », a week without activity at 0 m', async () => {
    answer(inElevation);
    leaderboard('cumulative_elevation');
    weeks({
      category: 'cumulative_elevation',
      total: 300,
      weeks: [
        { ...week1, value: 300 },
        { ...week2, value: 0 },
      ],
    });
    renderAt(ELEVATION);

    const rest = await screen.findByRole('region', { name: 'Suite du classement' });
    fireEvent.click(within(rest).getByRole('button', { name: /Toi/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Ton D+' });
    const [, second] = await within(sheet).findAllByRole('listitem');
    expect(second).toHaveTextContent('Semaine 29 nov. – 15 nov.en cours0 m D+');
  });

  it('opens a participant who abandoned with only the weeks the server gives', async () => {
    answer(inElevation);
    leaderboard('cumulative_elevation');
    weeks({ category: 'cumulative_elevation', abandoned: true, total: 400, weeks: [week1] });
    renderAt(ELEVATION);

    const out = await screen.findByRole('region', { name: 'Éliminés' });
    fireEvent.click(within(out).getByRole('button', { name: /leo/ }));
    const sheet = await screen.findByRole('dialog', { name: 'D+ de leo' });
    expect(await within(sheet).findAllByRole('listitem')).toHaveLength(1);
    expect(within(sheet).getByText('400 m D+', { selector: 'p' })).toBeInTheDocument();
  });

  it('writes the meters in English', async () => {
    server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language: 'en' })));
    answer(inElevation);
    leaderboard('cumulative_elevation');
    weeks({ category: 'cumulative_elevation', total: 1_250, weeks: [{ ...week1, value: 1_250 }] });
    renderAt(ELEVATION);

    const sheet = await openFromPodium(/julie/);
    expect(sheet).toHaveAccessibleName("julie's elevation gain");
    expect(
      await within(sheet).findByText('1,250 m climbed', { selector: 'p' }),
    ).toBeInTheDocument();
  });
});

describe('WeeksBreakdownSheet in the elimination', () => {
  const ELIMINATION = `/challenges/${id}?category=elimination`;
  const inElimination = {
    categories: [
      { type: 'elimination' as const, position: 3, params: { sport: 'run', step_meters: 5_000 } },
    ],
  };
  type Outcome = NonNullable<ParticipantWeek['elimination']>['outcome'];

  /** A week of the elimination as the server gives it, in meters. */
  function judged(
    number: number,
    value: number,
    outcome: Outcome,
    minimum: number | null,
    progress: number | null,
  ): ParticipantWeek {
    return {
      number,
      starts_at: `2026-11-${String(2 + (number - 1) * 7).padStart(2, '0')}T05:00:00Z`,
      ends_at: `2026-11-${String(9 + (number - 1) * 7).padStart(2, '0')}T05:00:00Z`,
      locked: outcome !== 'in_progress',
      value,
      elimination: {
        outcome,
        minimum_meters: minimum,
        progress_meters: progress,
        counts: progress !== null,
      },
    };
  }

  function eliminationWeeks(body: Partial<ParticipantWeeks>) {
    return weeks({ category: 'elimination', ...body });
  }

  beforeEach(() => {
    deviceIn(summary.timezone);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("opens a survivor's progress week by week, the total progress first", async () => {
    answer(inElimination);
    leaderboard('elimination');
    const asked = eliminationWeeks({
      total: 6_000,
      weeks: [
        judged(1, 10_000, 'reached', 1_000, null),
        judged(2, 16_000, 'reached', 15_000, 6_000),
        judged(3, 5_000, 'in_progress', 21_000, 0),
      ],
    });
    renderAt(ELIMINATION);

    const sheet = await openFromPodium(/julie/);
    expect(sheet).toHaveAccessibleName('Progression de julie');
    expect(await within(sheet).findByText('Progression totale')).toBeInTheDocument();
    expect(within(sheet).getByText('+6 km', { selector: 'p' })).toBeInTheDocument();
    expect(asked).toEqual([`${JULIE} elimination`]);
    const [base, second, current] = within(sheet).getAllByRole('listitem');
    expect(base).toHaveTextContent(
      'Objectif atteintMinimum : 1 kmNe compte pas dans la progression10 km',
    );
    expect(second).toHaveTextContent('Objectif atteintMinimum : 15 km+6 km de progression16 km');
    expect(current).toHaveTextContent('en coursMinimum : 21 km0 km de progression5 km');
  });

  it('opens my row as « Ta progression », a week 1 without minimum for a late arrival', async () => {
    answer(inElimination);
    leaderboard('elimination');
    eliminationWeeks({
      total: 2_000,
      weeks: [
        judged(1, 4_000, 'not_judged', null, null),
        judged(2, 6_000, 'reached', 9_000, 2_000),
      ],
    });
    renderAt(ELIMINATION);

    const rest = await screen.findByRole('region', { name: 'Suite du classement' });
    fireEvent.click(within(rest).getByRole('button', { name: /Toi/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Ta progression' });
    const [first] = await within(sheet).findAllByRole('listitem');
    expect(first).toHaveTextContent('Non jugéeNe compte pas dans la progression4 km');
    expect(first).not.toHaveTextContent('Minimum');
  });

  it('says a missed week gives the double or nothing, neither counting', async () => {
    answer(inElimination);
    leaderboard('elimination');
    eliminationWeeks({
      total: 0,
      weeks: [
        judged(1, 10_000, 'reached', 1_000, null),
        judged(2, 12_000, 'missed', 15_000, null),
        judged(3, 31_000, 'reached', 30_000, null),
      ],
    });
    renderAt(ELIMINATION);

    const sheet = await openFromPodium(/julie/);
    const [, missed, double] = await within(sheet).findAllByRole('listitem');
    expect(missed).toHaveTextContent(
      'Manqué · quitte ou doubleMinimum : 15 kmNe compte pas dans la progression',
    );
    expect(double).toHaveTextContent(
      'Objectif atteintMinimum : 30 kmNe compte pas dans la progression',
    );
  });

  it('shows the weeks of an eliminated one up to the elimination, without a total', async () => {
    answer(inElimination);
    leaderboard('elimination');
    eliminationWeeks({
      total: null,
      weeks: [
        judged(1, 10_000, 'reached', 1_000, null),
        judged(2, 12_000, 'missed', 15_000, null),
        judged(3, 20_000, 'eliminated', 30_000, null),
      ],
    });
    renderAt(ELIMINATION);

    const out = await screen.findByRole('region', { name: 'Éliminés' });
    fireEvent.click(within(out).getByRole('button', { name: /leo/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Progression de leo' });
    const lines = await within(sheet).findAllByRole('listitem');
    expect(lines).toHaveLength(3);
    expect(lines[2]).toHaveTextContent(
      'ÉliminéMinimum : 30 kmNe compte pas dans la progression20 km',
    );
    expect(within(sheet).queryByText('Progression totale')).not.toBeInTheDocument();
  });

  it('shows the cumulated km without progress in a challenge ranked by km', async () => {
    answer({ ...inElimination, elimination_ranking: 'cumulative_distance' });
    leaderboard('elimination');
    eliminationWeeks({
      total: 26_000,
      weeks: [
        judged(1, 10_000, 'reached', 1_000, null),
        judged(2, 16_000, 'reached', 15_000, null),
      ],
    });
    renderAt(ELIMINATION);

    const sheet = await openFromPodium(/julie/);
    expect(await within(sheet).findByText('Total')).toBeInTheDocument();
    expect(within(sheet).getByText('26 km', { selector: 'p' })).toBeInTheDocument();
    expect(within(sheet).queryByText(/progression/)).not.toBeInTheDocument();
  });

  it('speaks English', async () => {
    server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language: 'en' })));
    answer(inElimination);
    leaderboard('elimination');
    eliminationWeeks({
      total: 6_500,
      weeks: [
        judged(1, 10_000, 'reached', 1_000, null),
        judged(2, 16_500, 'reached', 15_000, 6_500),
        judged(3, 17_000, 'missed', 21_500, null),
      ],
    });
    renderAt(ELIMINATION);

    const sheet = await openFromPodium(/julie/);
    expect(sheet).toHaveAccessibleName("julie's progress");
    expect(await within(sheet).findByText('Total progress')).toBeInTheDocument();
    expect(within(sheet).getByText('+6.5 km', { selector: 'p' })).toBeInTheDocument();
    const [, second, missed] = within(sheet).getAllByRole('listitem');
    expect(second).toHaveTextContent('Goal reachedMinimum: 15 km+6.5 km of progress16.5 km');
    expect(missed).toHaveTextContent(
      'Missed · double or nothingMinimum: 21.5 kmDoes not count toward progress17 km',
    );
  });
});
