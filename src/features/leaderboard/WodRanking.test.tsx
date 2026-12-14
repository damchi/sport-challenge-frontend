import { fireEvent, render, screen, within } from '@testing-library/react';
import { http, HttpResponse, type RequestHandler } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { ChallengeDetail, Leaderboard, WOD } from '../../api/hooks/useChallenges';
import { mockChallengeDetail, mockChallenges, mockMe } from '../../mocks/handlers';
import { server } from '../../mocks/server';
import { routes } from '../../routes/routes';
import { AppProviders } from '../../test/AppProviders';
import { createFakeAuth } from '../../test/fakeAuth';

const summary = mockChallenges[1];
if (!summary) throw new Error('No mock challenge');
const programPath = `/challenges/${summary.id}/program`;
// Created by the user, in its first week in Montréal; the second is to come.
const challenge: ChallengeDetail = {
  ...mockChallengeDetail(summary),
  reference_sport: 'crossfit',
  my_role: 'creator',
  status: 'ongoing',
  current_week: 1,
  timezone: 'America/Montreal',
  weeks: [
    {
      number: 1,
      starts_at: '2026-11-30T05:00:00Z',
      ends_at: '2026-12-07T05:00:00Z',
      locks_at: '2026-12-07T12:00:00Z',
    },
    {
      number: 2,
      starts_at: '2026-12-07T05:00:00Z',
      ends_at: '2026-12-14T05:00:00Z',
      locks_at: '2026-12-14T12:00:00Z',
    },
  ],
};
const fran: WOD = {
  id: '00000000-0000-4000-8000-0000000000f1',
  day: '2026-12-01',
  title: 'Fran',
  description: '21-15-9 thrusters et tractions',
  kind: 'metcon',
  coach_note: 'Rythme régulier',
  format: 'for_time',
  variant: null,
  duration_seconds: null,
  time_cap_seconds: 600,
  max_unit: null,
  scoring: 'time',
  editable: true,
  has_counting_result: true,
};
const untitled: WOD = {
  ...fran,
  id: '00000000-0000-4000-8000-0000000000f2',
  day: '2026-12-03',
  title: null,
};
const next: WOD = { ...fran, id: '00000000-0000-4000-8000-0000000000f3', day: '2026-12-08' };
const marc = {
  id: crypto.randomUUID(),
  pseudo: 'marc',
  first_name: null,
  last_name: null,
  avatar: null,
};
// The WOD's ranking, a single line in each division.
const ranking: Leaderboard = {
  computed_at: '2026-12-02T12:00:00Z',
  wod: { format: 'for_time', variant: null, max_unit: null, scoring: 'time' },
  week: null,
  overall: null,
  categories: [
    {
      type: 'wod',
      division: 'scratch',
      ranked_count: 1,
      podium: [
        {
          rank: 1,
          user: marc,
          value: 25,
          abandoned: false,
          elimination: null,
          provisional_points: null,
          score: { rx: true, time_seconds: 702, rounds: null, reps: null, max_value: null },
        },
      ],
      entries: [],
      next_cursor: null,
      me: null,
      unscored: [],
    },
  ],
};

function open(
  path: string | { pathname: string; state: unknown },
  {
    wods = [fran, untitled, next],
    shown = challenge,
    handlers = [],
  }: { wods?: WOD[]; shown?: ChallengeDetail; handlers?: RequestHandler[] } = {},
) {
  server.use(
    // First, so that they win over the ones below.
    ...handlers,
    http.get('*/api/v1/challenges/:challengeId', () => HttpResponse.json(shown)),
    http.get('*/api/v1/challenges/:challengeId/wods', () => HttpResponse.json({ wods })),
    http.get('*/api/v1/challenges/:challengeId/wods/:wodId/leaderboard', () =>
      HttpResponse.json(ranking),
    ),
  );
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <AppProviders auth={createFakeAuth({ isAuthenticated: true, user: { id: 'auth0|1' } })}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return router;
}

/** The user reads the app in English. */
const english = () =>
  server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language: 'en' })));

