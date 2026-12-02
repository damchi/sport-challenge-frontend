import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { ChallengeDetail } from '../../../api/hooks/useChallenges';
import { mockChallengeDetail, mockChallenges, mockMe } from '../../../mocks/handlers';
import { server } from '../../../mocks/server';
import { routes } from '../../../routes/routes';
import { AppProviders } from '../../../test/AppProviders';
import { createFakeAuth } from '../../../test/fakeAuth';

const summary = mockChallenges[1];
if (!summary) throw new Error('No mock challenge');
const programPath = `/challenges/${summary.id}/program`;
// Created by the user; its single week starts on November 30 in Montréal.
const challenge: ChallengeDetail = {
  ...mockChallengeDetail(summary),
  title: 'Hiver à la box',
  reference_sport: 'crossfit',
  my_role: 'creator',
  timezone: 'America/Montreal',
  weeks: [{ number: 1, starts_at: '2026-11-30T05:00:00Z', ends_at: '2026-12-07T05:00:00Z' }],
};
const refusal = (status: number) =>
  HttpResponse.json({ error: { code: 'not_found', message: '' } }, { status });

function open(detail: Partial<ChallengeDetail> | Response, ...answers: Response[]) {
  const list = vi.fn(() => answers.shift() ?? HttpResponse.json({ wods: [] }));
  server.use(
    http.get('*/api/v1/challenges/:challengeId', () =>
      detail instanceof Response ? detail : HttpResponse.json({ ...challenge, ...detail }),
    ),
    http.get('*/api/v1/challenges/:challengeId/wods', list),
  );
  const router = createMemoryRouter(routes, { initialEntries: [`${programPath}/new`] });
  render(
    <AppProviders auth={createFakeAuth({ isAuthenticated: true, user: { id: 'auth0|1' } })}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return list;
}

describe('WodCreate', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-02T15:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('opens to a creator, even after abandoning, with the way back', async () => {
    open({ my_status: 'abandoned' });
    expect(await screen.findByRole('heading', { name: 'Ajouter un WOD' })).toBeInTheDocument();
    const back = screen.getByRole('link', { name: 'Hiver à la box' });
    expect(back).toHaveAttribute('href', programPath);
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
    expect(screen.queryByText(/Aucun jour libre/)).not.toBeInTheDocument();
  });

  it.each([
    { my_role: 'participant' },
    { my_role: 'abandoned' },
    { reference_sport: 'run' },
  ] as const)('is refused with %o, nothing more asked', async (detail) => {
    const list = open(detail);
    expect(await screen.findByText("Tu n'as pas accès à cette page.")).toBeInTheDocument();
    expect(list).not.toHaveBeenCalled();
  });

  it('shows a missing challenge, or a program no longer open', async () => {
    open(refusal(404));
    expect(await screen.findByRole('heading', { name: 'Défi introuvable' })).toBeInTheDocument();
    open({}, refusal(404));
    expect(await screen.findByText("Ce programme n'est pas disponible.")).toBeInTheDocument();
  });

  it('says when no day is free, in English too', async () => {
    server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language: 'en' })));
    vi.setSystemTime(new Date('2026-12-07T05:00:00Z'));
    open({});
    expect(await screen.findByText('No free day for a new WOD.')).toBeInTheDocument();
  });

  it('asks again after an error', async () => {
    const list = open({}, refusal(500));
    fireEvent.click(await screen.findByRole('button', { name: 'Réessayer' }));
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull());
  });
});
