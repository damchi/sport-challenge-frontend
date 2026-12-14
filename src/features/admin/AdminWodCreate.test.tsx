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
  description: 'Pour le temps',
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

/** Writes a WOD of one part for time on `day`, then asks for the preview. */
async function fillAndPreview(day = '2026-11-02', title = 'Grace') {
  fireEvent.change(await screen.findByLabelText('Jour'), { target: { value: day } });
  fireEvent.change(screen.getByRole('textbox', { name: /Nom du WOD/ }), {
    target: { value: title },
  });
  fireEvent.change(screen.getByRole('textbox', { name: /Description du WOD/ }), {
    target: { value: '30 clean and jerks' },
  });
  const partA = within(screen.getByRole('region', { name: 'Partie A' }));
  fireEvent.change(partA.getByRole('textbox', { name: /Description/ }), {
    target: { value: 'Pour le temps' },
  });
  fireEvent.click(screen.getByRole('radio', { name: 'Tabata' }));
  fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));
}

describe('AdminWodCreate', () => {
  it('offers every free day, past ones and locked weeks included', async () => {
    open();
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Ajouter un WOD' }),
    ).toBeInTheDocument();
    const days = within(screen.getByLabelText('Jour'))
      .getAllByRole('option')
      .map((option) => option.getAttribute('value'));
    expect(days).toHaveLength(27);
    expect(days).toContain('2026-11-02');
    expect(days).not.toContain(fran.day);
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
    expect(sent[0]).toMatchObject({ format: 'tabata', parts: [{ description: 'Pour le temps' }] });

    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }));
    const dialog = screen.getByRole('dialog', { name: 'Ajouter le WOD ?' });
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

  it('says the day taken meanwhile, once the reason is given', async () => {
    let sendings = 0;
    open(() =>
      (sendings += 1) === 1
        ? HttpResponse.json<AdminCorrection>({ dry_run: true, challenges: [] })
        : HttpResponse.json(
            { error: { code: 'wod_day_taken', message: 'Taken' } },
            { status: 409 },
          ),
    );
    await fillAndPreview();
    fireEvent.click(await screen.findByRole('button', { name: 'Continuer' }));
    const dialog = screen.getByRole('dialog', { name: 'Ajouter le WOD ?' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Motif' }), {
      target: { value: 'WOD oublié' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ajouter le WOD' }));
    expect(
      await within(dialog).findByText(/Ce jour a maintenant un WOD : reviens à la saisie/),
    ).toBeInTheDocument();
  });

  it('reloads the program after a day taken at the confirmation, its days then up to date', async () => {
    let sendings = 0;
    open(() =>
      (sendings += 1) === 1
        ? HttpResponse.json<AdminCorrection>({ dry_run: true, challenges: [] })
        : HttpResponse.json(
            { error: { code: 'wod_day_taken', message: 'Taken' } },
            { status: 409 },
          ),
    );
    await fillAndPreview();
    fireEvent.click(await screen.findByRole('button', { name: 'Continuer' }));
    // Another admin adds a WOD on the day chosen meanwhile.
    server.use(
      http.get('*/api/v1/challenges/:challengeId/wods', () =>
        HttpResponse.json({ wods: [fran, { ...fran, id: `${fran.id}2`, day: '2026-11-02' }] }),
      ),
    );
    const dialog = screen.getByRole('dialog', { name: 'Ajouter le WOD ?' });
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Motif' }), {
      target: { value: 'WOD oublié' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ajouter le WOD' }));
    await within(dialog).findByText(/Ce jour a maintenant un WOD/);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Modifier la saisie' }));

    fireEvent.change(await screen.findByLabelText('Jour'), { target: { value: '2026-11-09' } });
    const days = within(screen.getByLabelText('Jour'))
      .getAllByRole('option')
      .map((option) => option.getAttribute('value'));
    expect(days).not.toContain('2026-11-02');
    expect(days).toHaveLength(26);
  });

  it('says under the day that it is taken', async () => {
    open(() =>
      HttpResponse.json({ error: { code: 'wod_day_taken', message: 'Taken' } }, { status: 409 }),
    );
    await fillAndPreview();
    expect(
      await screen.findByText('Ce jour a déjà un WOD. Choisis un autre jour.'),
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
