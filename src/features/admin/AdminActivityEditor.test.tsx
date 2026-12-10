import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18n from 'i18next';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { AdminCorrection } from '../../api/hooks/admin/useAdminCorrection';
import {
  mockActivities,
  mockAdminChallengeDetail,
  mockAdminChallenges,
  mockAdminUsers,
} from '../../mocks/handlers';
import { server } from '../../mocks/server';
import { AppProviders } from '../../test/AppProviders';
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
  const options = Intl.DateTimeFormat().resolvedOptions();
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
    ...options,
    timeZone: 'Asia/Tokyo',
  });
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
    expect(sent[1]?.body).not.toHaveProperty('scores');
  });

  describe('with the scores of a WOD', () => {
    // The locked activity, a CrossFit session that carries a WOD's score.
    const crossfit = {
      ...locked,
      sport_code: 'crossfit',
      distance_meters: null,
      elevation_gain_meters: null,
      created_at: locked.started_at,
      admin_change: null,
      scores: [
        {
          challenge_id: first.id,
          wod_id: '00000000-0000-4000-8000-0000000002a1',
          wod_title: null,
          day: '2026-11-09',
          part_id: '00000000-0000-4000-8000-0000000003a1',
          part_position: 1,
          score_type: 'rounds_reps' as const,
          load_unit: null,
          rx: true,
          time_seconds: null,
          rounds: 6,
          reps: 0,
          calories: null,
          load: null,
          height_distance_meters: null,
        },
      ],
    };
    beforeEach(() => {
      server.use(
        http.get('*/api/v1/admin/users/:userId/activities', () =>
          HttpResponse.json({ items: [crossfit], next_cursor: null }),
        ),
      );
    });

    // Its challenge is not a CrossFit one of the account: no WOD of it is shown,
    // so the scores go back as recorded.
    it('sends them back as recorded with the preview and the change, in a locked week', async () => {
      const sent = serve();
      renderEditor(`/admin/users/${marie.id}/activities/${crossfit.id}`);
      type(await screen.findByRole('textbox', { name: 'Minutes' }), '50');
      fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));

      await confirm("Confirmer la modification de l'activité", 'Enregistrer la modification');
      expect(await screen.findByText('Fiche du compte')).toBeInTheDocument();
      const kept = [
        { part_id: '00000000-0000-4000-8000-0000000003a1', rx: true, rounds: 6, reps: 0 },
      ];
      expect(sent.map(({ body }) => [body.dry_run, body.scores])).toEqual([
        [true, kept],
        [false, kept],
      ]);
    });

    it.each([
      ['wod_day_already_entered', 422, 'Ce compte a déjà un WOD ce jour-là dans ce défi'],
      ['wod_already_entered', 422, 'Ce compte a déjà saisi ce WOD'],
      ['score_already_entered', 409, 'Ce compte a déjà saisi ce WOD'],
    ])('says why the server refuses them (%s)', async (code, status, message) => {
      serve(() => HttpResponse.json({ error: { code, message: 'Refused' } }, { status }));
      renderEditor(`/admin/users/${marie.id}/activities/${crossfit.id}`);
      fireEvent.click(await screen.findByRole('button', { name: "Voir l'aperçu" }));

      expect(await screen.findByRole('alert')).toHaveTextContent(message);
    });

    describe('no longer allowed by the change', () => {
      const removal = (name = 'Retirer le WOD ?') => screen.findByRole('dialog', { name });
      const kept = [
        { part_id: '00000000-0000-4000-8000-0000000003a1', rx: true, rounds: 6, reps: 0 },
      ];

      /** The session changed to yoga: refused with `code` while it sends a score. */
      const refused = async (code: string) => {
        const sent = serve(({ body }) =>
          body.scores
            ? HttpResponse.json({ error: { code, message: 'Refused' } }, { status: 422 })
            : undefined,
        );
        renderEditor(`/admin/users/${marie.id}/activities/${crossfit.id}`);
        fireEvent.click(await screen.findByRole('radio', { name: 'Yoga' }));
        fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));
        return sent;
      };

      it('previews and makes the change without its scores once the admin agrees', async () => {
        const sent = await refused('scores_not_allowed');
        const dialog = await removal();
        expect(dialog).toHaveTextContent("Cette activité n'est plus du CrossFit");
        fireEvent.click(
          within(dialog).getByRole('button', { name: "Retirer le WOD et voir l'aperçu" }),
        );

        await confirm("Confirmer la modification de l'activité", 'Enregistrer la modification');
        expect(await screen.findByText('Fiche du compte')).toBeInTheDocument();
        expect(sent.map(({ body }) => [body.dry_run, body.scores])).toEqual([
          [true, kept],
          [true, undefined],
          [false, undefined],
        ]);
      });

      it('says why the preview without the WOD is refused in turn', async () => {
        const sent = serve(({ body }) =>
          HttpResponse.json(
            { error: { code: body.scores ? 'scores_not_allowed' : 'activity_overlap' } },
            { status: 422 },
          ),
        );
        renderEditor(`/admin/users/${marie.id}/activities/${crossfit.id}`);
        fireEvent.click(await screen.findByRole('radio', { name: 'Yoga' }));
        fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));
        fireEvent.click(
          within(await removal()).getByRole('button', { name: "Retirer le WOD et voir l'aperçu" }),
        );

        expect(await screen.findByRole('alert')).toHaveTextContent(
          'chevauche une autre activité de ce compte',
        );
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(sent.map(({ body }) => body.scores)).toEqual([kept, undefined]);
      });

      // Texts that address no one: the app's own suit the admin.
      it.each([
        ['wod_other_week', 'dans une autre semaine que sa date de début'],
        ['scores_not_allowed', 'son sport doit rester CrossFit'],
        ['wod_part_unavailable', "Le WOD de cette activité n'est plus disponible"],
      ])('keeps the refusal and the entry when the WOD is kept (%s)', async (code, message) => {
        const sent = await refused(code);
        fireEvent.click(within(await removal()).getByRole('button', { name: 'Garder le WOD' }));

        expect(await screen.findByRole('alert')).toHaveTextContent(message);
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(screen.getByRole('radio', { name: 'Yoga' })).toBeChecked();
        expect(sent).toHaveLength(1);
      });

      it('speaks of the account in English', async () => {
        await i18n.changeLanguage('en');
        try {
          serve(() =>
            HttpResponse.json(
              { error: { code: 'wod_part_unavailable', message: 'Refused' } },
              { status: 422 },
            ),
          );
          renderEditor(`/admin/users/${marie.id}/activities/${crossfit.id}`);
          fireEvent.click(await screen.findByRole('button', { name: 'See the preview' }));

          const dialog = await removal('Remove the WOD?');
          expect(dialog).toHaveTextContent('this account is no longer in its challenge');
          expect(
            within(dialog).getByRole('button', { name: 'Remove the WOD and see the preview' }),
          ).toBeInTheDocument();
        } finally {
          await i18n.changeLanguage('fr');
        }
      });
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
      server.use(
        http.get('*/api/v1/admin/users/:userId/activities', () =>
          HttpResponse.json({ items: [{ ...kept, repetitions }], next_cursor: null }),
        ),
      );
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
    const part = {
      ...{ id: 'part-a', position: 1, description: '50 burpees', score_type: 'reps' },
      ...{ time_cap_seconds: null, load_unit: null, editable: true },
    };
    // The WODs of the week of 9 November, locked since the 16th.
    const wods = [
      { id: 'fran', day: '2026-11-09', title: 'Fran', description: '21-15-9', parts: [part] },
      { id: 'murph', day: '2026-11-10', title: 'Murph', description: 'Run', parts: [part] },
    ];
    // Its session of Monday 9 November, 7:30, already carries Fran.
    const session = {
      ...locked,
      ...{ sport_code: 'crossfit', distance_meters: null, elevation_gain_meters: null },
      ...{ created_at: locked.started_at, admin_change: null },
      scores: [
        {
          ...{ challenge_id: first.id, wod_id: 'fran', wod_title: 'Fran', day: '2026-11-09' },
          ...{ part_id: 'part-a', part_position: 1, score_type: 'reps' as const, rx: false },
          ...{ load_unit: null, time_seconds: null, rounds: null, reps: 40, calories: null },
          ...{ load: null, height_distance_meters: null },
        },
      ],
    };
    // One of the week before carries Murph: it closes nothing this week.
    const before = {
      ...session,
      id: 'before',
      started_at: '2026-11-03T12:30:00Z',
      scores: session.scores.map((score) => ({ ...score, wod_id: 'murph' })),
    };
    beforeEach(() => {
      if (!third || !fourth) throw new Error('No mocks');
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
        http.get('*/api/v1/admin/users/:userId/activities', () =>
          HttpResponse.json({ items: [session, before], next_cursor: null }),
        ),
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
          .getAllByRole('radio')
          .map((radio) => radio.closest('label')?.textContent),
      ).toEqual(['mardi 10 nov. · Murph', 'Aucun WOD · présence seulement']);
      expect(choices).toHaveTextContent(/lundi 9 nov\. · déjà saisi dans sa séance du/);
    });

    it('speaks of its session that already carries a WOD that day', async () => {
      serve();
      renderEditor(`/admin/users/${marie.id}/activities/new`);
      await fillSession('2026-11-09', '18');

      const section = await screen.findByRole('region', { name: 'Scores de WOD' });
      expect(
        await within(section).findByText(/Ce compte a déjà enregistré un WOD ce jour-là/),
      ).toHaveTextContent(
        'Ce compte a déjà enregistré un WOD ce jour-là dans ce défi : celui du lundi 9 nov., dans sa séance de 7:30. Cette séance ne compte que pour sa présence.',
      );
    });

    it('says its session counts for its attendance in a week without WOD', async () => {
      server.use(
        http.get('*/api/v1/challenges/:challengeId/wods', () => HttpResponse.json({ wods: [] })),
      );
      serve();
      renderEditor(`/admin/users/${marie.id}/activities/new`);
      await fillSession();

      expect(
        await screen.findByText('Pas de WOD cette semaine : la séance compte pour sa présence.'),
      ).toBeInTheDocument();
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
      fireEvent.click(await screen.findByRole('radio', { name: /Murph/ }));
      type(textbox('Score de la partie A'), '50');

      const summary = screen.getByRole('region', { name: 'Résumé' });
      expect(within(summary).getByText(/50 burpees/)).toBeInTheDocument();
      expect(summary).toHaveTextContent(
        'les autres séances de ce compte ce jour-là y compteront pour sa présence',
      );
      expect(summary).not.toHaveTextContent(/Scores modifiables/);
      expect(asked).not.toHaveBeenCalled();
    });

    it('sends the scores with the preview and the change, in a locked week', async () => {
      const sent = serve();
      renderEditor(`/admin/users/${marie.id}/activities/new`);
      await fillSession();
      fireEvent.click(await screen.findByRole('radio', { name: /Murph/ }));
      type(textbox('Score de la partie A'), '50');
      fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));

      expect(await screen.findByRole('heading', { level: 3, name: 'Défi 1' })).toBeInTheDocument();
      await confirm("Confirmer l'ajout de l'activité", "Ajouter l'activité");
      expect(await screen.findByText('Fiche du compte')).toBeInTheDocument();
      const scores = [{ part_id: 'part-a', rx: false, reps: 50 }];
      expect(sent.map(({ body }) => [body.dry_run, body.scores])).toEqual([
        [true, scores],
        [false, scores],
      ]);
    });

    it('keeps the WOD chosen and its scores when back from the preview', async () => {
      const sent = serve();
      renderEditor(`/admin/users/${marie.id}/activities/new`);
      await fillSession();
      fireEvent.click(await screen.findByRole('radio', { name: /Murph/ }));
      type(textbox('Score de la partie A'), '50');
      fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));
      fireEvent.click(await screen.findByRole('button', { name: 'Modifier la saisie' }));

      expect(await screen.findByRole('radio', { name: /Murph/ })).toBeChecked();
      expect(textbox('Score de la partie A')).toHaveValue('50');
      fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));
      await waitFor(() => expect(sent).toHaveLength(2));
      const scores = [{ part_id: 'part-a', rx: false, reps: 50 }];
      expect(sent.map(({ body }) => body.scores)).toEqual([scores, scores]);
    });

    it('sends no WOD score once another sport is chosen back from the preview', async () => {
      const sent = serve();
      const queryClient = createTestQueryClient();
      renderEditor(`/admin/users/${marie.id}/activities/new`, queryClient);
      await fillSession();
      fireEvent.click(await screen.findByRole('radio', { name: /Murph/ }));
      type(textbox('Score de la partie A'), '50');
      fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));
      // Back to the fields while the WODs load again.
      server.use(http.get('*/api/v1/challenges/:challengeId/wods', () => new Promise(() => {})));
      queryClient.removeQueries({ predicate: ({ queryKey }) => queryKey.includes('wods') });
      fireEvent.click(await screen.findByRole('button', { name: 'Modifier la saisie' }));
      fireEvent.click(await screen.findByRole('radio', { name: 'Course' }));
      type(textbox('Distance en kilomètres'), '8,2');
      fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));

      await waitFor(() => expect(sent).toHaveLength(2));
      expect(sent.map(({ body }) => 'scores' in body)).toEqual([true, false]);
    });

    it('keeps no WOD chosen in a changed one when back from the preview', async () => {
      const sent = serve();
      renderEditor(`/admin/users/${marie.id}/activities/${session.id}`);
      fireEvent.click(await screen.findByRole('radio', { name: /Aucun WOD/ }));
      fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));
      fireEvent.click(await screen.findByRole('button', { name: 'Modifier la saisie' }));

      expect(await screen.findByRole('radio', { name: /Aucun WOD/ })).toBeChecked();
      fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));
      await waitFor(() => expect(sent).toHaveLength(2));
      expect(sent.map(({ body }) => 'scores' in body)).toEqual([false, false]);
    });

    it('keeps the corrected scores of a changed one when back from the preview', async () => {
      const sent = serve();
      renderEditor(`/admin/users/${marie.id}/activities/${session.id}`);
      expect(await screen.findByRole('radio', { name: /Fran/ })).toBeChecked();
      type(textbox('Score de la partie A'), '45');
      fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));
      fireEvent.click(await screen.findByRole('button', { name: 'Modifier la saisie' }));

      expect(await screen.findByRole('radio', { name: /Fran/ })).toBeChecked();
      expect(textbox('Score de la partie A')).toHaveValue('45');
      fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));
      await waitFor(() => expect(sent).toHaveLength(2));
      const scores = [{ part_id: 'part-a', rx: false, reps: 45 }];
      expect(sent.map(({ body }) => body.scores)).toEqual([scores, scores]);
    });

    it('opens a changed one with its WOD and scores, corrected in a locked week', async () => {
      const sent = serve();
      renderEditor(`/admin/users/${marie.id}/activities/${session.id}`);

      expect(await screen.findByRole('radio', { name: /Fran/ })).toBeChecked();
      const score = textbox('Score de la partie A');
      expect(score).toHaveValue('40');
      type(score, '45');
      fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));

      expect(await screen.findByRole('heading', { level: 3, name: 'Défi 1' })).toBeInTheDocument();
      await confirm("Confirmer la modification de l'activité", 'Enregistrer la modification');
      expect(await screen.findByText('Fiche du compte')).toBeInTheDocument();
      const scores = [{ part_id: 'part-a', rx: false, reps: 45 }];
      expect(sent.map(({ method, body }) => [method, body.dry_run, body.scores])).toEqual([
        ['PATCH', true, scores],
        ['PATCH', false, scores],
      ]);
    });

    it('sends back as recorded the score of a challenge it left, with the corrected one', async () => {
      const [fran] = session.scores;
      if (!fran) throw new Error('No score');
      const left = {
        ...fran,
        challenge_id: second.id,
        wod_id: 'cindy',
        part_id: 'part-b',
        reps: 12,
      };
      server.use(
        http.get('*/api/v1/admin/users/:userId/activities', () =>
          HttpResponse.json({ items: [{ ...session, scores: [fran, left] }], next_cursor: null }),
        ),
      );
      const sent = serve();
      renderEditor(`/admin/users/${marie.id}/activities/${session.id}`);
      expect(await screen.findByRole('radio', { name: /Fran/ })).toBeChecked();
      type(textbox('Score de la partie A'), '45');
      fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));

      await waitFor(() => expect(sent).toHaveLength(1));
      expect(sent[0]?.body.scores).toEqual([
        { part_id: 'part-a', rx: false, reps: 45 },
        { part_id: 'part-b', rx: false, reps: 12 },
      ]);
    });

    it('sends a changed one by the parts its WOD has once the program reloads', async () => {
      const sent = serve();
      const queryClient = createTestQueryClient();
      renderEditor(`/admin/users/${marie.id}/activities/${session.id}`, queryClient);
      expect(await screen.findByRole('radio', { name: /Fran/ })).toBeChecked();
      type(textbox('Score de la partie A'), '45');
      // Meanwhile Fran gets a part B.
      const added = { ...part, id: 'part-b', position: 2, description: '30 pompes' };
      server.use(
        http.get('*/api/v1/challenges/:challengeId/wods', () =>
          HttpResponse.json({ wods: [{ ...wods[0], parts: [part, added] }, wods[1]] }),
        ),
      );
      await refreshAll(queryClient);
      type(textbox('Score de la partie B'), '12');
      fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));

      await waitFor(() => expect(sent).toHaveLength(1));
      expect(sent[0]?.body.scores).toEqual([
        { part_id: 'part-a', rx: false, reps: 45 },
        { part_id: 'part-b', rx: false, reps: 12 },
      ]);
    });

    it('drops the score of a part its WOD no longer has once the program reloads', async () => {
      const sent = serve();
      const queryClient = createTestQueryClient();
      renderEditor(`/admin/users/${marie.id}/activities/${session.id}`, queryClient);
      expect(await screen.findByRole('radio', { name: /Fran/ })).toBeChecked();
      // Meanwhile Fran's part A is replaced by a part B.
      const other = { ...part, id: 'part-b', description: '30 pompes' };
      server.use(
        http.get('*/api/v1/challenges/:challengeId/wods', () =>
          HttpResponse.json({ wods: [{ ...wods[0], parts: [other] }, wods[1]] }),
        ),
      );
      await refreshAll(queryClient);
      type(textbox('Score de la partie A'), '12');
      fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));

      await waitFor(() => expect(sent).toHaveLength(1));
      expect(sent[0]?.body.scores).toEqual([{ part_id: 'part-b', rx: false, reps: 12 }]);
    });

    it('sends no score once its WOD is taken away', async () => {
      const sent = serve();
      renderEditor(`/admin/users/${marie.id}/activities/${session.id}`);
      fireEvent.click(await screen.findByRole('radio', { name: /Aucun WOD/ }));
      fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));

      await confirm("Confirmer la modification de l'activité", 'Enregistrer la modification');
      expect(await screen.findByText('Fiche du compte')).toBeInTheDocument();
      expect(sent.map(({ body }) => [body.dry_run, 'scores' in body])).toEqual([
        [true, false],
        [false, false],
      ]);
    });

    it('opens a changed one with its WOD and scores in English', async () => {
      await i18n.changeLanguage('en');
      try {
        serve();
        renderEditor(`/admin/users/${marie.id}/activities/${session.id}`);

        expect(await screen.findByRole('radio', { name: /Fran/ })).toBeChecked();
        expect(textbox('Score of part A')).toHaveValue('40');
        expect(screen.getByRole('radio', { name: /No WOD/ })).not.toBeChecked();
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
        expect(choices).toHaveTextContent(/Monday, Nov 9 · already entered in its session on/);
        type(screen.getByLabelText('Date'), '2026-11-09');
        type(textbox('Start hour'), '18');
        expect(
          await screen.findByText(/This account already recorded a WOD that day/),
        ).toHaveTextContent(
          /in its session at 7:30 AM\. This session only counts for its attendance\.$/,
        );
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

  it('says a refused WOD without asking when no score goes back as recorded', async () => {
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
      name: 'Quitter sans appliquer le changement ?',
    });
    fireEvent.click(within(leave).getByRole('button', { name: 'Rester' }));
    await waitFor(() => expect(leave).not.toBeVisible());

    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }));
    void router.navigate(`/admin/users/${marie.id}`);
    fireEvent.click(
      within(
        await screen.findByRole('dialog', { name: 'Quitter sans appliquer le changement ?' }),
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
      http.get('*/api/v1/admin/challenges/:challengeId', ({ params }) => {
        const summary = mockAdminChallenges.find(
          (challenge) => challenge.id === params.challengeId,
        );
        if (!summary) return HttpResponse.json({}, { status: 404 });
        // Défi 5 and Défi 8 are ongoing, the account active in both.
        const timezone =
          summary.id === mockAdminChallenges[4]?.id ? 'Europe/Paris' : 'America/Montreal';
        return HttpResponse.json(mockAdminChallengeDetail({ ...summary, timezone }));
      }),
    );
    const sent = serve();
    renderEditor(`/admin/users/${marie.id}/activities/new`);
    await fill();
    fireEvent.click(screen.getByRole('button', { name: "Voir l'aperçu" }));

    await screen.findByRole('heading', { level: 2, name: 'Aperçu des changements' });
    // 18:30 in Tokyo, the device given to the editor.
    expect(sent[0]?.body.started_at).toBe('2026-11-12T09:30:00.000Z');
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
      http.get('*/api/v1/admin/users/:userId/activities', () => failure(500)),
    );
    await refreshAll(queryClient);

    expect(textbox('Minutes')).toHaveValue('59');
  });

  it.each([
    ['the account', '*/api/v1/admin/users/:userId'],
    ['its challenges', '*/api/v1/admin/users/:userId/challenges'],
    ['an ongoing challenge of the account', '*/api/v1/admin/challenges/:challengeId'],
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

  it.each([
    [
      'the activities looked through for the one changed',
      '*/api/v1/admin/users/:userId/activities',
    ],
    ['the challenges giving the zone', '*/api/v1/admin/users/:userId/challenges'],
  ])('offers a retry, not a missing activity, when a next page of %s fails', async (_, route) => {
    // An empty first page, then a next page failing once: the activity may be there.
    let failed = false;
    server.use(
      http.get(route, ({ request }) => {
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
