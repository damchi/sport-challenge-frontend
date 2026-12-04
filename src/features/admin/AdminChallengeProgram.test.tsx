import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18n from 'i18next';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { AdminCorrection } from '../../api/hooks/admin/useAdminCorrection';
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
  let published = wods;
  const list = vi.fn(() => HttpResponse.json({ wods: published }));
  // A deletion made (not previewed) takes the WOD out of the program.
  server.use(
    http.delete('*/api/v1/admin/challenges/:challengeId/wods/:wodId', async ({ request }) => {
      const body = (await request.json()) as { dry_run: boolean };
      if (!body.dry_run) published = [];
      return HttpResponse.json<AdminCorrection>({ dry_run: body.dry_run, challenges: [] });
    }),
  );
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

/** The sheet, `state` in its history entry (as `AdminWodEdit` leaves it). */
function renderSheet(state: unknown = null) {
  const auth = createFakeAuth({ isAuthenticated: true, user: { id: 'auth0|1' } });
  const router = createMemoryRouter(
    [{ path: '/admin/challenges/:challengeId', element: <AdminChallengeSheet /> }],
    { initialEntries: [{ pathname: `/admin/challenges/${challenge.id}`, state }] },
  );
  render(
    <AppProviders auth={auth}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return router;
}

/** The program part of the sheet, once its heading is shown. */
async function program(name = 'Programme') {
  const heading = await screen.findByRole('heading', { level: 3, name });
  const part = heading.closest('section');
  if (!part) throw new Error('No program part');
  return within(part);
}

describe('AdminChallengeProgram', () => {
  afterEach(() => server.events.removeAllListeners());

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

  it('links each WOD, scored in a locked week included, to its change', async () => {
    const fields = { description: 'For time', time_cap_seconds: null, load_unit: null };
    const locked = { id: 'b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e', position: 1, ...fields };
    serveProgram('crossfit', [
      { ...fran, parts: [{ ...locked, score_type: 'time', editable: false }] },
    ]);
    renderSheet();

    const part = await program();
    const link = await part.findByRole('link', { name: 'Modifier le WOD du lundi 2 nov.' });
    expect(link).toHaveAttribute('href', `/admin/challenges/${challenge.id}/wods/${fran.id}/edit`);
    expect(link).toHaveTextContent('Modifier');
  });

  it.each([
    ['fr', 'Programme', 'Le WOD du lundi 2 nov. est modifié et les classements sont recalculés.'],
    ['en', 'Program', 'The WOD of Monday, Nov 2 is changed and the rankings are recalculated.'],
  ])('says the WOD changed, back on the sheet (%s)', async (language, title, message) => {
    await i18n.changeLanguage(language);
    try {
      serveProgram('crossfit', [fran]);
      const router = renderSheet({ changedWod: fran.day });

      const part = await program(title);
      const status = await part.findByText(message);
      await waitFor(() => expect(status).toHaveFocus());
      // Said once: the history entry no longer holds it.
      expect(router.state.location.state).toBeNull();
    } finally {
      await i18n.changeLanguage('fr');
    }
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

  it('deletes a WOD, scored in a locked week: preview, reason, then the sheet again', async () => {
    // A part no longer editable: scored, or its week locked.
    const locked = { id: 'b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e', position: 1 };
    const fields = { description: 'For time', time_cap_seconds: null, load_unit: null };
    serveProgram('crossfit', [
      { ...fran, parts: [{ ...locked, ...fields, score_type: 'time', editable: false }] },
    ]);
    const sent = vi.fn();
    server.events.on('request:start', ({ request }) => {
      if (request.method === 'DELETE') sent(new URL(request.url).pathname);
    });
    renderSheet();

    const part = await program();
    fireEvent.click(await part.findByRole('button', { name: 'Supprimer le WOD du lundi 2 nov.' }));
    await screen.findByRole('heading', { level: 2, name: 'Aperçu des changements' });
    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }));
    const dialog = screen.getByRole('dialog', { name: 'Supprimer le WOD ?' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Motif' }), {
      target: { value: 'Doublon' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Supprimer le WOD' }));

    const status = await screen.findByText(
      'Le WOD du lundi 2 nov. est supprimé et les classements sont recalculés.',
    );
    await waitFor(() => expect(status).toHaveFocus());
    expect(await screen.findByText("Aucun WOD n'est publié dans ce défi.")).toBeInTheDocument();
    expect(sent).toHaveBeenCalledTimes(2);
    expect(sent).toHaveBeenCalledWith(`/api/v1/admin/challenges/${challenge.id}/wods/${fran.id}`);
  });

  it('says, in English too, by its button why the deletion was refused', async () => {
    await i18n.changeLanguage('en');
    try {
      serveProgram('crossfit', [fran]);
      server.use(
        http.delete('*/api/v1/admin/challenges/:challengeId/wods/:wodId', () =>
          HttpResponse.json({ error: { code: 'wod_not_found', message: 'gone' } }, { status: 404 }),
        ),
      );
      renderSheet();

      const part = await program('Program');
      fireEvent.click(await part.findByRole('button', { name: 'Delete the WOD of Monday, Nov 2' }));
      expect(await part.findByRole('alert')).toHaveTextContent('This WOD no longer exists.');
      expect(screen.queryByText('gone')).toBeNull();
    } finally {
      await i18n.changeLanguage('fr');
    }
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
