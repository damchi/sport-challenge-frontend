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
  kind: null,
  coach_note: null,
  format: 'for_time',
  variant: null,
  duration_seconds: null,
  time_cap_seconds: null,
  scoring: 'time',
  parts: [],
  editable: false,
  has_counting_result: false,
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

/** The sheet, `state` in its history entry (as `AdminWodEdit` or `AdminWodCreate` leaves it). */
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
    expect(part.getByText('For Time')).toBeInTheDocument();
  });

  it('shows the type of each WOD in big, with its duration, then its variant or time cap', async () => {
    const capped = { ...fran, time_cap_seconds: 600 };
    const deathBy: WOD = {
      ...fran,
      id: '7d1f0c4e-2b8a-4c55-9d3e-1a2b3c4d5e70',
      day: '2026-11-03',
      title: 'Burpees',
      format: 'emom',
      variant: 'death_by',
      duration_seconds: 720,
      scoring: 'rounds_reps',
    };
    serveProgram('crossfit', [capped, deathBy]);
    renderSheet();

    const part = await program();
    // The type, a heading under the day, then what sets it.
    expect(await part.findByRole('heading', { level: 5, name: 'For Time' })).toBeInTheDocument();
    expect(part.getByText('Time cap 10 min')).toBeInTheDocument();
    expect(part.getByRole('heading', { level: 5, name: /^EMOM 12.min$/ })).toBeInTheDocument();
    expect(part.getByText('Death by')).toBeInTheDocument();
  });

  it('links each WOD, scored in a locked week included, to its change', async () => {
    const fields = { description: 'For time', name: null, kind: null, coach_note: null };
    const locked = { id: 'b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e', position: 1, ...fields };
    // Untitled: named by its type and day.
    serveProgram('crossfit', [{ ...fran, title: null, parts: [{ ...locked, editable: false }] }]);
    renderSheet();

    const part = await program();
    const link = await part.findByRole('link', {
      name: 'Modifier le WOD For Time du lundi 2 nov.',
    });
    expect(link).toHaveAttribute('href', `/admin/challenges/${challenge.id}/wods/${fran.id}/edit`);
    expect(link).toHaveTextContent('Modifier');
  });

  it('links the addition of a WOD, past days included', async () => {
    serveProgram('crossfit', [fran]);
    renderSheet();

    const part = await program();
    const link = await part.findByRole('link', { name: 'Ajouter un WOD' });
    expect(link).toHaveAttribute('href', `/admin/challenges/${challenge.id}/wods/new`);
  });

  it('still links an addition once every day of the challenge has a WOD', async () => {
    serveProgram('crossfit', []);
    const detail = mockAdminChallengeDetail(challenge);
    const [week] = detail.weeks;
    if (!week) throw new Error('Missing week');
    // One week, from Monday 2 to Sunday 8 November in Montréal: each day has its WOD.
    const days = ['02', '03', '04', '05', '06', '07', '08'].map((date, index) => ({
      ...fran,
      id: `7d1f0c4e-2b8a-4c55-9d3e-1a2b3c4d5e6${index}`,
      day: `2026-11-${date}`,
    }));
    server.use(
      http.get('*/api/v1/admin/challenges/:challengeId', () =>
        HttpResponse.json({ ...detail, reference_sport: 'crossfit', weeks: [week] }),
      ),
      http.get('*/api/v1/challenges/:challengeId/wods', () => HttpResponse.json({ wods: days })),
    );
    renderSheet();

    const part = await program();
    expect(await part.findAllByRole('heading', { level: 4 })).toHaveLength(7);
    // A day takes several WODs.
    expect(part.getByRole('link', { name: 'Ajouter un WOD' })).toBeInTheDocument();
  });

  it.each([
    ['fr', 'Programme', 'Le WOD Fran est ajouté et les classements sont recalculés.'],
    ['en', 'Program', 'The WOD Fran is added and the rankings are recalculated.'],
  ])('says the WOD added, back on the sheet (%s)', async (language, title, message) => {
    await i18n.changeLanguage(language);
    try {
      serveProgram('crossfit', [fran]);
      const router = renderSheet({ addedWod: 'Fran' });

      const part = await program(title);
      const status = await part.findByText(message);
      await waitFor(() => expect(status).toHaveFocus());
      // Said once: the history entry no longer holds it.
      expect(router.state.location.state).toBeNull();
    } finally {
      await i18n.changeLanguage('fr');
    }
  });

  it.each([
    ['fr', 'Programme', 'Le WOD Fran est modifié et les classements sont recalculés.'],
    ['en', 'Program', 'The WOD Fran is changed and the rankings are recalculated.'],
  ])('says the WOD changed, back on the sheet (%s)', async (language, title, message) => {
    await i18n.changeLanguage(language);
    try {
      serveProgram('crossfit', [fran]);
      const router = renderSheet({ changedWod: 'Fran' });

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
    const fields = { description: 'For time', name: null, kind: null, coach_note: null };
    serveProgram('crossfit', [{ ...fran, parts: [{ ...locked, ...fields, editable: false }] }]);
    const sent = vi.fn();
    server.events.on('request:start', ({ request }) => {
      if (request.method === 'DELETE') sent(new URL(request.url).pathname);
    });
    renderSheet();

    const part = await program();
    fireEvent.click(await part.findByRole('button', { name: 'Supprimer le WOD Fran' }));
    await screen.findByRole('heading', { level: 2, name: 'Aperçu des changements' });
    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }));
    const dialog = screen.getByRole('dialog', { name: 'Supprimer le WOD ?' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Motif' }), {
      target: { value: 'Doublon' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Supprimer le WOD' }));

    const status = await screen.findByText(
      'Le WOD Fran est supprimé et les classements sont recalculés.',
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
      fireEvent.click(await part.findByRole('button', { name: 'Delete the WOD Fran' }));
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
