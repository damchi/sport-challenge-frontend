import { fireEvent, render, screen, within } from '@testing-library/react';
import i18n from 'i18next';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { WOD } from '../../api/hooks/useChallenges';
import { mockAdminChallengeDetail, mockAdminChallenges } from '../../mocks/handlers';
import { server } from '../../mocks/server';
import { AppProviders } from '../../test/AppProviders';
import { createFakeAuth } from '../../test/fakeAuth';
import { AdminChallengeSheet } from './AdminChallengeSheet';

const first = mockAdminChallenges[0];
if (!first) throw new Error('Missing mocks');
const challenge = first;

const fran: WOD = {
  id: '7d1f0c4e-2b8a-4c55-9d3e-1a2b3c4d5e6f',
  day: '2026-11-02',
  title: 'Fran',
  description: '21-15-9 thrusters et tractions',
  parts: [],
};

/** Serves a challenge of `sport`, deleted or not, and its program: `wods`, counted by `list`. */
function serveProgram(sport: string, wods: WOD[], deletedAt: string | null = null) {
  const list = vi.fn(() => HttpResponse.json({ wods }));
  server.use(
    http.get('*/api/v1/admin/challenges/:challengeId', () =>
      HttpResponse.json({
        ...mockAdminChallengeDetail(challenge),
        reference_sport: sport,
        deleted_at: deletedAt,
      }),
    ),
    http.get('*/api/v1/challenges/:challengeId/wods', list),
  );
  return list;
}

function renderSheet() {
  const auth = createFakeAuth({ isAuthenticated: true, user: { id: 'auth0|1' } });
  const router = createMemoryRouter(
    [{ path: '/admin/challenges/:challengeId', element: <AdminChallengeSheet /> }],
    { initialEntries: [`/admin/challenges/${challenge.id}`] },
  );
  render(
    <AppProviders auth={auth}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
}

/** The program part of the sheet, once its heading is shown. */
async function program(name = 'Programme') {
  const heading = await screen.findByRole('heading', { level: 3, name });
  const part = heading.closest('section');
  if (!part) throw new Error('No program part');
  return within(part);
}

describe('AdminChallengeProgram', () => {
  it('lists the WODs of a CrossFit challenge by day', async () => {
    serveProgram('crossfit', [fran]);
    renderSheet();

    const part = await program();
    expect(
      await part.findByRole('heading', { level: 4, name: 'lundi 2 nov.' }),
    ).toBeInTheDocument();
    expect(part.getByText('Fran')).toBeInTheDocument();
    expect(part.getByText('21-15-9 thrusters et tractions')).toBeInTheDocument();
  });

  it('says, in English too, that no WOD is published', async () => {
    await i18n.changeLanguage('en');
    try {
      serveProgram('crossfit', []);
      renderSheet();

      const part = await program('Program');
      expect(await part.findByText('No WOD is published in this challenge.')).toBeInTheDocument();
    } finally {
      await i18n.changeLanguage('fr');
    }
  });

  it('reads the program again after a failure', async () => {
    serveProgram('crossfit', [fran]);
    server.use(
      http.get('*/api/v1/challenges/:challengeId/wods', () => HttpResponse.error(), { once: true }),
    );
    renderSheet();

    const part = await program();
    fireEvent.click(await part.findByRole('button', { name: 'Réessayer' }));
    expect(await part.findByText('Fran')).toBeInTheDocument();
  });

  it.each([
    ['not a CrossFit one', 'running', null],
    ['a deleted CrossFit one', 'crossfit', '2026-11-20T15:00:00Z'],
  ])('shows no program for a challenge %s', async (_case, sport, deletedAt) => {
    const list = serveProgram(sport, [], deletedAt);
    renderSheet();

    expect(
      await screen.findByRole('heading', { level: 2, name: challenge.title }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 3, name: 'Programme' })).toBeNull();
    expect(list).not.toHaveBeenCalled();
  });
});
