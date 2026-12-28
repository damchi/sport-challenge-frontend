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

// In the first week (locked): a result of it counts, and another WOD the next
// day, none of whose results counts.
const fran: WOD = {
  id: '00000000-0000-4000-8000-000000000001',
  day: '2026-11-03',
  title: 'Fran',
  coach_note: 'Rythme régulier',
  format: 'for_time',
  variant: null,
  duration_seconds: null,
  time_cap_seconds: null,
  max_unit: null,
  scoring: 'time',
  editable: false,
  has_counting_result: true,
  my_result_activity_id: null,
  parts: [{ exercises: [{ code: 'thruster', unit: 'reps', quantity: { men: 21 } }] }],
  start_interval_seconds: null,
};
const other: WOD = {
  ...fran,
  id: '00000000-0000-4000-8000-000000000002',
  day: '2026-11-04',
  has_counting_result: false,
  my_result_activity_id: null,
};
// In the third week, editable.
const cindy: WOD = {
  ...fran,
  id: '00000000-0000-4000-8000-000000000003',
  day: '2026-11-17',
  editable: true,
  has_counting_result: false,
  my_result_activity_id: null,
};

// Scored, a Max with its time given.
const timedMax: WOD = {
  ...fran,
  id: '00000000-0000-4000-8000-000000000004',
  format: 'max',
  duration_seconds: 600,
  max_unit: 'cm',
  scoring: 'max',
  parts: [{ exercises: [{ code: 'box_jump', unit: 'reps' }] }],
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
      HttpResponse.json({ wods: [fran, other, cindy, timedMax] }),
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

  it('adds a part to a scored WOD of a locked week', async () => {
    const { sent } = open();
    await screen.findByRole('heading', { level: 2, name: 'Modifier le WOD Fran' });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter une partie' }));
    const second = within(screen.getByRole('region', { name: 'Partie 2' }));
    fireEvent.change(second.getByRole('textbox', { name: 'Nombre de séries' }), {
      target: { value: '3' },
    });
    fireEvent.click(second.getByRole('button', { name: '+ Ajouter un exercice' }));
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Box jumps' }));
    fireEvent.click(screen.getByRole('button', { name: "Ajouter l'exercice" }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Reps, hommes, Box jumps' }), {
      target: { value: '15' },
    });
    fireEvent.click(previewButton());

    await waitFor(() =>
      expect(sent[0]).toMatchObject({
        dry_run: true,
        parts: [
          fran.parts[0],
          { rounds: 3, exercises: [{ code: 'box_jump', quantity: { men: 15 } }] },
        ],
      }),
    );
  });

  it('opens an editable WOD on every day of the challenge, past included', async () => {
    open(cindy.id);
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Modifier le WOD Fran' }),
    ).toBeInTheDocument();
    const days = dayOptions();
    expect(days).toHaveLength(28);
    // The day of another WOD too: a day takes several.
    expect(days).toEqual(expect.arrayContaining(['2026-11-02', '2026-11-04']));
    expect(screen.getByLabelText('Jour')).toHaveAccessibleDescription(
      /^Chaque WOD se fait n'importe quel jour de sa semaine\./,
    );
  });

  it.each([
    [
      'with a counting result',
      fran,
      '2026-11-04',
      /^Un résultat de ce WOD compte déjà\u00a0: hors de sa semaine, le déplacement est refusé\./,
    ],
    [
      'of a locked week without one',
      other,
      '2026-11-03',
      /^Chaque WOD se fait n'importe quel jour de sa semaine\./,
    ],
  ])(
    'offers a WOD %s every day of the challenge, no field locked',
    async (_case, wod, otherDay, hint) => {
      open(wod.id);
      const day = await screen.findByLabelText('Jour');
      expect(day).toBeEnabled();
      expect(day).toHaveValue(wod.day);
      const days = dayOptions();
      expect(days).toHaveLength(28);
      // Out of its week, past and to come, the day of another WOD too; the server judges the move.
      expect(days).toEqual(expect.arrayContaining([wod.day, otherDay, '2026-11-16', '2026-11-29']));
      // Not to the end: the line of the challenge's zone follows.
      expect(day).toHaveAccessibleDescription(hint);
      // Its format and texts, as for its creators before a result counts.
      expect(screen.getByRole('radio', { name: 'For Time' })).toBeEnabled();
      expect(screen.getByRole('textbox', { name: 'Nom du WOD (facultatif)' })).toBeEnabled();
      expect(screen.getByRole('textbox', { name: 'Note du coach (facultatif)' })).toHaveValue(
        'Rythme régulier',
      );
    },
  );

  it('previews a scored WOD of another format and texts, then makes the change with the reason', async () => {
    const { sent, router } = open();
    // Never locked for an admin.
    const amrap = await screen.findByRole('radio', { name: 'AMRAP' });
    expect(amrap).toBeEnabled();
    expect(screen.queryByText(/son type ne change plus/)).not.toBeInTheDocument();
    fireEvent.click(amrap);
    const given = await screen.findByRole('group', { name: 'Temps imparti' });
    // Fran is scored: still free for an admin.
    expect(within(given).getByRole('textbox', { name: 'Minutes' })).toBeEnabled();
    fireEvent.change(within(given).getByRole('textbox', { name: 'Minutes' }), {
      target: { value: '20' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'Note du coach (facultatif)' }), {
      target: { value: '' },
    });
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
    // The coach note emptied, sent as none.
    expect(sent[0]).not.toHaveProperty('coach_note');

    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }));
    const dialog = screen.getByRole('dialog', { name: 'Modifier le WOD\u00a0?' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Motif' }), {
      target: { value: 'Type corrigé' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer la modification' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(sheet));
    // The sheet says which WOD is changed, by its name as sent.
    expect(router.state.location.state).toEqual({ changedWod: 'Fran' });
    expect(sent[1]).toMatchObject({ dry_run: false, reason: 'Type corrigé' });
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

  it('keeps the time given of a scored Max editable for an admin, and sends it (Q-Y)', async () => {
    const { sent } = open(timedMax.id);
    const group = await screen.findByRole('group', { name: 'Temps imparti (facultatif)' });
    const minutes = within(group).getByRole('textbox', { name: 'Minutes' });
    expect(minutes).toHaveValue('10');
    expect(minutes).toBeEnabled();
    expect(within(group).getByRole('textbox', { name: 'Secondes' })).toBeEnabled();
    expect(screen.getByRole('radio', { name: 'AMRAP' })).toBeEnabled();
    // Its exercise and sets too (Q-AI is the creators').
    expect(screen.getByRole('button', { name: "Retirer l'exercice 1, Box jumps" })).toBeEnabled();
    expect(screen.getByRole('textbox', { name: 'Séries' })).toBeEnabled();
    expect(screen.queryByText(/ses exercices ne changent plus/)).toBeNull();
    fireEvent.change(minutes, { target: { value: '12' } });
    fireEvent.click(previewButton());
    await screen.findByRole('heading', { level: 2, name: 'Aperçu des changements' });
    expect(sent[0]).toMatchObject({ format: 'max', max_unit: 'cm', duration_seconds: 720 });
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

  it('reloads the program after a WOD scored meanwhile, every day still offered', async () => {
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
    const dialog = screen.getByRole('dialog', { name: 'Modifier le WOD\u00a0?' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Motif' }), {
      target: { value: 'Mauvais jour' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer la modification' }));
    await within(dialog).findByText(/il ne change de jour que dans la semaine de ces scores/);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Modifier la saisie' }));

    const day = await screen.findByLabelText('Jour');
    expect(day).toHaveAccessibleDescription(/^Un résultat de ce WOD compte déjà/);
    expect(dayOptions()).toHaveLength(28);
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
        await screen.findByRole('heading', { level: 2, name: 'Change the WOD Fran' }),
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