describe('WodRanking', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-02T15:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('links each WOD of a started week of the program to its ranking', async () => {
    open(programPath);
    const links = await screen.findAllByRole('link', { name: /^Classement du WOD / });
    expect(links.map((link) => link.getAttribute('href'))).toEqual(
      [fran, untitled].map(({ id }) => `${programPath}/${id}/ranking`),
    );
    expect(links[0]).toHaveAccessibleName('Classement du WOD Fran');
    expect(links[0]).toHaveTextContent('Classement');
  });

  it('names the ranking link in English too', async () => {
    english();
    open(programPath);
    expect(await screen.findByRole('link', { name: 'Ranking of the WOD Fran' })).toHaveTextContent(
      'Ranking',
    );
  });

  it('gives no ranking link in a week to come', async () => {
    open({ pathname: programPath, state: { week: 2 } });
    expect(await screen.findByText('Programme · Semaine 2')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Classement du WOD/ })).not.toBeInTheDocument();
  });

  it('shows the WOD card under its title, how it is won, then its ranking', async () => {
    open(`${programPath}/${fran.id}/ranking`);
    expect(await screen.findByRole('heading', { level: 1, name: 'Fran' })).toBeInTheDocument();
    const main = screen.getByRole('main');
    expect(within(main).getByRole('link', { name: summary.title })).toHaveAttribute(
      'href',
      programPath,
    );
    // The type, a heading under the page's, then its time cap.
    expect(within(main).getByRole('heading', { level: 2, name: 'For Time' })).toBeInTheDocument();
    expect(within(main).getByText('Time cap 10 min')).toBeInTheDocument();
    // Its card: the kind in a band, the description, the coach's note in its box.
    expect(within(main).getByText('Metcon')).toBeInTheDocument();
    expect(within(main).getByText('21-15-9 thrusters et tractions')).toBeInTheDocument();
    expect(within(main).getByText('Coach')).toBeInTheDocument();
    expect(within(main).getByText('Rythme régulier')).toBeInTheDocument();
    // The title is the page's only.
    expect(within(main).getAllByText('Fran')).toHaveLength(1);
    // The text of its type, as at the entry of a result.
    expect(
      within(main).getByText(
        /^Termine tout le WOD le plus vite possible\..* Rx passe devant Scaled\.$/,
      ),
    ).toBeInTheDocument();
    const podium = await screen.findByRole('region', { name: 'Podium' });
    expect(within(podium).getByText('marc')).toBeInTheDocument();
    expect(within(podium).getByText('11:42')).toBeInTheDocument();
  });

  it('ranks a Max by its value in its unit, without Rx or Scaled', async () => {
    const max: WOD = {
      ...fran,
      format: 'max',
      time_cap_seconds: null,
      max_unit: 'kg',
      scoring: 'max',
    };
    const [scratch] = ranking.categories;
    const [first] = scratch?.podium ?? [];
    const score = { rx: null, time_seconds: null, rounds: null, reps: null, max_value: 112.5 };
    const maxRanking: Leaderboard = {
      ...ranking,
      wod: { format: 'max', variant: null, max_unit: 'kg', scoring: 'max' },
      categories: scratch && first ? [{ ...scratch, podium: [{ ...first, score }] }] : [],
    };
    open(`${programPath}/${fran.id}/ranking`, {
      wods: [max],
      handlers: [
        http.get('*/api/v1/challenges/:challengeId/wods/:wodId/leaderboard', () =>
          HttpResponse.json(maxRanking),
        ),
      ],
    });
    const podium = await screen.findByRole('region', { name: 'Podium' });
    expect(within(podium).getByText('112,5 kg')).toBeInTheDocument();
    expect(within(podium).queryByText('Rx')).not.toBeInTheDocument();
    expect(screen.getByText(/^Ta meilleure charge, ou ta meilleure hauteur\./)).toHaveTextContent(
      /La plus haute gagne\.$/,
    );
  });

  it('explains a WOD by the text of its variant', async () => {
    const deathBy: WOD = {
      ...fran,
      format: 'emom',
      variant: 'death_by',
      duration_seconds: 600,
      time_cap_seconds: null,
      scoring: 'rounds_reps',
    };
    open(`${programPath}/${fran.id}/ranking`, { wods: [deathBy] });
    expect(await screen.findByText(/^Minute 1 : 1 rep, minute 2 : 2 reps/)).toBeInTheDocument();
  });

  it('names an untitled WOD by its type and day', async () => {
    open(`${programPath}/${untitled.id}/ranking`);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'For Time du jeudi 3 déc.' }),
    ).toBeInTheDocument();
  });

  it('names an untitled WOD by its type and day in English too', async () => {
    english();
    open(`${programPath}/${untitled.id}/ranking`);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'For Time on Thursday, Dec 3' }),
    ).toBeInTheDocument();
  });

  it('goes back to the week of the WOD, ranked once the challenge is finished', async () => {
    open(`${programPath}/${next.id}/ranking`, {
      shown: { ...challenge, status: 'finished', current_week: null },
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'Fran' })).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole('main')).getByRole('link', { name: summary.title }));
    expect(await screen.findByText('Programme · Semaine 2')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Classement du WOD / })).toHaveAttribute(
      'href',
      `${programPath}/${next.id}/ranking`,
    );
  });

  it('offers to try again when the challenge fails, then shows the WOD', async () => {
    open(`${programPath}/${fran.id}/ranking`, {
      handlers: [
        http.get(
          '*/api/v1/challenges/:challengeId',
          () => HttpResponse.json({ code: 'internal' }, { status: 500 }),
          { once: true },
        ),
      ],
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Fran' })).toBeInTheDocument();
  });

  it('says when the user is no longer a member', async () => {
    open(`${programPath}/${fran.id}/ranking`, {
      handlers: [
        http.get('*/api/v1/challenges/:challengeId/wods', () =>
          HttpResponse.json({ code: 'not_found' }, { status: 404 }),
        ),
      ],
    });
    expect(await screen.findByText("Ce programme n'est pas disponible.")).toBeInTheDocument();
  });

  it('says when the WOD no longer exists, with the way back to the program', async () => {
    open(`${programPath}/00000000-0000-4000-8000-000000000009/ranking`);
    expect(await screen.findByText("Ce WOD n'existe plus.")).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Classement du WOD' }),
    ).toBeInTheDocument();
    const main = screen.getByRole('main');
    expect(within(main).getByRole('link', { name: summary.title })).toHaveAttribute(
      'href',
      programPath,
    );
  });
});
