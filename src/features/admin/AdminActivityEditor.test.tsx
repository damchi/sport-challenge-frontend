import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18n from 'i18next';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { AdminCorrection } from '../../api/hooks/admin/useAdminCorrection';
import { mockActivities, mockAdminChallenges, mockAdminUsers } from '../../mocks/handlers';
import { server } from '../../mocks/server';
import { AppProviders } from '../../test/AppProviders';
import { deviceIn } from '../../test/deviceIn';
import { createFakeAuth } from '../../test/fakeAuth';
import { failure, refreshAll } from '../../test/refresh';
import { createTestQueryClient } from '../../test/render';
import { AdminActivityEditor } from './AdminActivityEditor';

const [marie, , deleted] = mockAdminUsers;
const [first, second, third, fourth] = mockAdminChallenges;
// Ten days back: its week is locked in the account's challenges.
const locked = mockActivities[10];
if (!marie || !deleted || !first || !second || !locked) throw new Error('No mocks');

// Tuesday 24 November 2026, noon in Montréal, the zone of the account's challenges.
const NOW = new Date('2026-11-24T17:00:00Z');

interface Sent {
  method: string;
  path: string;
  body: Record<string, unknown>;
}

/** The preview, or the change made: it touches the first two challenges. */
function correction(dryRun: boolean): AdminCorrection {
  const ranking = {
    computed_at: '2026-11-24T12:00:00Z',
    wod: null,
    week: null,
    categories: [],
    overall: null,
  };
  return {
    dry_run: dryRun,
    challenges: [first, second].map((challenge) => ({
      challenge_id: challenge?.id ?? '',
      title: challenge?.title ?? '',
      status: 'ongoing' as const,
      reference_sport: { before: 'run', after: 'run' },
      results: null,
      weeks: [],
      points: [],
      before: ranking,
      after: ranking,
      eliminations: [],
    })),
  };
}

/** Answers the admin's activity routes with `answer`, keeping each request. */
function serve(answer?: (sent: Sent) => Response | undefined) {
  const sent: Sent[] = [];
  const handle = async ({ request }: { request: Request }) => {
    const entry = {
      method: request.method,
      path: new URL(request.url).pathname,
      body: (await request.json()) as Record<string, unknown>,
    };
    sent.push(entry);
    return answer?.(entry) ?? HttpResponse.json(correction(entry.body.dry_run === true));
  };
  server.use(
    http.post('*/api/v1/admin/users/:userId/activities', handle),
    http.patch('*/api/v1/admin/activities/:activityId', handle),
  );
  return sent;
}

/** The account has these activities, listed or read one by one. */
function listing<Item extends { id: string }>(items: Item[]) {
  return [
    http.get('*/api/v1/admin/users/:userId/activities', () =>
      HttpResponse.json({ items, next_cursor: null }),
    ),
    http.get('*/api/v1/admin/activities/:activityId', ({ params }) =>
      HttpResponse.json({
        user_id: marie?.id,
        ...items.find((item) => item.id === params.activityId),
      }),
    ),
  ];
}

