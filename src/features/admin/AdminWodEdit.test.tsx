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
import { AdminWodEdit } from './AdminWodEdit';

const first = mockAdminChallenges[0];
if (!first) throw new Error('No mock challenge');
const challenge = first;
const sheet = `/admin/challenges/${challenge.id}`;

const part = (letter: string, position: number): WOD['parts'][number] => ({
  id: `00000000-0000-4000-8000-0000000000a${position}`,
  position,
  description: `Partie ${letter}`,
  score_type: 'time',
  time_cap_seconds: 600,
  load_unit: null,
  editable: false,
});
// Scored, in the first week (locked), and another WOD the next day.
const fran: WOD = {
  id: '00000000-0000-4000-8000-000000000001',
  day: '2026-11-03',
  title: 'Fran',
  description: 'Pour le temps',
  parts: [part('A', 1), part('B', 2)],
};
const other: WOD = { ...fran, id: '00000000-0000-4000-8000-000000000002', day: '2026-11-04' };

/**
 * Serves the challenge, deleted at `deletedAt` or not, its WODs and the change,
 * answered by `answer`; gives the bodies sent.
 */
function open(wodId = fran.id, answer?: () => Response, deletedAt: string | null = null) {
  const sent: Record<string, unknown>[] = [];
  server.use(
    http.get('*/api/v1/admin/challenges/:challengeId', () =>
      HttpResponse.json({
        ...mockAdminChallengeDetail(challenge),
        reference_sport: 'crossfit',
        deleted_at: deletedAt,
      }),
    ),
    http.get('*/api/v1/challenges/:challengeId/wods', () =>
      HttpResponse.json({ wods: [fran, other] }),
    ),
    http.patch('*/api/v1/admin/challenges/:challengeId/wods/:wodId', async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      sent.push(body);
      return (
        answer?.() ??
        HttpResponse.json<AdminCorrection>({ dry_run: body.dry_run === true, challenges: [] })
      );
    }),
  );
  const router = createMemoryRouter(
    [
      { path: '/admin/challenges/:challengeId/wods/:wodId/edit', element: <AdminWodEdit /> },
      { path: '/admin/challenges/:challengeId', element: <p>Fiche du défi</p> },
    ],
    { initialEntries: [`${sheet}/wods/${wodId}/edit`] },
  );
  render(
    <AppProviders auth={createFakeAuth({ isAuthenticated: true, user: { id: 'auth0|1' } })}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return { sent, router };
}

const previewButton = () => screen.getByRole('button', { name: "Voir l'aperçu" });

describe('AdminWodEdit', () => {
  it('opens the scored WOD filled, no field locked, on the free days past included', async () => {
    open();
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Modifier le WOD du mardi 3 nov.' }),
    ).toBeInTheDocument();
    const day = screen.getByLabelText('Jour');
    expect(day).toBeEnabled();
    expect(day).toHaveValue('2026-11-03');
    const days = within(day)
      .getAllByRole('option')
      .map((option) => option.getAttribute('value'));
    expect(days).toHaveLength(27);
    expect(days).toContain('2026-11-02');
    expect(days).not.toContain('2026-11-04');
    expect(screen.getByRole('button', { name: 'Retirer la partie A' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ajouter une partie' })).toBeInTheDocument();
  });

  it('previews a part moved and of another type, then makes the change with the reason', async () => {
    const { sent, router } = open();
    const partA = within(await screen.findByRole('region', { name: 'Partie A' }));
    fireEvent.click(partA.getByRole('radio', { name: 'Reps' }));
    fireEvent.click(partA.getByRole('button', { name: 'Descendre la partie A' }));
    // Moved within its week.
    fireEvent.change(screen.getByLabelText('Jour'), { target: { value: '2026-11-05' } });
    fireEvent.click(previewButton());

    await screen.findByRole('heading', { level: 2, name: 'Aperçu des changements' });
    expect(sent[0]).toMatchObject({ dry_run: true, day: '2026-11-05', title: 'Fran' });
    expect(sent[0]).not.toHaveProperty('reason');
    // Each part keeps its id at its new place; the server deletes the scores of B's new type.
    expect(sent[0]?.parts).toEqual([
      { id: part('B', 2).id, description: 'Partie B', score_type: 'time', time_cap_seconds: 600 },
      { id: part('A', 1).id, description: 'Partie A', score_type: 'reps' },
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }));
    const dialog = screen.getByRole('dialog', { name: 'Modifier le WOD ?' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Motif' }), {
      target: { value: 'Type de score corrigé' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer la modification' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(sheet));
    // The sheet says which WOD is changed, on its new day.
    expect(router.state.location.state).toEqual({ changedWod: '2026-11-05' });
    expect(sent[1]).toMatchObject({ dry_run: false, reason: 'Type de score corrigé' });
    expect(sent[1]?.parts).toEqual(sent[0]?.parts);
  });

  it('opens the form again with the entry sent, back from the preview', async () => {
    open();
    const title = await screen.findByRole('textbox', { name: /Nom du WOD/ });
    fireEvent.change(title, { target: { value: 'Fran modifié' } });
    fireEvent.click(previewButton());
    fireEvent.click(await screen.findByRole('button', { name: 'Modifier la saisie' }));
    expect(await screen.findByRole('textbox', { name: /Nom du WOD/ })).toHaveValue('Fran modifié');
  });

  it('says why a scored WOD does not move to another week', async () => {
    open(fran.id, () =>
      HttpResponse.json(
        { error: { code: 'wod_session_separated', message: 'Separated' } },
        { status: 422 },
      ),
    );
    fireEvent.change(await screen.findByLabelText('Jour'), { target: { value: '2026-11-20' } });
    fireEvent.click(previewButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ce WOD a déjà des scores : il ne change de jour que dans la semaine de ces scores',
    );
    expect(previewButton()).toBeEnabled();
  });

  it('says a deleted challenge is restored first', async () => {
    open(fran.id, undefined, '2026-11-20T15:00:00Z');
    expect(await screen.findByText(/Ce défi est supprimé : restaure-le/)).toBeInTheDocument();
  });

  it('says a WOD not found', async () => {
    open('00000000-0000-4000-8000-000000000009');
    expect(await screen.findByText("Ce WOD n'existe plus.")).toBeInTheDocument();
  });

  it('speaks English', async () => {
    await i18n.changeLanguage('en');
    try {
      open();
      expect(
        await screen.findByRole('heading', { level: 2, name: /^Change the WOD of/ }),
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'See the preview' })).toBeInTheDocument();
    } finally {
      await i18n.changeLanguage('fr');
    }
  });
});
