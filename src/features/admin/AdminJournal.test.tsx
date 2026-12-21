import i18n from 'i18next';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { mockActivities, mockAdminActions, mockAdminChallenges } from '../../mocks/handlers';
import { server } from '../../mocks/server';
import { AppProviders } from '../../test/AppProviders';
import { createFakeAuth } from '../../test/fakeAuth';
import { AdminJournal } from './AdminJournal';

function renderJournal(path = '/admin/journal') {
  const auth = createFakeAuth({ isAuthenticated: true, user: { id: 'auth0|1' } });
  const router = createMemoryRouter(
    [
      { path: '/admin/journal', element: <AdminJournal /> },
      { path: '/admin/challenges/:challengeId', element: <p>Challenge sheet</p> },
      { path: '/admin/users/:userId', element: <p>Account sheet</p> },
    ],
    { initialEntries: [path] },
  );
  render(
    <AppProviders auth={auth}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return router;
}

/** The queries the journal sent, in order. */
function recordQueries() {
  const queries: URLSearchParams[] = [];
  server.events.on('request:start', ({ request }) => {
    const url = new URL(request.url);
    if (url.pathname === '/api/v1/admin/actions') queries.push(url.searchParams);
  });
  return queries;
}

const rows = async () => {
  const table = await screen.findByRole('table', { name: 'Journal des actions admin' });
  // The header row left out.
  return within(table).getAllByRole('row').slice(1);
};

const row = async (index: number) => {
  const found = (await rows())[index];
  if (!found) throw new Error(`No row ${index}`);
  return within(found);
};

const CHALLENGE = mockAdminChallenges[0]?.id ?? '';

// The device's time zone, fixed: the times below are Montreal's.
beforeEach(() => {
  const options = Intl.DateTimeFormat().resolvedOptions();
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
    ...options,
    timeZone: 'America/Montreal',
  });
});
afterEach(() => vi.restoreAllMocks());

beforeEach(() => localStorage.clear());
afterEach(() => server.events.removeAllListeners());

