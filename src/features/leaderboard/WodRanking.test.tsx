import { fireEvent, render, screen, within } from '@testing-library/react';
import { http, HttpResponse, type RequestHandler } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { ChallengeDetail, WOD } from '../../api/hooks/useChallenges';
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
  score_type: null,
  time_cap_seconds: null,
  load_unit: null,
  editable: true,
});
const fran: WOD = {
  id: '00000000-0000-4000-8000-0000000000f1',
  day: '2026-12-01',
  title: 'Fran',
  description: 'Pour le temps',
  format: 'for_time',
  variant: null,
  duration_seconds: null,
  time_cap_seconds: 600,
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

  it('shows the WOD under its title, with the way back to the program', async () => {
    open(`${programPath}/${fran.id}/ranking`);
    expect(await screen.findByRole('heading', { level: 1, name: 'Fran' })).toBeInTheDocument();
    const main = screen.getByRole('main');
    expect(within(main).getByRole('link', { name: summary.title })).toHaveAttribute(
      'href',
      programPath,
    );
    expect(within(main).getByText('For Time · cap 10 min')).toBeInTheDocument();
    expect(within(main).getByText('Pour le temps')).toBeInTheDocument();
    expect(within(main).getAllByText('21-15-9')).toHaveLength(2);
    // The title is the page's only.
    expect(within(main).getAllByText('Fran')).toHaveLength(1);
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Podium' })).not.toBeInTheDocument();
  });

  it('names a WOD by its day', async () => {
    open(`${programPath}/${untitled.id}/ranking`);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'WOD du jeudi 3 déc.' }),
    ).toBeInTheDocument();
  });

  it('names a WOD by its day in English too', async () => {
    english();
    open(`${programPath}/${untitled.id}/ranking`);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'WOD of Thursday, Dec 3' }),
    ).toBeInTheDocument();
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
