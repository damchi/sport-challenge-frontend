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

const part = (letter: string, position: number, editable = false): WOD['parts'][number] => ({
  id: `00000000-0000-4000-8000-0000000000a${position}`,
  position,
  description: `Partie ${letter}`,
  ...{ name: null, kind: null, coach_note: null },
  editable,
});
// In the first week (locked): a result of it counts, and another WOD the next
// day, none of whose results counts.
const fran: WOD = {
  id: '00000000-0000-4000-8000-000000000001',
  day: '2026-11-03',
  title: 'Fran',
  description: 'Pour le temps',
  kind: null,
  coach_note: null,
  format: 'for_time',
  variant: null,
  duration_seconds: null,
  time_cap_seconds: null,
  scoring: 'time',
  parts: [part('A', 1), part('B', 2)],
  editable: false,
  has_counting_result: true,
};
const other: WOD = {
  ...fran,
  id: '00000000-0000-4000-8000-000000000002',
  day: '2026-11-04',
  has_counting_result: false,
};
// In the third week, every part editable.
const cindy: WOD = {
  ...fran,
  id: '00000000-0000-4000-8000-000000000003',
  day: '2026-11-17',
  parts: [part('A', 1, true)],
  editable: true,
  has_counting_result: false,
};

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
      HttpResponse.json({ wods: [fran, other, cindy] }),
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
  const dayOptions = () =>
    within(screen.getByLabelText('Jour'))
      .getAllByRole('option')
      .map((option) => option.getAttribute('value'));

  it('opens a WOD with every part editable on the free days of the challenge, past included', async () => {
    open(cindy.id);
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Modifier le WOD du mardi 17 nov.' }),
    ).toBeInTheDocument();
    const days = dayOptions();
    expect(days).toHaveLength(26);
    expect(days).toContain('2026-11-02');
    expect(days).not.toContain('2026-11-04');
    expect(screen.getByLabelText('Jour')).toHaveAccessibleDescription(
      /^Chaque WOD se fait n'importe quel jour de sa semaine\./,
    );
  });

  it.each([
    [
      'with a counting result',
      fran,
      '2026-11-04',
      /^Un résultat de ce WOD compte déjà : hors de sa semaine, le déplacement est refusé\./,
    ],
    [
      'of a locked week without one',
      other,
      '2026-11-03',
      /^Chaque WOD se fait n'importe quel jour de sa semaine\./,
    ],
  ])(
    'offers a WOD %s every free day of the challenge, no field locked',
    async (_case, wod, taken, hint) => {
      open(wod.id);
      const day = await screen.findByLabelText('Jour');
      expect(day).toBeEnabled();
      expect(day).toHaveValue(wod.day);
      const days = dayOptions();
      expect(days).toHaveLength(26);
      // Out of its week, past and to come; the server judges the move.
      expect(days).toEqual(expect.arrayContaining([wod.day, '2026-11-16', '2026-11-29']));
      expect(days).not.toContain(taken);
      // Not to the end: the line of the challenge's zone follows.
      expect(day).toHaveAccessibleDescription(hint);
      expect(screen.getByRole('button', { name: 'Retirer la partie A' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Ajouter une partie' })).toBeInTheDocument();
      // The name, kind and coach note of a part, as for its creators.
      const partA = within(screen.getByRole('region', { name: 'Partie A' }));
      expect(partA.getByRole('textbox', { name: 'Nom (facultatif)' })).toBeEnabled();
      expect(partA.getByRole('button', { name: 'Metcon' })).toBeEnabled();
      expect(partA.getByRole('textbox', { name: 'Note du coach (facultatif)' })).toBeEnabled();
    },
  );

  it('previews a scored WOD of another format, a part moved, then makes the change with the reason', async () => {
    const { sent, router } = open();
    const partA = within(await screen.findByRole('region', { name: 'Partie A' }));
    // Never locked for an admin.
    const amrap = screen.getByRole('radio', { name: 'AMRAP' });
    expect(amrap).toBeEnabled();
    expect(screen.queryByText(/son type ne change plus/)).not.toBeInTheDocument();
    fireEvent.click(amrap);
    const given = await screen.findByRole('group', { name: 'Temps imparti' });
    // Fran is scored: still free for an admin.
    expect(within(given).getByRole('textbox', { name: 'Minutes' })).toBeEnabled();
    fireEvent.change(within(given).getByRole('textbox', { name: 'Minutes' }), {
      target: { value: '20' },
    });
    fireEvent.click(partA.getByRole('button', { name: 'Descendre la partie A' }));
    // Moved within its week.
    fireEvent.change(screen.getByLabelText('Jour'), { target: { value: '2026-11-05' } });
    fireEvent.click(previewButton());

    await screen.findByRole('heading', { level: 2, name: 'Aperçu des changements' });
    expect(sent[0]).toMatchObject({
      dry_run: true,
      format: 'amrap',
      duration_seconds: 1200,
      day: '2026-11-05',
      title: 'Fran',
    });
    expect(sent[0]).not.toHaveProperty('reason');
    // Each part keeps its id at its new place.
    expect(sent[0]?.parts).toEqual([
      { id: part('B', 2).id, description: 'Partie B' },
      { id: part('A', 1).id, description: 'Partie A' },
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }));
    const dialog = screen.getByRole('dialog', { name: 'Modifier le WOD ?' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Motif' }), {
      target: { value: 'Type corrigé' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer la modification' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(sheet));
    // The sheet says which WOD is changed, on its new day.
    expect(router.state.location.state).toEqual({ changedWod: '2026-11-05' });
    expect(sent[1]).toMatchObject({ dry_run: false, reason: 'Type corrigé' });
    expect(sent[1]?.parts).toEqual(sent[0]?.parts);
  });

  it('previews a scored WOD made an EMOM, its variant and duration free', async () => {
    const { sent } = open();
    fireEvent.click(await screen.findByRole('radio', { name: 'EMOM' }));
    // Fran is scored: still free for an admin.
    const variant = screen.getByRole('radio', { name: 'Death by' });
    expect(variant).toBeEnabled();
    const duration = screen.getByRole('textbox', { name: 'Durée' });
    expect(duration).toBeEnabled();
    fireEvent.click(variant);
    fireEvent.change(duration, { target: { value: '12' } });
    fireEvent.click(previewButton());
    await screen.findByRole('heading', { level: 2, name: 'Aperçu des changements' });
    const settings = { format: 'emom', variant: 'death_by', duration_seconds: 720 };
    expect(sent[0]).toMatchObject(settings);
  });

  it('previews a scored WOD made a Tabata, its variant free', async () => {
    const { sent } = open();
    fireEvent.click(await screen.findByRole('radio', { name: 'Tabata' }));
    // Fran is scored: still free for an admin.
    const variant = screen.getByRole('radio', { name: 'Pire intervalle' });
    expect(variant).toBeEnabled();
    fireEvent.click(variant);
    fireEvent.click(previewButton());
    await screen.findByRole('heading', { level: 2, name: 'Aperçu des changements' });
    expect(sent[0]).toMatchObject({ format: 'tabata', variant: 'lowest_interval' });
  });

  it('opens the form again with the entry sent, back from the preview', async () => {
    open();
    const title = await screen.findByRole('textbox', { name: /Nom du WOD/ });
    fireEvent.change(title, { target: { value: 'Fran modifié' } });
    fireEvent.click(previewButton());
    fireEvent.click(await screen.findByRole('button', { name: 'Modifier la saisie' }));
    expect(await screen.findByRole('textbox', { name: /Nom du WOD/ })).toHaveValue('Fran modifié');
  });

  const leaveDialog = () => screen.queryByRole('dialog', { name: /^Quitter la saisie du WOD/ });
  const leaving = {
    cancel: () => fireEvent.click(screen.getByRole('link', { name: 'Annuler' })),
    'back link': () => fireEvent.click(screen.getByRole('link', { name: challenge.title })),
    navigation: (router: ReturnType<typeof open>['router']) => void router.navigate(sheet),
  };

  it.each(Object.entries(leaving))(
    'asks before leaving by %s an entry back from the preview, untouched since',
    async (_way, leave) => {
      const { router } = open();
      await screen.findByRole('textbox', { name: /Nom du WOD/ });
      fireEvent.click(previewButton());
      fireEvent.click(await screen.findByRole('button', { name: 'Modifier la saisie' }));
      await screen.findByRole('textbox', { name: /Nom du WOD/ });
      leave(router);
      expect(
        await screen.findByRole('dialog', { name: /^Quitter la saisie du WOD/ }),
      ).toBeInTheDocument();
      expect(router.state.location.pathname).not.toBe(sheet);
    },
  );

  it.each(Object.entries(leaving))(
    'leaves by %s with nothing changed, without asking',
    async (_way, leave) => {
      const { router } = open();
      await screen.findByRole('textbox', { name: /Nom du WOD/ });
      leave(router);
      await waitFor(() => expect(router.state.location.pathname).toBe(sheet));
      expect(leaveDialog()).not.toBeInTheDocument();
    },
  );

  it('previews a scored WOD moved out of its week, once the server accepts', async () => {
    const { sent } = open();
    fireEvent.change(await screen.findByLabelText('Jour'), { target: { value: '2026-11-16' } });
    fireEvent.click(previewButton());
    await screen.findByRole('heading', { level: 2, name: 'Aperçu des changements' });
    expect(sent[0]).toMatchObject({ dry_run: true, day: '2026-11-16' });
  });

  it('says under the day why a scored WOD does not move out of its week', async () => {
    open(fran.id, () =>
      HttpResponse.json(
        { error: { code: 'wod_session_separated', message: 'Separated' } },
        { status: 422 },
      ),
    );
    const day = await screen.findByLabelText('Jour');
    fireEvent.change(day, { target: { value: '2026-11-16' } });
    fireEvent.click(previewButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ce WOD garde des scores qui comptent : il ne change de jour que dans la semaine de ces scores',
    );
    expect(day).toHaveAccessibleDescription(
      /il ne change de jour que dans la semaine de ces scores/,
    );
    expect(day).toHaveFocus();
    expect(previewButton()).toBeEnabled();
  });

  it('keeps a day taken meanwhile under the day, even for a scored WOD', async () => {
    open(fran.id, () =>
      HttpResponse.json({ error: { code: 'wod_day_taken', message: '' } }, { status: 409 }),
    );
    const day = await screen.findByLabelText('Jour');
    fireEvent.change(day, { target: { value: '2026-11-16' } });
    fireEvent.click(previewButton());
    await waitFor(() => expect(day).toHaveAccessibleDescription(/Ce jour a déjà un WOD\./));
    expect(day).toHaveFocus();
  });

  it('says another type of a WOD whose result counts is refused, in admin words', async () => {
    open(fran.id, () =>
      HttpResponse.json({ error: { code: 'wod_scored', message: '' } }, { status: 422 }),
    );
    fireEvent.click(await screen.findByRole('radio', { name: 'AMRAP' }));
    const given = await screen.findByRole('group', { name: 'Temps imparti' });
    fireEvent.change(within(given).getByRole('textbox', { name: 'Minutes' }), {
      target: { value: '20' },
    });
    fireEvent.click(previewButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Un résultat de ce WOD compte déjà : son type et sa variante ne changent plus',
    );
  });

  it('reloads the program after a WOD scored meanwhile, every free day still offered', async () => {
    let sendings = 0;
    open(cindy.id, () =>
      (sendings += 1) === 1
        ? HttpResponse.json<AdminCorrection>({ dry_run: true, challenges: [] })
        : HttpResponse.json(
            { error: { code: 'wod_session_separated', message: 'Separated' } },
            { status: 422 },
          ),
    );
    fireEvent.change(await screen.findByLabelText('Jour'), { target: { value: '2026-11-02' } });
    fireEvent.click(previewButton());
    fireEvent.click(await screen.findByRole('button', { name: 'Continuer' }));
    // A participant scores Cindy meanwhile.
    server.use(
      http.get('*/api/v1/challenges/:challengeId/wods', () =>
        HttpResponse.json({ wods: [fran, other, { ...cindy, has_counting_result: true }] }),
      ),
    );
    const dialog = screen.getByRole('dialog', { name: 'Modifier le WOD ?' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Motif' }), {
      target: { value: 'Mauvais jour' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer la modification' }));
    await within(dialog).findByText(/il ne change de jour que dans la semaine de ces scores/);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Modifier la saisie' }));

    const day = await screen.findByLabelText('Jour');
    expect(day).toHaveAccessibleDescription(/^Un résultat de ce WOD compte déjà/);
    expect(dayOptions()).toHaveLength(26);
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
      expect(
        screen.getByText(
          'A result of this WOD already counts: out of its week, the move is refused.',
        ),
      ).toBeInTheDocument();
    } finally {
      await i18n.changeLanguage('fr');
    }
  });
});