describe('AdminJournal', () => {
  it('lists the changes: when, who, what, on which target and why', async () => {
    renderJournal();

    const first = await row(0);
    expect(first.getByRole('rowheader')).toHaveTextContent('20 nov. 2026, 11:00');
    expect(first.getByText('ami_9')).toBeInTheDocument();
    expect(first.getByText('Réglages modifiés')).toBeInTheDocument();
    expect(first.getByText('Défi')).toBeInTheDocument();
    expect(first.getByRole('link', { name: 'Fiche du défi' })).toHaveAttribute(
      'href',
      `/admin/challenges/${CHALLENGE}`,
    );
    expect(first.getByText('Correction 1')).toBeInTheDocument();

    // A participant opens its account; an activity has no sheet.
    expect((await row(1)).getByRole('link', { name: 'Fiche du compte' })).toBeInTheDocument();
    const activity = await row(2);
    expect(activity.getByText('Activité supprimée')).toBeInTheDocument();
    expect(activity.queryByRole('link', { name: /^Fiche/ })).not.toBeInTheDocument();
    // A change the app has no label for yet: its code.
    expect((await row(3)).getByText('user.update')).toBeInTheDocument();
  });

  it('shows the old and new values on demand', async () => {
    renderJournal();

    const first = await row(0);
    const values = first.getByText('Voir les valeurs');
    const details = values.closest('details');
    expect(details).not.toHaveAttribute('open');
    fireEvent.click(values);
    expect(details).toHaveAttribute('open');

    const title = first.getByText('title').closest('div');
    expect(title).toHaveTextContent('Avant : Avant');
    expect(title).toHaveTextContent('Après : Après');
    const deadline = first.getByText('registration_deadline').closest('div');
    expect(deadline).toHaveTextContent('Avant : null');
    expect(deadline).toHaveTextContent('Après : 2026-11-30T05:00:00Z');

    // A removal: the old values only.
    const removed = (await row(2)).getByText('sport_code').closest('div');
    expect(removed).toHaveTextContent('Avant : run');
    expect(removed).toHaveTextContent('Après : aucune');
  });

  it('writes the WOD results of an activity as their type counts them, with Rx or Scaled', async () => {
    const activityLine = (id: string, oldValue: object | null, newValue: object | null) => ({
      ...mockAdminActions[2],
      id,
      action: 'activity.update',
      old_value: oldValue,
      new_value: newValue,
    });
    const amrap = { scoring: 'rounds_reps', variant: null, rx: true, time_seconds: null };
    server.use(
      http.get('*/api/v1/admin/actions', () =>
        HttpResponse.json({
          items: [
            activityLine(
              '50000000-0000-4000-8000-000000000101',
              { wod_results: [{ wod_id: 'cindy', ...amrap, rounds: 5, reps: 25 }] },
              {
                wod_results: [
                  { wod_id: 'cindy', ...amrap, rounds: 6, reps: 0 },
                  {
                    ...{ wod_id: 'grace', scoring: 'time', variant: null, rx: false },
                    ...{ time_seconds: null, rounds: null, reps: 92 },
                  },
                  {
                    ...{ wod_id: 'emom', scoring: 'rounds_reps', variant: 'death_by', rx: true },
                    ...{ time_seconds: null, rounds: 9, reps: 4 },
                  },
                ],
              },
            ),
            // Written before the scoring was kept: shown as is.
            activityLine(
              '50000000-0000-4000-8000-000000000102',
              { wod_results: [{ wod_id: 'fran', rx: true, time_seconds: 300 }] },
              { wod_results: [] },
            ),
            // Its account deleted: its values emptied.
            activityLine('50000000-0000-4000-8000-000000000103', {}, {}),
          ],
          next_cursor: null,
        }),
      ),
    );
    renderJournal();

    const changed = await row(0);
    fireEvent.click(changed.getByText('Voir les valeurs'));
    const results = changed.getByText('wod_results').closest('div');
    expect(results).toHaveTextContent(/^wod_resultsAvant : 5 \+ 25.*· , RxAprès : 6 \+ 0.*· , Rx/);
    expect(results).toHaveTextContent(/Pas fini · 92.reps.*· , Scaled/);
    expect(results).toHaveTextContent(/9 min \+ 4 reps.*· , Rx$/);

    const older = await row(1);
    fireEvent.click(older.getByText('Voir les valeurs'));
    const olderResults = older.getByText('wod_results').closest('div');
    expect(olderResults).toHaveTextContent(
      'Avant : [{"wod_id":"fran","rx":true,"time_seconds":300}]',
    );
    expect(olderResults).toHaveTextContent('Après : aucune');

    // Readable, without values to show.
    const erased = await row(2);
    expect(erased.getByText('Correction 3')).toBeInTheDocument();
    expect(erased.queryByText('Voir les valeurs')).not.toBeInTheDocument();
  });

  it('writes the exercises of a WOD as its card, and the time of each set', async () => {
    const line = (id: string, oldValue: object, newValue: object) => ({
      ...mockAdminActions[0],
      ...{ id, action: 'wod.update', target_type: 'wod', target_id: id },
      ...{ old_value: oldValue, new_value: newValue },
    });
    const thrusters = { code: 'thruster', unit: 'reps', quantity: { men: 21 } };
    const sets = { scoring: 'set_times', variant: null, rx: true, time_seconds: null };
    server.use(
      http.get('*/api/v1/admin/actions', () =>
        HttpResponse.json({
          items: [
            line(
              '60000000-0000-4000-8000-000000000011',
              { parts: [{ exercises: [thrusters] }], start_interval_seconds: null },
              {
                parts: [
                  { exercises: [{ ...thrusters, scaled: { quantity: { men: 15 } } }], rounds: 5 },
                ],
                start_interval_seconds: 210,
              },
            ),
            // Written before the exercises: shown as is.
            line('60000000-0000-4000-8000-000000000012', { description: '21-15-9' }, { parts: 3 }),
            {
              ...line('60000000-0000-4000-8000-000000000013', {}, {}),
              ...{ action: 'activity.update', target_type: 'activity' },
              new_value: {
                wod_results: [{ ...sets, rounds: null, reps: null, set_times: [122, null] }],
              },
            },
          ],
          next_cursor: null,
        }),
      ),
    );
    renderJournal();

    const changed = await row(0);
    fireEvent.click(changed.getByText('Voir les valeurs'));
    expect(changed.getByText('parts').closest('div')).toHaveTextContent(
      /^partsAvant : 21 ThrustersAprès : 5 séries21 ThrustersVersion assouplie \(Scaled\)15 Thrusters$/,
    );
    expect(changed.getByText('start_interval_seconds').closest('div')).toHaveTextContent(
      /^start_interval_secondsAvant : nullAprès : 3.min 30.s$/,
    );

    const older = await row(1);
    fireEvent.click(older.getByText('Voir les valeurs'));
    expect(older.getByText('description').closest('div')).toHaveTextContent('Avant : 21-15-9');
    expect(older.getByText('parts').closest('div')).toHaveTextContent('Après : 3');

    const activity = await row(2);
    fireEvent.click(activity.getByText('Voir les valeurs'));
    const results = activity.getByText('wod_results').closest('div');
    expect(results).toHaveTextContent(/1 série sur 2 · 2:02/);
    expect(results).toHaveTextContent(/2:02 · –.*Série 2 pas finie/);
  });

  it('does not guess how the last part of a WOD goes when the line lacks its type', async () => {
    const parts = [
      { exercises: [{ code: 'thruster', unit: 'reps', quantity: { men: 21 } }] },
      { exercises: [{ name: 'Wall walk', unit: 'reps', quantity: { men: 5 } }] },
    ];
    server.use(
      http.get('*/api/v1/admin/actions', () =>
        HttpResponse.json({
          items: [
            {
              ...mockAdminActions[0],
              ...{ action: 'wod.update', target_type: 'wod' },
              ...{ old_value: { parts }, new_value: { format: 'amrap', parts } },
            },
          ],
          next_cursor: null,
        }),
      ),
    );
    renderJournal();

    const changed = await row(0);
    fireEvent.click(changed.getByText('Voir les valeurs'));
    expect(
      changed.getAllByRole('heading', { name: /^Partie/ }).map((heading) => heading.textContent),
    ).toEqual([
      'Partie 1 · une fois',
      'Partie 2',
      'Partie 1 · une fois',
      "Partie 2 · tours jusqu'à la fin",
    ]);
  });

  it('keeps one kind of target, in the address', async () => {
    const queries = recordQueries();
    const router = renderJournal();
    await rows();

    fireEvent.click(screen.getByRole('button', { name: 'Activité' }));

    await screen.findByRole('button', { name: 'Activité', pressed: true });
    expect(await rows()).toHaveLength(6);
    expect(router.state.location.search).toBe('?target_type=activity');
    expect(Object.fromEntries(queries.at(-1) ?? [])).toEqual({
      target_type: 'activity',
      limit: '10',
    });
  });

  it('offers the changes of the WODs', async () => {
    const queries = recordQueries();
    renderJournal();
    fireEvent.click(await screen.findByRole('button', { name: 'WOD' }));
    await waitFor(() => expect(queries.at(-1)?.get('target_type')).toBe('wod'));
  });

  describe('names the changes of a WOD', () => {
    const wodActions = (['create', 'update', 'delete'] as const).map((change, index) => ({
      ...mockAdminActions[0],
      id: `60000000-0000-4000-8000-00000000000${index + 1}`,
      action: `wod.${change}`,
      target_type: 'wod',
      target_id: '70000000-0000-4000-8000-000000000001',
      old_value: null,
      new_value: null,
    }));

    beforeEach(() =>
      server.use(
        http.get('*/api/v1/admin/actions', () =>
          HttpResponse.json({ items: wodActions, next_cursor: null }),
        ),
      ),
    );

    it('in French', async () => {
      renderJournal();

      expect((await row(0)).getByText('WOD ajouté')).toBeInTheDocument();
      expect((await row(1)).getByText('WOD modifié')).toBeInTheDocument();
      expect((await row(2)).getByText('WOD supprimé')).toBeInTheDocument();
    });

    it('in English', async () => {
      await i18n.changeLanguage('en');
      try {
        renderJournal();

        const table = await screen.findByRole('table', { name: 'Log of admin actions' });
        const [, created, updated, deleted] = within(table).getAllByRole('row');
        expect(created).toHaveTextContent('WOD added');
        expect(updated).toHaveTextContent('WOD changed');
        expect(deleted).toHaveTextContent('WOD deleted');
      } finally {
        await i18n.changeLanguage('fr');
      }
    });
  });

  it('opens the journal of one target from its row', async () => {
    const queries = recordQueries();
    const router = renderJournal();

    fireEvent.click((await row(2)).getByRole('link', { name: 'Actions sur cette cible' }));

    expect(
      await screen.findByText('Seules les actions sur une cible sont affichées.'),
    ).toBeInTheDocument();
    expect(Object.fromEntries(queries.at(-1) ?? [])).toEqual({
      target_type: 'activity',
      target_id: mockActivities[0]?.id,
      limit: '10',
    });

    fireEvent.click(screen.getByRole('button', { name: 'Afficher toutes les cibles' }));

    await screen.findByRole('button', { name: 'Activité', pressed: true });
    expect(router.state.location.search).toBe('?target_type=activity');
    expect(
      screen.queryByText('Seules les actions sur une cible sont affichées.'),
    ).not.toBeInTheDocument();
  });

  it('keeps the changes that touch a challenge, from its sheet', async () => {
    const queries = recordQueries();
    renderJournal(`/admin/journal?challenge_id=${CHALLENGE}`);

    expect(
      await screen.findByText('Seules les actions qui touchent un défi sont affichées.'),
    ).toBeInTheDocument();
    await rows();
    expect(queries.at(-1)?.get('challenge_id')).toBe(CHALLENGE);
  });

  it('reads the next page on "load more", with the cursor', async () => {
    const queries = recordQueries();
    renderJournal();
    expect(await rows()).toHaveLength(10);

    fireEvent.click(screen.getByRole('button', { name: 'Charger plus' }));

    await screen.findByText('Correction 20');
    expect(await rows()).toHaveLength(20);
    expect(queries.at(-1)?.get('cursor')).toBe('10');
  });

  it('shows 50 at a time once chosen', async () => {
    renderJournal();
    await rows();

    fireEvent.click(screen.getByRole('radio', { name: '50' }));

    await screen.findByText(`Correction ${mockAdminActions.length}`);
    expect(await rows()).toHaveLength(mockAdminActions.length);
    expect(screen.queryByRole('button', { name: 'Charger plus' })).not.toBeInTheDocument();
  });

  it('says when no change matches, and clears the filters', async () => {
    server.use(
      http.get('*/api/v1/admin/actions', ({ request }) =>
        HttpResponse.json({
          items: new URL(request.url).searchParams.has('target_type') ? [] : mockAdminActions,
          next_cursor: null,
        }),
      ),
    );
    renderJournal('/admin/journal?target_type=user');

    expect(
      await screen.findByText('Aucune action ne correspond à ces filtres.'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Effacer les filtres' }));
    expect(await screen.findByRole('button', { name: 'Toutes', pressed: true })).toBeVisible();
    await rows();
  });

  it('says when there is no change at all', async () => {
    server.use(
      http.get('*/api/v1/admin/actions', () => HttpResponse.json({ items: [], next_cursor: null })),
    );
    renderJournal();

    expect(await screen.findByText("Aucune action admin pour l'instant.")).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Effacer les filtres' })).not.toBeInTheDocument();
  });

  it('shows the error and reloads on retry', async () => {
    server.use(
      http.get(
        '*/api/v1/admin/actions',
        () =>
          HttpResponse.json(
            { error: { code: 'internal_error', message: 'boom' } },
            { status: 500 },
          ),
        { once: true },
      ),
    );
    renderJournal();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Le service est momentanément indisponible.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await rows()).toHaveLength(10);
  });
});
