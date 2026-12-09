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
const part = (position: number): WOD['parts'][number] => ({
  id: `00000000-0000-4000-8000-0000000000a${position}`,
  position,
  description: '21-15-9',
  score_type: 'reps',
  time_cap_seconds: null,
  load_unit: null,
  editable: true,
});
const fran: WOD = {
  id: '00000000-0000-4000-8000-0000000000f1',
  day: '2026-12-01',
  title: 'Fran',
  description: 'Pour le temps',
  format: null,
  variant: null,
  duration_seconds: null,
  time_cap_seconds: null,
  scoring: null,
  parts: [part(1), part(2)],
  editable: true,
};
const untitled: WOD = {
  ...fran,
  id: '00000000-0000-4000-8000-0000000000f2',
  day: '2026-12-03',
  title: null,
};
const next: WOD = { ...fran, id: '00000000-0000-4000-8000-0000000000f3', day: '2026-12-08' };

/** Each ranking of a part holds one line, named after its letter: "sofia_a" on the scratch of A. */
function open(
  path: string | { pathname: string; state: unknown },
  {
    wods = [fran, untitled, next],
    shown = challenge,
    handlers = [],
    computedAt = '2026-12-02T12:00:00Z',
  }: {
    wods?: WOD[];
    shown?: ChallengeDetail;
    handlers?: RequestHandler[];
    computedAt?: string;
  } = {},
) {
  const line = (pseudo: string) => ({
    rank: 1,
    user: { id: crypto.randomUUID(), pseudo, first_name: null, last_name: null, avatar: null },
    value: 25,
    abandoned: false,
    elimination: null,
    provisional_points: null,
    score: null,
  });
  const ranking = (division: 'men' | 'women' | 'scratch', pseudo: string) => ({
    type: 'wod' as const,
    division,
    ranked_count: 1,
    podium: [line(pseudo)],
    entries: [],
    next_cursor: null,
    me: null,
  });
  server.use(
    // First, so that they win over the ones below.
    ...handlers,
    http.get('*/api/v1/challenges/:challengeId', () => HttpResponse.json(shown)),
    http.get('*/api/v1/challenges/:challengeId/wods', () => HttpResponse.json({ wods })),
    http.get('*/api/v1/challenges/:challengeId/leaderboard', () =>
      HttpResponse.json<Leaderboard>({
        computed_at: '2026-12-02T12:00:00Z',
        week: null,
        overall: null,
        categories: [],
      }),
    ),
    http.get(
      '*/api/v1/challenges/:challengeId/wods/:wodId/parts/:partId/leaderboard',
      ({ params, request }) => {
        const letter = params.partId === part(1).id ? 'a' : 'b';
        const division = new URL(request.url).searchParams.get('division');
        return HttpResponse.json<Leaderboard>({
          computed_at: computedAt,
          week: null,
          overall: null,
          categories: [
            ranking('men', `marc_${letter}`),
            ranking('women', `julie_${letter}`),
            ranking('scratch', `sofia_${letter}`),
          ].filter((ranked) => ranked.division === division),
        });
      },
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

/** The device is in `timeZone`. */
const device = (timeZone: string) => {
  const resolved = Intl.DateTimeFormat.prototype.resolvedOptions;
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(function (
    this: Intl.DateTimeFormat,
  ) {
    return { ...resolved.call(this), timeZone };
  });
};

/** Fran timed with a cap on A, at a load in kg on B. */
const scored: WOD = {
  ...fran,
  parts: [
    { ...part(1), score_type: 'time', time_cap_seconds: 600 },
    { ...part(2), score_type: 'load', load_unit: 'kg' },
  ],
};

/** The card of the part shown, named after it. */
const card = (name = 'Partie A') => screen.getByRole('group', { name });

/** The lines of the ranking shown, under its heading. */
const rows = async (heading = 'Podium') =>
  (
    await within(await screen.findByRole('region', { name: heading })).findAllByRole('listitem')
  ).map(({ textContent }) => textContent);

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
    const links = await screen.findAllByRole('link', { name: /^Classement du WOD du/ });
    expect(links.map((link) => link.getAttribute('href'))).toEqual(
      [fran, untitled].map(({ id }) => `${programPath}/${id}/ranking`),
    );
    expect(links[0]).toHaveAccessibleName('Classement du WOD du mardi 1 déc.');
    expect(links[0]).toHaveTextContent('Classement');
  });

  it('names the ranking link in English too', async () => {
    english();
    open(programPath);
    expect(
      await screen.findByRole('link', { name: 'Ranking of the WOD for Tuesday, Dec 1' }),
    ).toHaveTextContent('Ranking');
  });

  it('gives no ranking link in a week to come', async () => {
    open({ pathname: programPath, state: { week: 2 } });
    expect(await screen.findByText('Programme · Semaine 2')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Classement du WOD/ })).not.toBeInTheDocument();
  });

  it('keeps the ranking chosen from a part to the next', async () => {
    open(`${programPath}/${fran.id}/ranking`);
    expect(await screen.findByRole('heading', { level: 1, name: 'Fran' })).toBeInTheDocument();
    const main = screen.getByRole('main');
    expect(within(main).getByRole('link', { name: summary.title })).toHaveAttribute(
      'href',
      programPath,
    );
    expect(await rows()).toEqual(['1erSAsofia_a25 pts']);

    fireEvent.click(screen.getByRole('radio', { name: 'Femmes' }));
    expect(await rows()).toEqual(['1erJAjulie_a25 pts']);
    fireEvent.click(screen.getByRole('radio', { name: 'Partie B' }));
    expect(await rows()).toEqual(['1erJBjulie_b25 pts']);
    expect(screen.getByRole('radio', { name: 'Femmes' })).toBeChecked();
  });

  it('describes the part chosen, timed then at a load', async () => {
    open(`${programPath}/${fran.id}/ranking`, { wods: [scored] });
    await rows();
    expect(card()).toHaveTextContent(
      "A21-15-9Temps · cap 10 minLe plus rapide gagne ; dans Rx comme dans Scaled, qui n'a pas fini au cap passe après, aux reps. Rx passe devant Scaled.",
    );
    fireEvent.click(screen.getByRole('radio', { name: 'Partie B' }));
    await rows();
    expect(card('Partie B')).toHaveTextContent(
      'B21-15-9Charge · kgLa charge la plus lourde gagne. Rx passe devant Scaled.',
    );
  });

  it('says until when the points are provisional, naming the challenge time zone', async () => {
    device('Europe/Paris');
    open(`${programPath}/${fran.id}/ranking`);
    await rows();
    const podium = screen.getByRole('region', { name: 'Podium' });
    expect(within(podium).getByText('points provisoires')).toBeInTheDocument();
    expect(screen.getByText(/^Les points deviennent définitifs/)).toHaveTextContent(
      /^Les points deviennent définitifs lundi 7 décembre à 07 h\.heure .*de l’Est/,
    );
  });

  it('gives final points once the week is locked', async () => {
    open(`${programPath}/${fran.id}/ranking`, { computedAt: '2026-12-07T12:00:00Z' });
    expect(await rows()).toEqual(['1erSAsofia_a25 pts']);
    expect(screen.queryByText('points provisoires')).not.toBeInTheDocument();
    expect(screen.queryByText(/définitifs/)).not.toBeInTheDocument();
  });

  it('names a WOD by its day and offers no part choice for a single part', async () => {
    open(`${programPath}/${untitled.id}/ranking`, { wods: [{ ...untitled, parts: [part(1)] }] });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'WOD du jeudi 3 déc.' }),
    ).toBeInTheDocument();
    expect(await rows()).toEqual(['1erSAsofia_a25 pts']);
    expect(screen.queryByRole('radio', { name: /^Partie / })).not.toBeInTheDocument();
  });

  it('names a WOD and its parts in English too', async () => {
    english();
    open(`${programPath}/${untitled.id}/ranking`);
    expect(await screen.findByRole('radio', { name: 'Part B' })).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'WOD of Thursday, Dec 3' }),
    ).toBeInTheDocument();
    expect(await rows('Podium')).toEqual(['1stSAsofia_a25 pts']);
  });

  it('describes the part and when its points become final in English too', async () => {
    english();
    open(`${programPath}/${fran.id}/ranking`, { wods: [scored] });
    await rows();
    expect(card('Part A')).toHaveTextContent(/Time · 10 min capFastest wins; in Rx as in Scaled/);
    expect(screen.getByText('provisional points')).toBeInTheDocument();
    expect(screen.getByText(/^The points become final/)).toHaveTextContent(
      /^The points become final on Monday, December 7 at 7 AM\./,
    );
  });

  it('goes back to the week of the WOD, ranked once the challenge is finished', async () => {
    open(`${programPath}/${next.id}/ranking`, {
      shown: { ...challenge, status: 'finished', current_week: null },
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'Fran' })).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole('main')).getByRole('link', { name: summary.title }));
    expect(await screen.findByText('Programme · Semaine 2')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Classement du WOD du/ })).toHaveAttribute(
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