function renderEditor(path: string, queryClient = createTestQueryClient()) {
  const auth = createFakeAuth({ isAuthenticated: true, user: { id: 'auth0|1' } });
  let keys = 0;
  const editor = (
    <AdminActivityEditor
      now={() => NOW}
      deviceTimeZone="Asia/Tokyo"
      newIdempotencyKey={() => `key-${++keys}`}
    />
  );
  const router = createMemoryRouter(
    [
      { path: '/admin/users/:userId/activities/new', element: editor },
      { path: '/admin/users/:userId/activities/:activityId', element: editor },
      { path: '/admin/users/:userId', element: <p>Fiche du compte</p> },
    ],
    { initialEntries: [path] },
  );
  render(
    <AppProviders auth={auth} queryClient={queryClient}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return router;
}

function type(field: HTMLElement, value: string) {
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
}
const textbox = (name: string) => screen.getByRole('textbox', { name });

/** A run of 46 min 10 s and 8,2 km, Thursday 12 November at 18:30. */
async function fill() {
  fireEvent.click(await screen.findByRole('radio', { name: 'Course' }));
  type(screen.getByLabelText('Date'), '2026-11-12');
  type(textbox('Heure de début'), '18');
  type(textbox('Minutes de début'), '30');
  type(textbox('Minutes'), '46');
  type(textbox('Secondes'), '10');
  type(textbox('Distance en kilomètres'), '8,2');
}

/** From the preview, gives the reason and confirms in the dialog. */
async function confirm(dialogTitle: string, confirmLabel: string) {
  await screen.findByRole('heading', { level: 2, name: 'Aperçu des changements' });
  fireEvent.click(screen.getByRole('button', { name: 'Continuer' }));
  const dialog = screen.getByRole('dialog', { name: dialogTitle });
  fireEvent.change(within(dialog).getByRole('textbox', { name: 'Motif' }), {
    target: { value: 'Oubli de saisie' },
  });
  fireEvent.click(within(dialog).getByRole('button', { name: confirmLabel }));
  return dialog;
}

// The device is in Tokyo: the account's zone (Montréal) is named.
beforeEach(() => {
  deviceIn('Asia/Tokyo');
});
afterEach(() => {
  vi.restoreAllMocks();
  server.events.removeAllListeners();
});

describe('AdminActivityEditor', () => {
  it('adds an activity in the zone of the account, previewed then confirmed with the reason', async () => {
    const sent = serve();
    renderEditor(`/admin/users/${marie.id}/activities/new`);

    expect(
      await screen.findByRole('heading', { name: 'Ajouter une activité pour marie_92' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent(
      'Mode admin. Les semaines jugées et les défis terminés ne bloquent pas la saisie.',
    );
    expect(screen.getByRole('link', { name: 'marie_92' })).toHaveAttribute(
      'href',
      `/admin/users/${marie.id}`,
    );
    await fill();
    fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));

    // Read in Montréal, not on the device (Tokyo); no reason for a preview.
    const activity = {
      sport_code: 'run',
      started_at: '2026-11-12T23:30:00.000Z',
      duration_seconds: 2770,
      distance_meters: 8200,
    };
    await screen.findByRole('heading', { level: 2, name: 'Aperçu des changements' });
    expect(sent).toEqual([
      {
        method: 'POST',
        path: `/api/v1/admin/users/${marie.id}/activities`,
        body: { ...activity, dry_run: true },
      },
    ]);
    expect(
      screen.getByText(
        'Course · jeudi 12 nov., 18:30 (heure de l’Est nord-américain) · 0:46:10 · 8,2 km',
      ),
    ).toBeInTheDocument();

    // Each challenge the activity touches has its card.
    expect(await screen.findByRole('heading', { level: 3, name: 'Défi 1' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 3, name: 'Défi 2' })).toBeInTheDocument();

    const dialog = await confirm("Confirmer l'ajout de l'activité", "Ajouter l'activité");
    // Every challenge the activity touches is named before confirming.
    expect(await within(dialog).findByText(/Défi 1/)).toBeInTheDocument();
    expect(within(dialog).getByText('2 défis recalculés :')).toBeInTheDocument();
    expect(await screen.findByText('Fiche du compte')).toBeInTheDocument();
    expect(sent[1]).toEqual({
      method: 'POST',
      path: `/api/v1/admin/users/${marie.id}/activities`,
      body: { ...activity, reason: 'Oubli de saisie', dry_run: false },
    });
  });

  it('changes an activity of a locked week, which the form opens as it is', async () => {
    const sent = serve();
    renderEditor(`/admin/users/${marie.id}/activities/${locked.id}`);

    expect(
      await screen.findByRole('heading', { name: 'Modifier une activité de marie_92' }),
    ).toBeInTheDocument();
    // 9 November, 7:30 in Montréal: no lock stops the admin.
    expect(screen.getByLabelText('Date')).toHaveValue('2026-11-09');
    expect(textbox('Heure de début')).toHaveValue('07');
    expect(screen.queryByText(/semaine terminée/)).not.toBeInTheDocument();
    type(textbox('Minutes'), '50');
    fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));

    await confirm("Confirmer la modification de l'activité", 'Enregistrer la modification');
    expect(await screen.findByText('Fiche du compte')).toBeInTheDocument();
    expect(sent.map(({ method, path, body }) => [method, path, body.dry_run])).toEqual([
      ['PATCH', `/api/v1/admin/activities/${locked.id}`, true],
      ['PATCH', `/api/v1/admin/activities/${locked.id}`, false],
    ]);
    expect(sent[1]?.body).toMatchObject({
      started_at: locked.started_at,
      duration_seconds: 3000,
      reason: 'Oubli de saisie',
    });
    expect(sent[1]?.body).not.toHaveProperty('wod_results');
  });

  describe('a CrossFit session of a locked week', () => {
    const crossfit = {
      ...locked,
      sport_code: 'crossfit',
      distance_meters: null,
      elevation_gain_meters: null,
      created_at: locked.started_at,
      admin_change: null,
      wod_results: [],
    };
    beforeEach(() => {
      server.use(...listing([crossfit]));
    });

    it('says why the server refuses its WOD (wod_already_entered)', async () => {
      serve(() =>
        HttpResponse.json(
          { error: { code: 'wod_already_entered', message: 'Refused' } },
          { status: 422 },
        ),
      );
      renderEditor(`/admin/users/${marie.id}/activities/${crossfit.id}`);
      fireEvent.click(await screen.findByRole('button', { name: "Voir l'aperçu" }));

      expect(await screen.findByRole('alert')).toHaveTextContent('Ce compte a déjà saisi ce WOD');
    });
  });

  describe('without repetitions', () => {
    // A CrossFit challenge of the account by burpees, where it is active,
    // finished today at 10:00: it offered their repetitions until SC-WEB-154.
    beforeEach(() => {
      const crossfit = {
        ...first,
        status: 'finished' as const,
        reference_sport: 'crossfit',
        exercise: 'burpee',
        starts_at: '2026-11-02T05:00:00Z',
        ends_at: '2026-11-24T15:00:00Z',
        is_creator: false,
        participant_status: 'active' as const,
        joined_at: '2026-10-22T14:00:00Z',
        abandoned_at: null,
      };
      server.use(
        http.get('*/api/v1/admin/users/:userId/challenges', () =>
          HttpResponse.json({ items: [crossfit], next_cursor: null }),
        ),
      );
    });

    it('adds a CrossFit session, and sends none', async () => {
      const sent = serve();
      renderEditor(`/admin/users/${marie.id}/activities/new`);
      fireEvent.click(await screen.findByRole('radio', { name: 'CrossFit' }));
      type(screen.getByLabelText('Date'), '2026-11-24');
      type(textbox('Heure de début'), '7');
      type(textbox('Heures'), '1');

      expect(screen.queryByText(/répétitions/i)).not.toBeInTheDocument();
      // Not « tes défis »: the session is someone else's.
      expect(screen.getByText('Obligatoire, 24 h au plus.')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));
      await waitFor(() => expect(sent).toHaveLength(1));
      expect(sent[0]?.body).not.toHaveProperty('repetitions');
    });

    it('changes an activity that still carries some, and sends none', async () => {
      const kept = { ...locked, admin_change: null, created_at: locked.started_at };
      const repetitions = [{ exercise: 'burpee', repetitions: 80 }];
      server.use(...listing([{ ...kept, repetitions }]));
      const sent = serve();
      renderEditor(`/admin/users/${marie.id}/activities/${locked.id}`);
      fireEvent.click(await screen.findByRole('button', { name: "Voir l'aperçu" }));

      await waitFor(() => expect(sent).toHaveLength(1));
      expect(sent[0]?.body).not.toHaveProperty('repetitions');
      fireEvent.click(await screen.findByRole('button', { name: 'Modifier la saisie' }));
      await screen.findByRole('button', { name: "Voir l'aperçu" });
      expect(screen.queryByText(/répétitions/i)).not.toBeInTheDocument();
    });
  });

  describe('a CrossFit session', () => {
    // CrossFit challenges of the account, by Montréal weeks from 2 November:
    // active in the first, left in the second, creator only of the third,
    // active in the fourth, deleted.
    const challenge = (
      { id, title, visibility, timezone, created_at }: typeof first,
      participant_status: 'active' | 'abandoned' | null,
      deleted_at: string | null = null,
    ) => ({
      ...{ id, title, visibility, timezone, created_at, reference_sport: 'crossfit' },
      ...{ status: 'ongoing', starts_at: '2026-11-02T05:00:00Z', ends_at: '2026-11-30T05:00:00Z' },
      ...{ deleted_at, is_creator: participant_status === null, participant_status },
      joined_at: '2026-10-22T14:00:00Z',
      abandoned_at: participant_status === 'abandoned' ? '2026-11-03T14:00:00Z' : null,
    });
    // The WODs of the week of 9 November, locked since the 16th, Tabatas: a total of reps.
    const tabata = { format: 'tabata', variant: 'total', scoring: 'reps' } as const;
    const typed = { ...tabata, duration_seconds: null, time_cap_seconds: null, parts: [] };
    const wods = [
      { id: 'fran', day: '2026-11-09', title: 'Fran', ...typed },
      { id: 'murph', day: '2026-11-10', title: 'Murph', ...typed },
    ];
    const total = () => textbox('Total des 8 intervalles');
    /** The result field of the WOD named `label`, under its box. */
    const totalOf = (label: RegExp) => {
      const frame = screen.getByRole('checkbox', { name: label }).closest('label')?.parentElement;
      if (!frame) throw new Error(`No WOD ${String(label)}`);
      return within(frame).getByRole('textbox', { name: 'Total des 8 intervalles' });
    };
    // Its session of Monday 9 November, 7:30, already carries Fran.
    const session = {
      ...locked,
      ...{ sport_code: 'crossfit', distance_meters: null, elevation_gain_meters: null },
      ...{ created_at: locked.started_at, admin_change: null },
      wod_results: [
        {
          ...{ challenge_id: first.id, wod_id: 'fran', wod_title: 'Fran', day: '2026-11-09' },
          ...{ ...tabata, rx: false, time_seconds: null, rounds: null, reps: 40 },
        },
      ],
    };
    // One of the week before carries Murph: it closes nothing this week.
    const before = {
      ...session,
      id: 'before',
      started_at: '2026-11-03T12:30:00Z',
      wod_results: session.wod_results.map((result) => ({ ...result, wod_id: 'murph' })),
    };
    let weeksAsked: string[][] = [];
    beforeEach(() => {
      if (!third || !fourth) throw new Error('No mocks');
      weeksAsked = [];
      server.use(
        http.get('*/api/v1/admin/users/:userId/challenges', () =>
          HttpResponse.json({
            items: [
              challenge(first, 'active'),
              challenge(second, 'abandoned'),
              challenge(third, null),
              challenge(fourth, 'active', '2026-11-20T14:00:00Z'),
            ],
            next_cursor: null,
          }),
        ),
        http.get('*/api/v1/admin/users/:userId/activities', ({ request }) => {
          const query = new URL(request.url).searchParams;
          const [from, to] = [query.get('from'), query.get('to')];
          if (from === null || to === null) return undefined;
          weeksAsked.push([from, to]);
          const items = [session, before].filter(({ started_at }) => {
            const start = Date.parse(started_at);
            return start >= Date.parse(from) && start < Date.parse(to);
          });
          return HttpResponse.json({ items, next_cursor: null });
        }),
        ...listing([session, before]),
        http.get('*/api/v1/challenges/:challengeId/wods', () => HttpResponse.json({ wods })),
      );
    });

    /** A CrossFit session of an hour, on `day` (Wednesday 11 November) at `hour` (7:00). */
    async function fillSession(day = '2026-11-11', hour = '7') {
      fireEvent.click(await screen.findByRole('radio', { name: 'CrossFit' }));
      type(screen.getByLabelText('Date'), day);
      type(textbox('Heure de début'), hour);
      type(textbox('Heures'), '1');
    }

    it('offers the WODs of its active challenges, the one its sessions carry closed', async () => {
      serve();
      renderEditor(`/admin/users/${marie.id}/activities/new`);
      await fillSession();

      const choices = await screen.findByRole('group', { name: 'Défi 1' });
      expect(screen.getAllByRole('group', { name: /^Défi \d$/ })).toEqual([choices]);
      expect(
        within(choices)
          .getAllByRole('checkbox')
          .map((box) => box.closest('label')?.textContent),
      ).toEqual(['Murph']);
      expect(choices).toHaveTextContent(/Fran · déjà saisi dans sa séance du/);
      // Only the week of the session is read, in one request.
      expect(weeksAsked).toHaveLength(1);
      expect(weeksAsked[0]?.map((instant) => Date.parse(instant))).toEqual([
        Date.parse('2026-11-09T05:00:00Z'),
        Date.parse('2026-11-16T05:00:00Z'),
      ]);
    });

    it.each([
      ['men', /^Box jumps · 24.in$/, "Valeurs hommes, d'après le profil du compte."],
      [null, /^Box jumps · 24\/20.in/, null],
    ] as const)(
      "shows the exercises with the values of the account's division (%s), not the admin's (SC-WEB-470)",
      async (division, height, said) => {
        const boxJumps = {
          name: 'Box jumps',
          unit: 'reps',
          height: { men: 24, women: 20, unit: 'in' },
        };
        server.use(
          http.get('*/api/v1/admin/users/:userId', () => HttpResponse.json({ ...marie, division })),
          http.get('*/api/v1/challenges/:challengeId/wods', () =>
            HttpResponse.json({
              wods: wods.map((wod) => ({ ...wod, parts: [{ exercises: [boxJumps] }] })),
            }),
          ),
        );
        serve();
        renderEditor(`/admin/users/${marie.id}/activities/new`);
        await fillSession();
        fireEvent.click(await screen.findByRole('checkbox', { name: /Murph/ }));
        // The same in Rx and in Scaled: no scaled version.
        const line = screen
          .getAllByRole('listitem')
          .map((item) => item.textContent)
          .filter((text) => text.includes('Box jumps'))
          .at(-1);
        expect(line).toMatch(height);
        if (said) expect(screen.getByText(said)).toBeVisible();
        else expect(screen.queryByText(/d'après le profil/)).not.toBeInTheDocument();
      },
    );

    it('still offers the WODs to its second session of a day', async () => {
      serve();
      renderEditor(`/admin/users/${marie.id}/activities/new`);
      // Monday 9 November, the day of its session that carries Fran.
      await fillSession('2026-11-09', '18');

      const choices = await screen.findByRole('group', { name: 'Défi 1' });
      expect(within(choices).getByRole('checkbox', { name: /Murph/ })).not.toBeChecked();
      expect(choices).toHaveTextContent(/Fran · déjà saisi dans sa séance du/);
    });

    it('says a week without WOD', async () => {
      server.use(
        http.get('*/api/v1/challenges/:challengeId/wods', () => HttpResponse.json({ wods: [] })),
      );
      serve();
      renderEditor(`/admin/users/${marie.id}/activities/new`);
      await fillSession();

      expect(await screen.findByText('Pas de WOD cette semaine.')).toBeInTheDocument();
    });

    it('sums up the WOD chosen without the deadline of its scores', async () => {
      // A lock the admin's own account would have: never asked for.
      const asked = vi.fn(() =>
        HttpResponse.json({ locks_at: '2099-01-05T12:00:00Z', timezone: 'America/Montreal' }),
      );
      server.use(http.get('*/api/v1/me/activities/lock', asked));
      serve();
      renderEditor(`/admin/users/${marie.id}/activities/new`);
      await fillSession();
      fireEvent.click(await screen.findByRole('checkbox', { name: /Murph/ }));
      type(total(), '50');

      const summary = screen.getByRole('region', { name: 'Résumé' });
      expect(within(summary).getByRole('heading', { level: 3 })).toHaveTextContent('Murph');
      // A WOD checked: no note of the pace.
      expect(summary).not.toHaveTextContent(/L'allure et la vitesse/);
      expect(summary).not.toHaveTextContent(/Scores modifiables/);
      expect(asked).not.toHaveBeenCalled();
    });

    it('sends the scores with the preview and the change, in a locked week', async () => {
      const sent = serve();
      renderEditor(`/admin/users/${marie.id}/activities/new`);
      await fillSession();
      fireEvent.click(await screen.findByRole('checkbox', { name: /Murph/ }));
      type(total(), '50');
      fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));

      expect(await screen.findByRole('heading', { level: 3, name: 'Défi 1' })).toBeInTheDocument();
      await confirm("Confirmer l'ajout de l'activité", "Ajouter l'activité");
      expect(await screen.findByText('Fiche du compte')).toBeInTheDocument();
      const results = [{ wod_id: 'murph', rx: false, reps: 50 }];
      expect(sent.map(({ body }) => [body.dry_run, body.wod_results])).toEqual([
        [true, results],
        [false, results],
      ]);
    });

    it('sends the time of each set of a WOD in sets, in a locked week', async () => {
      const sets = { format: 'for_time', variant: null, scoring: 'set_times' };
      const parts = [{ rounds: 2, exercises: [{ name: 'Burpees', unit: 'reps' }] }];
      const wod = { ...wods[1], ...sets, start_interval_seconds: 180, parts };
      server.use(
        http.get('*/api/v1/challenges/:challengeId/wods', () => HttpResponse.json({ wods: [wod] })),
      );
      const sent = serve();
      renderEditor(`/admin/users/${marie.id}/activities/new`);
      await fillSession();
      fireEvent.click(await screen.findByRole('checkbox', { name: /Murph/ }));
      type(textbox('Série 1\u00a0: minutes'), '2');
      type(textbox('Série 1\u00a0: secondes'), '18');
      type(textbox('Série 2\u00a0: minutes'), '2');
      type(textbox('Série 2\u00a0: secondes'), '24');
      fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));

      await waitFor(() => expect(sent).toHaveLength(1));
      expect(sent[0]?.body.wod_results).toEqual([
        { wod_id: 'murph', rx: false, set_times: [138, 144] },
      ]);
    });

    it('keeps the WOD chosen and its scores when back from the preview', async () => {
      const sent = serve();
      renderEditor(`/admin/users/${marie.id}/activities/new`);
      await fillSession();
      fireEvent.click(await screen.findByRole('checkbox', { name: /Murph/ }));
      type(total(), '50');
      fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));
      fireEvent.click(await screen.findByRole('button', { name: 'Modifier la saisie' }));

      expect(await screen.findByRole('checkbox', { name: /Murph/ })).toBeChecked();
      expect(total()).toHaveValue('50');
      fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));
      await waitFor(() => expect(sent).toHaveLength(2));
      const results = [{ wod_id: 'murph', rx: false, reps: 50 }];
      expect(sent.map(({ body }) => body.wod_results)).toEqual([results, results]);
    });

    it('sends no WOD score once another sport is chosen back from the preview', async () => {
      const sent = serve();
      const queryClient = createTestQueryClient();
      renderEditor(`/admin/users/${marie.id}/activities/new`, queryClient);
      await fillSession();
      fireEvent.click(await screen.findByRole('checkbox', { name: /Murph/ }));
      type(total(), '50');
      fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));
      // Back to the fields while the WODs load again.
      server.use(http.get('*/api/v1/challenges/:challengeId/wods', () => new Promise(() => {})));
      queryClient.removeQueries({ predicate: ({ queryKey }) => queryKey.includes('wods') });
      fireEvent.click(await screen.findByRole('button', { name: 'Modifier la saisie' }));
      fireEvent.click(await screen.findByRole('radio', { name: 'Course' }));
      type(textbox('Distance en kilomètres'), '8,2');
      fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));

      await waitFor(() => expect(sent).toHaveLength(2));
      expect(sent.map(({ body }) => 'wod_results' in body)).toEqual([true, false]);
    });

    it('keeps no WOD checked in a changed one when back from the preview', async () => {
      const sent = serve();
      renderEditor(`/admin/users/${marie.id}/activities/${session.id}`);
      fireEvent.click(await screen.findByRole('checkbox', { name: /Fran/ }));
      fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));
      fireEvent.click(await screen.findByRole('button', { name: 'Modifier la saisie' }));

      expect(await screen.findByRole('checkbox', { name: /Fran/ })).not.toBeChecked();
      fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));
      await waitFor(() => expect(sent).toHaveLength(2));
      expect(sent.map(({ body }) => 'wod_results' in body)).toEqual([false, false]);
    });

    it('keeps the corrected scores of a changed one when back from the preview', async () => {
      const sent = serve();
      renderEditor(`/admin/users/${marie.id}/activities/${session.id}`);
      expect(await screen.findByRole('checkbox', { name: /Fran/ })).toBeChecked();
      type(total(), '45');
      fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));
      fireEvent.click(await screen.findByRole('button', { name: 'Modifier la saisie' }));

      expect(await screen.findByRole('checkbox', { name: /Fran/ })).toBeChecked();
      expect(total()).toHaveValue('45');
      fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));
      await waitFor(() => expect(sent).toHaveLength(2));
      const results = [{ wod_id: 'fran', rx: false, reps: 45 }];
      expect(sent.map(({ body }) => body.wod_results)).toEqual([results, results]);
    });

    it('opens a changed one with its WOD and scores, corrected in a locked week', async () => {
      const sent = serve();
      renderEditor(`/admin/users/${marie.id}/activities/${session.id}`);

      expect(await screen.findByRole('checkbox', { name: /Fran/ })).toBeChecked();
      expect(total()).toHaveValue('40');
      type(total(), '45');
      fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));

      expect(await screen.findByRole('heading', { level: 3, name: 'Défi 1' })).toBeInTheDocument();
      await confirm("Confirmer la modification de l'activité", 'Enregistrer la modification');
      expect(await screen.findByText('Fiche du compte')).toBeInTheDocument();
      const results = [{ wod_id: 'fran', rx: false, reps: 45 }];
      expect(sent.map(({ method, body }) => [method, body.dry_run, body.wod_results])).toEqual([
        ['PATCH', true, results],
        ['PATCH', false, results],
      ]);
    });

    it('sends no result once its WOD is taken away', async () => {
      const sent = serve();
      renderEditor(`/admin/users/${marie.id}/activities/${session.id}`);
      fireEvent.click(await screen.findByRole('checkbox', { name: /Fran/ }));
      fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));

      await confirm("Confirmer la modification de l'activité", 'Enregistrer la modification');
      expect(await screen.findByText('Fiche du compte')).toBeInTheDocument();
      expect(sent.map(({ body }) => [body.dry_run, 'wod_results' in body])).toEqual([
        [true, false],
        [false, false],
      ]);
    });

    it('checks several WODs, kept back from the preview and sent with the change', async () => {
      const sent = serve();
      renderEditor(`/admin/users/${marie.id}/activities/${session.id}`);
      expect(await screen.findByRole('checkbox', { name: /Fran/ })).toBeChecked();
      fireEvent.click(screen.getByRole('checkbox', { name: /Murph/ }));
      type(totalOf(/Murph/), '50');
      fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));
      fireEvent.click(await screen.findByRole('button', { name: 'Modifier la saisie' }));

      expect(await screen.findByRole('checkbox', { name: /Murph/ })).toBeChecked();
      expect(screen.getByRole('checkbox', { name: /Fran/ })).toBeChecked();
      expect(totalOf(/Fran/)).toHaveValue('40');
      expect(totalOf(/Murph/)).toHaveValue('50');
      fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));
      await confirm("Confirmer la modification de l'activité", 'Enregistrer la modification');
      expect(await screen.findByText('Fiche du compte')).toBeInTheDocument();
      const results = [
        { wod_id: 'fran', rx: false, reps: 40 },
        { wod_id: 'murph', rx: false, reps: 50 },
      ];
      expect(sent.map(({ body }) => [body.dry_run, body.wod_results])).toEqual([
        [true, results],
        [true, results],
        [false, results],
      ]);
    });

    describe('changed into another sport, its WOD no longer shown', () => {
      // Its recorded result goes back as it is: the server refuses it for a run.
      const refusing = () =>
        serve(({ body }) =>
          body.wod_results
            ? HttpResponse.json(
                { error: { code: 'scores_not_allowed', message: 'Refused' } },
                { status: 422 },
              )
            : undefined,
        );
      const runInstead = async () => {
        renderEditor(`/admin/users/${marie.id}/activities/${session.id}`);
        expect(await screen.findByRole('checkbox', { name: /Fran/ })).toBeChecked();
        fireEvent.click(screen.getByRole('radio', { name: 'Course' }));
        type(textbox('Distance en kilomètres'), '8,2');
        fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));
        const dialog = await screen.findByRole('dialog', { name: 'Retirer le WOD\u00a0?' });
        expect(dialog).toHaveTextContent("Cette activité n'est plus du CrossFit");
        return dialog;
      };

      it('sends its result back, then the preview and the change without it once removed', async () => {
        const sent = refusing();
        const dialog = await runInstead();
        fireEvent.click(
          within(dialog).getByRole('button', { name: "Retirer le WOD et voir l'aperçu" }),
        );

        await confirm("Confirmer la modification de l'activité", 'Enregistrer la modification');
        expect(await screen.findByText('Fiche du compte')).toBeInTheDocument();
        expect(sent.map(({ body }) => [body.dry_run, body.wod_results])).toEqual([
          [true, [{ wod_id: 'fran', rx: false, reps: 40 }]],
          [true, undefined],
          [false, undefined],
        ]);
      });

      it('says the refusal, the entry kept, when the WOD is kept', async () => {
        const sent = refusing();
        const dialog = await runInstead();
        fireEvent.click(within(dialog).getByRole('button', { name: 'Garder le WOD' }));

        expect(await screen.findByRole('alert')).toHaveTextContent(
          'son sport doit rester CrossFit',
        );
        expect(screen.getByRole('radio', { name: 'Course' })).toBeChecked();
        expect(sent).toHaveLength(1);
      });

      it('removes only the WOD the refusal names, the other sent back again', async () => {
        // It also carries Murph, of the challenge the account left.
        const murph = {
          ...session.wod_results[0],
          challenge_id: second.id,
          wod_id: 'murph',
          wod_title: 'Murph',
        };
        // Fran's challenge is known, Murph's left.
        const both = {
          ...session,
          contributions: [
            {
              ...{ challenge_id: first.id, challenge_title: first.title },
              ...{ distance_meters: null, duration_seconds: 0 },
            },
          ],
          wod_results: [...session.wod_results, murph],
        };
        server.use(...listing([both, before]));
        const sent = serve(({ body }) =>
          Array.isArray(body.wod_results) && body.wod_results.length === 2
            ? HttpResponse.json(
                {
                  error: {
                    code: 'wod_part_unavailable',
                    message: 'Refused',
                    params: { wods: 'fran' },
                  },
                },
                { status: 422 },
              )
            : undefined,
        );
        renderEditor(`/admin/users/${marie.id}/activities/${session.id}`);
        expect(await screen.findByRole('checkbox', { name: /Fran/ })).toBeChecked();
        fireEvent.click(screen.getByRole('radio', { name: 'Course' }));
        type(textbox('Distance en kilomètres'), '8,2');
        fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));
        const dialog = await screen.findByRole('dialog', { name: 'Retirer le WOD\u00a0?' });
        expect(dialog).toHaveTextContent('Ce WOD ne compte plus à cette date');
        // Fran only, with its challenge: Murph, of the challenge left, stays.
        expect(dialog).toHaveAccessibleDescription(new RegExp(`Fran, ${first.title}\\.\\s*À l'`));
        expect(within(dialog).getAllByRole('listitem')).toHaveLength(1);
        fireEvent.click(
          within(dialog).getByRole('button', { name: "Retirer le WOD et voir l'aperçu" }),
        );

        await confirm("Confirmer la modification de l'activité", 'Enregistrer la modification');
        expect(await screen.findByText('Fiche du compte')).toBeInTheDocument();
        const murphOnly = [{ wod_id: 'murph', rx: false, reps: 40 }];
        expect(sent.map(({ body }) => [body.dry_run, body.wod_results])).toEqual([
          [true, [{ wod_id: 'fran', rx: false, reps: 40 }, ...murphOnly]],
          [true, murphOnly],
          [false, murphOnly],
        ]);
      });
    });

    it('opens a changed one with its WOD and scores in English', async () => {
      await i18n.changeLanguage('en');
      try {
        serve();
        renderEditor(`/admin/users/${marie.id}/activities/${session.id}`);

        expect(await screen.findByRole('checkbox', { name: /Fran/ })).toBeChecked();
        expect(textbox('Total over the 8 intervals')).toHaveValue('40');
        expect(screen.getByRole('checkbox', { name: /Murph/ })).not.toBeChecked();
      } finally {
        await i18n.changeLanguage('fr');
      }
    });

    it('speaks of its sessions in English', async () => {
      await i18n.changeLanguage('en');
      try {
        serve();
        renderEditor(`/admin/users/${marie.id}/activities/new`);
        fireEvent.click(await screen.findByRole('radio', { name: 'CrossFit' }));
        type(screen.getByLabelText('Date'), '2026-11-11');
        type(textbox('Start hour'), '7');
        type(textbox('Hours'), '1');

        const choices = await screen.findByRole('group', { name: 'Défi 1' });
        expect(choices).toHaveTextContent(/Fran · already entered in its session on/);
      } finally {
        await i18n.changeLanguage('fr');
      }
    });
  });

  it("speaks of the account's challenges in the summary note, without a WOD", async () => {
    serve();
    renderEditor(`/admin/users/${marie.id}/activities/new`);
    await fill();
    const summary = screen.getByRole('region', { name: 'Résumé' });
    expect(summary).toHaveTextContent(
      "L'aperçu montre ce que l'activité apporte à chacun des défis du compte.",
    );
    expect(summary).not.toHaveTextContent(/tes défis/);

    await i18n.changeLanguage('en');
    try {
      expect(
        await within(summary).findByText(
          "Pace and speed are computed from the duration and the distance. The preview shows what the activity brings to each of the account's challenges.",
        ),
      ).toBeInTheDocument();
    } finally {
      await i18n.changeLanguage('fr');
    }
  });

  describe('the idempotency key of an addition', () => {
    /** The key of each change sent to the admin's activity routes. */
    function keysSent() {
      const keys: (string | null)[] = [];
      server.events.on('request:start', ({ request }) => {
        if (request.method !== 'GET' && new URL(request.url).pathname.includes('/activities')) {
          keys.push(request.headers.get('Idempotency-Key'));
        }
      });
      return keys;
    }

    it('goes with the preview and the addition of the same entry', async () => {
      serve();
      const keys = keysSent();
      renderEditor(`/admin/users/${marie.id}/activities/new`);
      await fill();
      fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));
      // Back to the entry and previewed again: still the same entry.
      fireEvent.click(await screen.findByRole('button', { name: 'Modifier la saisie' }));
      fireEvent.click(await screen.findByRole('button', { name: "Voir l'aperçu" }));
      await confirm("Confirmer l'ajout de l'activité", "Ajouter l'activité");

      expect(await screen.findByText('Fiche du compte')).toBeInTheDocument();
      expect(keys).toEqual(['key-1', 'key-1', 'key-1']);
    });

    it('is not sent to change an activity', async () => {
      serve();
      const keys = keysSent();
      renderEditor(`/admin/users/${marie.id}/activities/${locked.id}`);
      fireEvent.click(await screen.findByRole('button', { name: "Voir l'aperçu" }));
      await screen.findByRole('heading', { level: 2, name: 'Aperçu des changements' });

      expect(keys).toEqual([null]);
    });

    it('is new after a refusal, the same after no clear answer', async () => {
      const answers = [
        HttpResponse.json(
          { error: { code: 'activity_overlap', message: 'Overlap' } },
          { status: 422 },
        ),
        undefined,
        HttpResponse.json({ error: { code: 'internal_error', message: 'Boom' } }, { status: 500 }),
      ];
      serve(() => answers.shift());
      const keys = keysSent();
      renderEditor(`/admin/users/${marie.id}/activities/new`);
      await fill();
      fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));
      await screen.findByRole('alert');
      fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));
      const dialog = await confirm("Confirmer l'ajout de l'activité", "Ajouter l'activité");
      await within(dialog).findByRole('alert');
      fireEvent.click(within(dialog).getByRole('button', { name: "Ajouter l'activité" }));

      expect(await screen.findByText('Fiche du compte')).toBeInTheDocument();
      expect(keys).toEqual(['key-1', 'key-2', 'key-2', 'key-2']);
    });

    it('is new for an entry corrected after no clear answer', async () => {
      const answers = [
        undefined,
        HttpResponse.json({ error: { code: 'internal_error', message: 'Boom' } }, { status: 500 }),
      ];
      const sent = serve(() => answers.shift());
      const keys = keysSent();
      renderEditor(`/admin/users/${marie.id}/activities/new`);
      await fill();
      fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));
      const dialog = await confirm("Confirmer l'ajout de l'activité", "Ajouter l'activité");
      await within(dialog).findByRole('alert');
      fireEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));
      fireEvent.click(screen.getByRole('button', { name: 'Modifier la saisie' }));
      type(await screen.findByRole('textbox', { name: 'Distance en kilomètres' }), '12');
      fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));
      await confirm("Confirmer l'ajout de l'activité", "Ajouter l'activité");

      expect(await screen.findByText('Fiche du compte')).toBeInTheDocument();
      expect(keys).toEqual(['key-1', 'key-1', 'key-2', 'key-2']);
      expect(sent.map(({ body }) => body.distance_meters)).toEqual([8200, 8200, 12000, 12000]);
    });

    it('is the first one again, back to the entry that got no clear answer', async () => {
      const answers = [
        undefined,
        HttpResponse.json({ error: { code: 'internal_error', message: 'Boom' } }, { status: 500 }),
      ];
      serve(() => answers.shift());
      const keys = keysSent();
      renderEditor(`/admin/users/${marie.id}/activities/new`);
      await fill();
      fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));
      const dialog = await confirm("Confirmer l'ajout de l'activité", "Ajouter l'activité");
      await within(dialog).findByRole('alert');
      fireEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));
      for (const distance of ['12', '8,2']) {
        fireEvent.click(screen.getByRole('button', { name: 'Modifier la saisie' }));
        type(await screen.findByRole('textbox', { name: 'Distance en kilomètres' }), distance);
        fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));
        await screen.findByRole('heading', { level: 2, name: 'Aperçu des changements' });
      }
      await confirm("Confirmer l'ajout de l'activité", "Ajouter l'activité");

      expect(await screen.findByText('Fiche du compte')).toBeInTheDocument();
      expect(keys).toEqual(['key-1', 'key-1', 'key-2', 'key-1', 'key-1']);
    });
  });

  it('says the refusal of the preview in the admin words, the entry kept', async () => {
    serve(() =>
      HttpResponse.json(
        { error: { code: 'activity_overlap', message: 'Overlap' } },
        { status: 422 },
      ),
    );
    renderEditor(`/admin/users/${marie.id}/activities/new`);
    await fill();
    fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Cette activité chevauche une autre activité de ce compte.',
    );
    expect(textbox('Minutes')).toHaveValue('46');
  });

  it('says a refused WOD without offering to remove it', async () => {
    serve(() =>
      HttpResponse.json(
        { error: { code: 'scores_not_allowed', message: 'Refused' } },
        { status: 422 },
      ),
    );
    renderEditor(`/admin/users/${marie.id}/activities/new`);
    await fill();
    fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));

    expect(await screen.findByRole('alert')).toHaveTextContent('son sport doit rester CrossFit');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('comes back from the preview to the entry sent', async () => {
    serve();
    renderEditor(`/admin/users/${marie.id}/activities/new`);
    await fill();
    fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));
    fireEvent.click(await screen.findByRole('button', { name: 'Modifier la saisie' }));

    expect(await screen.findByRole('radio', { name: 'Course' })).toBeChecked();
    expect(screen.getByLabelText('Date')).toHaveValue('2026-11-12');
    expect(textbox('Minutes')).toHaveValue('46');
    expect(textbox('Distance en kilomètres')).toHaveValue('8,2');
  });

  it('asks before leaving the preview and the reason', async () => {
    serve();
    const router = renderEditor(`/admin/users/${marie.id}/activities/new`);

    await fill();
    fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));
    await screen.findByRole('heading', { level: 2, name: 'Aperçu des changements' });

    void router.navigate(`/admin/users/${marie.id}`);
    const leave = await screen.findByRole('dialog', {
      name: 'Quitter sans appliquer le changement\u00a0?',
    });
    fireEvent.click(within(leave).getByRole('button', { name: 'Rester' }));
    await waitFor(() => expect(leave).not.toBeVisible());

    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }));
    void router.navigate(`/admin/users/${marie.id}`);
    fireEvent.click(
      within(
        await screen.findByRole('dialog', { name: 'Quitter sans appliquer le changement\u00a0?' }),
      ).getByRole('button', { name: 'Quitter' }),
    );
    expect(await screen.findByText('Fiche du compte')).toBeInTheDocument();
  });

  it('says so for an activity the account does not have', async () => {
    renderEditor(`/admin/users/${marie.id}/activities/00000000-0000-4000-8000-000000000999`);
    expect(
      await screen.findByText(
        "Cette activité n'existe plus : elle a peut-être été supprimée entre-temps.",
      ),
    ).toBeInTheDocument();
  });

  it('offers no entry for a deleted account', async () => {
    renderEditor(`/admin/users/${deleted.id}/activities/new`);
    expect(
      await screen.findByText('Ce compte est supprimé : ses activités sont effacées.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('form')).not.toBeInTheDocument());
  });
  it("reads the start on the device when the account's ongoing challenges share no zone", async () => {
    server.use(
      http.get('*/api/v1/admin/users/:userId/challenges', () =>
        HttpResponse.json({
          items: ['Europe/Paris', 'America/Montreal'].map((timezone) => ({
            ...first,
            timezone,
            status: 'ongoing',
            deleted_at: null,
            participant_status: 'active',
          })),
          next_cursor: null,
        }),
      ),
    );
    // The zones come with the list: no challenge is read on its own.
    const read = vi.fn(() => failure(500));
    server.use(http.get('*/api/v1/admin/challenges/:challengeId', read));
    const sent = serve();
    renderEditor(`/admin/users/${marie.id}/activities/new`);
    await fill();
    fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));

    await screen.findByRole('heading', { level: 2, name: 'Aperçu des changements' });
    // 18:30 in Tokyo, the device given to the editor.
    expect(sent[0]?.body.started_at).toBe('2026-11-12T09:30:00.000Z');
    expect(read).not.toHaveBeenCalled();
  });

  it('says when the account cannot have an activity yet', async () => {
    serve(() =>
      HttpResponse.json(
        { error: { code: 'profile_incomplete', message: 'Incomplete' } },
        { status: 422 },
      ),
    );
    renderEditor(`/admin/users/${marie.id}/activities/new`);
    await fill();
    fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Ce compte n'a pas encore complété son profil (prénom, nom et division)",
    );
  });

  it.each([500, 429] as const)(
    'keeps the entry under way when reading the account again fails (%i)',
    async (status) => {
      const queryClient = createTestQueryClient();
      renderEditor(`/admin/users/${marie.id}/activities/new`, queryClient);
      await fill();

      server.use(
        http.get('*/api/v1/admin/users/:userId', () => failure(status)),
        http.get('*/api/v1/admin/users/:userId/challenges', () => failure(status)),
        http.get('*/api/v1/admin/challenges/:challengeId', () => failure(status)),
        http.get('*/api/v1/sports', () => failure(status)),
      );
      await refreshAll(queryClient);

      expect(textbox('Minutes')).toHaveValue('46');
      expect(textbox('Distance en kilomètres')).toHaveValue('8,2');
      expect(screen.getByRole('radio', { name: 'Course' })).toBeChecked();
      expect(screen.queryByRole('button', { name: 'Réessayer' })).not.toBeInTheDocument();
    },
  );

  it('keeps an activity being changed when reading the account again fails', async () => {
    const queryClient = createTestQueryClient();
    renderEditor(`/admin/users/${marie.id}/activities/${locked.id}`, queryClient);
    const minutes = await screen.findByRole('textbox', { name: 'Minutes' });
    type(minutes, '59');

    server.use(
      http.get('*/api/v1/admin/users/:userId', () => failure(500)),
      http.get('*/api/v1/admin/activities/:activityId', () => failure(500)),
    );
    await refreshAll(queryClient);

    expect(textbox('Minutes')).toHaveValue('59');
  });

  it.each([
    ['the account', '*/api/v1/admin/users/:userId'],
    ['its challenges', '*/api/v1/admin/users/:userId/challenges'],
    ['the sports', '*/api/v1/sports'],
  ])('offers a retry when %s cannot be read at first', async (_, route) => {
    let calls = 0;
    server.use(
      http.get(route, () => {
        calls += 1;
        return calls === 1 ? failure(500) : undefined;
      }),
    );
    renderEditor(`/admin/users/${marie.id}/activities/new`);

    fireEvent.click(await screen.findByRole('button', { name: 'Réessayer' }));

    expect(await screen.findByRole('radio', { name: 'Course' })).toBeInTheDocument();
  });

  it('reads the activity changed in one request, with a retry', async () => {
    const paths: string[] = [];
    server.events.on('request:start', ({ request }) => {
      const { pathname } = new URL(request.url);
      if (pathname.includes('/activities')) paths.push(pathname);
    });
    let failed = false;
    server.use(
      http.get('*/api/v1/admin/activities/:activityId', () => {
        if (failed) return undefined;
        failed = true;
        return failure(500);
      }),
    );
    renderEditor(`/admin/users/${marie.id}/activities/${locked.id}`);

    try {
      fireEvent.click(await screen.findByRole('button', { name: 'Réessayer' }));

      expect(await screen.findByRole('textbox', { name: 'Minutes' })).toBeInTheDocument();
      const path = `/api/v1/admin/activities/${locked.id}`;
      expect(paths).toEqual([path, path]);
    } finally {
      server.events.removeAllListeners();
    }
  });

  it('does not open the activity of another account', async () => {
    server.use(...listing([{ ...locked, user_id: deleted.id }]));
    renderEditor(`/admin/users/${marie.id}/activities/${locked.id}`);

    expect(
      await screen.findByText(
        "Cette activité n'existe plus : elle a peut-être été supprimée entre-temps.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Minutes' })).not.toBeInTheDocument();
  });

  it('offers a retry when a next page of the challenges giving the zone fails', async () => {
    // An empty first page, then a next page failing once.
    let failed = false;
    server.use(
      http.get('*/api/v1/admin/users/:userId/challenges', ({ request }) => {
        if (new URL(request.url).searchParams.get('cursor') === null) {
          return HttpResponse.json({ items: [], next_cursor: '0' });
        }
        if (failed) return undefined;
        failed = true;
        return failure(500);
      }),
    );
    renderEditor(`/admin/users/${marie.id}/activities/${locked.id}`);

    fireEvent.click(await screen.findByRole('button', { name: 'Réessayer' }));
    expect(
      screen.queryByText(
        "Cette activité n'existe plus : elle a peut-être été supprimée entre-temps.",
      ),
    ).not.toBeInTheDocument();

    expect(await screen.findByRole('textbox', { name: 'Minutes' })).toBeInTheDocument();
  });

  it('says the account does not exist when reading it again answers so', async () => {
    const queryClient = createTestQueryClient();
    renderEditor(`/admin/users/${marie.id}/activities/new`, queryClient);
    await screen.findByRole('radio', { name: 'Course' });

    server.use(
      http.get('*/api/v1/admin/users/:userId', () =>
        HttpResponse.json({ error: { code: 'user_not_found', message: 'gone' } }, { status: 404 }),
      ),
    );
    await refreshAll(queryClient);

    expect(screen.getByText("Ce compte n'existe pas.")).toBeInTheDocument();
  });
});
