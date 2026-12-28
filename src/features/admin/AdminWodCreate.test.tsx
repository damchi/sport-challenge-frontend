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
import { AdminWodCreate } from './AdminWodCreate';

const first = mockAdminChallenges[0];
if (!first) throw new Error('No mock challenge');
const challenge = first;
const sheet = `/admin/challenges/${challenge.id}`;

// In the first week, judged and locked.
const fran: WOD = {
  id: '00000000-0000-4000-8000-000000000001',
  day: '2026-11-03',
  title: 'Fran',
  coach_note: null,
  format: 'for_time',
  variant: null,
  duration_seconds: null,
  time_cap_seconds: null,
  max_unit: null,
  scoring: 'time',
  editable: false,
  has_counting_result: false,
  my_result_activity_id: null,
  parts: [],
  start_interval_seconds: null,
};

/** Serves a challenge of `sport` with Fran, and the WOD added, answered by `answer`; gives the bodies sent. */
function open(answer?: () => Response, sport = 'crossfit') {
  const sent: Record<string, unknown>[] = [];
  server.use(
    http.get('*/api/v1/admin/challenges/:challengeId', () =>
      HttpResponse.json({ ...mockAdminChallengeDetail(challenge), reference_sport: sport }),
    ),
    http.get('*/api/v1/challenges/:challengeId/wods', () => HttpResponse.json({ wods: [fran] })),
    http.post('*/api/v1/admin/challenges/:challengeId/wods', async ({ request }) => {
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
      { path: '/admin/challenges/:challengeId/wods/new', element: <AdminWodCreate /> },
      { path: '/admin/challenges/:challengeId', element: <p>Fiche du défi</p> },
    ],
    { initialEntries: [`${sheet}/wods/new`] },
  );
  render(
    <AppProviders auth={createFakeAuth({ isAuthenticated: true, user: { id: 'auth0|1' } })}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return { sent, router };
}

/** Writes a Tabata of a row on `day`, with its coach note, then asks for the preview. */
async function fillAndPreview(day = '2026-11-02', title = 'Grace') {
  fireEvent.change(await screen.findByLabelText('Jour'), { target: { value: day } });
  fireEvent.change(screen.getByRole('textbox', { name: /Nom du WOD/ }), {
    target: { value: title },
  });
  fireEvent.click(screen.getByRole('button', { name: '+ Ajouter un exercice' }));
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Row' }));
  fireEvent.click(screen.getByRole('button', { name: "Ajouter l'exercice" }));
  fireEvent.change(screen.getByRole('textbox', { name: /Note du coach/ }), {
    target: { value: 'Charge légère' },
  });
  fireEvent.click(screen.getByRole('radio', { name: 'Tabata' }));
  fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));
}

describe('AdminWodCreate', () => {
  it('offers every day, past ones, locked weeks and days with a WOD included', async () => {
    open();
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Ajouter un WOD' }),
    ).toBeInTheDocument();
    const days = within(screen.getByLabelText('Jour'))
      .getAllByRole('option')
      .map((option) => option.getAttribute('value'));
    expect(days).toHaveLength(28);
    expect(days).toContain('2026-11-02');
    expect(days).toContain(fran.day);
  });

  it('names an untitled WOD by its type and day in the preview', async () => {
    open();
    await fillAndPreview('2026-11-02', '');
    expect(await screen.findAllByText('Ajouter le WOD Tabata du lundi 2 nov.')).not.toHaveLength(0);
  });

  it('adds a WOD in a locked week: the preview, then the reason, back to the sheet', async () => {
    const { sent, router } = open();
    await fillAndPreview();

    await screen.findByRole('heading', { level: 2, name: 'Aperçu des changements' });
    expect(sent[0]).toMatchObject({ dry_run: true, day: '2026-11-02', title: 'Grace' });
    expect(sent[0]).not.toHaveProperty('reason');
    expect(sent[0]).toMatchObject({ format: 'tabata', coach_note: 'Charge légère' });

    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }));
    const dialog = screen.getByRole('dialog', { name: 'Ajouter le WOD\u00a0?' });
    expect(dialog).toHaveTextContent('Ne nomme personne');
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Motif' }), {
      target: { value: 'WOD oublié' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ajouter le WOD' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(sheet));
    // The sheet says the WOD added, by its name.
    expect(router.state.location.state).toEqual({ addedWod: 'Grace' });
    expect(sent[1]).toMatchObject({ dry_run: false, reason: 'WOD oublié', day: '2026-11-02' });
  });

  it('adds a For Time in sets with its start in a locked week (Q-AG)', async () => {
    const { sent } = open();
    const type = (name: string, value: string, scope: HTMLElement = document.body) =>
      fireEvent.change(within(scope).getByRole('textbox', { name }), { target: { value } });
    fireEvent.change(await screen.findByLabelText('Jour'), { target: { value: '2026-11-02' } });
    fireEvent.click(screen.getByRole('radio', { name: 'For Time' }));
    fireEvent.click(screen.getByRole('button', { name: '+ Ajouter un exercice' }));
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Thrusters' }));
    fireEvent.click(screen.getByRole('button', { name: "Ajouter l'exercice" }));
    type('Reps, hommes, Thrusters', '21');
    type('Nombre de séries', '5');
    const start = screen.getByRole('group', { name: 'Départ toutes les (facultatif)' });
    type('Minutes', '3', start);
    type('Secondes', '30', start);
    fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));

    await waitFor(() =>
      expect(sent[0]).toMatchObject({
        dry_run: true,
        start_interval_seconds: 210,
        parts: [{ rounds: 5, exercises: [{ code: 'thruster', quantity: { men: 21 } }] }],
      }),
    );
  });

  it('opens the form again with the entry sent, back from the preview', async () => {
    open();
    await fillAndPreview();
    fireEvent.click(await screen.findByRole('button', { name: 'Modifier la saisie' }));
    expect(await screen.findByRole('textbox', { name: /Nom du WOD/ })).toHaveValue('Grace');
    expect(screen.getByLabelText('Jour')).toHaveValue('2026-11-02');
  });

  it('asks before leaving an entry back from the preview, untouched since', async () => {
    open();
    await fillAndPreview();
    fireEvent.click(await screen.findByRole('button', { name: 'Modifier la saisie' }));
    fireEvent.click(await screen.findByRole('link', { name: 'Annuler' }));
    expect(
      await screen.findByRole('dialog', { name: /^Quitter la saisie du WOD/ }),
    ).toBeInTheDocument();
  });

  it('says a challenge that is not CrossFit has no WOD', async () => {
    open(undefined, 'running');
    expect(
      await screen.findByText("Ce défi n'est pas un défi CrossFit : il n'a pas de WOD."),
    ).toBeInTheDocument();
  });

  it('speaks English', async () => {
    await i18n.changeLanguage('en');
    try {
      open();
      expect(
        await screen.findByRole('heading', { level: 2, name: 'Add a WOD' }),
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'See the preview' })).toBeInTheDocument();
    } finally {
      await i18n.changeLanguage('fr');
    }
  });
});
