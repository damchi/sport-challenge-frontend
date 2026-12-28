import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18n from 'i18next';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { Activity, ActivityCreate } from '../../api/hooks/useActivities';
import type { components } from '../../api/generated/schema';
import { queryKeys } from '../../api/queryKeys';
import { mockChallenges } from '../../mocks/handlers';
import { server } from '../../mocks/server';
import { AppProviders } from '../../test/AppProviders';
import { createFakeAuth } from '../../test/fakeAuth';
import { failure, refreshAll } from '../../test/refresh';
import { createTestQueryClient } from '../../test/render';
import { ActivityEdit } from './ActivityEdit';

type ActivityPage = components['schemas']['ActivityPage'];
type WODResult = components['schemas']['WODResult'];

const RUN_ID = '00000000-0000-4000-8000-0000000001a1';

// Friday 20 November 2026, noon in Montréal, the time zone of the mock
// challenges.
const NOW = new Date('2026-11-20T17:00:00Z');

// A run this week: 7:30 in Montréal, 45 min 30 s, 8.2 km.
const run: Activity = {
  id: RUN_ID,
  sport_code: 'run',
  sport_label: null,
  started_at: '2026-11-19T12:30:00.000Z',
  duration_seconds: 2730,
  distance_meters: 8200,
  elevation_gain_meters: null,
  source: 'manual',
  speed_mps: 3,
  pace_seconds_per_km: 333,
  contributions: [],
  locked: false,
};

/** The user has these activities, read in one list page or one by one: the ids asked for. */
function listing(items: Activity[]) {
  const asked: string[] = [];
  server.use(
    http.get('*/api/v1/me/activities', () =>
      HttpResponse.json<ActivityPage>({ items, next_cursor: null }),
    ),
    http.get('*/api/v1/activities/:activityId', ({ params }) => {
      asked.push(String(params.activityId));
      const activity = items.find((item) => item.id === params.activityId);
      return activity ? HttpResponse.json<Activity>(activity) : refusal('activity_not_found', 404);
    }),
  );
  return asked;
}

/**
 * Answers the change with `respond`, keeping each request's id and body. The
 * API's answer does not show the results sent.
 */
function replaceWith(respond: (body: Omit<ActivityCreate, 'wod_results'>) => Response) {
  const sent: { id: string; body: ActivityCreate }[] = [];
  server.use(
    http.patch('*/api/v1/activities/:activityId', async ({ params, request }) => {
      const body = (await request.json()) as ActivityCreate;
      sent.push({ id: String(params.activityId), body });
      return respond(body);
    }),
  );
  return sent;
}

function refusal(code: string, status: number, params?: Record<string, string>) {
  return HttpResponse.json({ error: { code, message: 'Refused', params } }, { status });
}

function renderEdit(activityId: string = RUN_ID, queryClient = createTestQueryClient()) {
  const router = createMemoryRouter(
    [
      {
        path: '/activities/:activityId/edit',
        element: <ActivityEdit now={() => NOW} deviceTimeZone="Europe/Paris" />,
      },
      { path: '/activities', element: <p>Mes activités (page)</p> },
    ],
    { initialEntries: [`/activities/${activityId}/edit`] },
  );
  render(
    <AppProviders
      auth={createFakeAuth({ isAuthenticated: true, user: { id: 'auth0|1' } })}
      queryClient={queryClient}
    >
      <RouterProvider router={router} />
    </AppProviders>,
  );
}

const save = () => screen.getByRole('button', { name: 'Enregistrer les modifications' });

describe('ActivityEdit', () => {
  it("opens the activity in the form, its start in the device's time zone (Paris, not the challenges' Montréal)", async () => {
    listing([run]);
    renderEdit();

    expect(await screen.findByRole('radio', { name: 'Course' })).toBeChecked();
    expect(screen.getByLabelText('Date')).toHaveValue('2026-11-19');
    const hour = screen.getByRole('textbox', { name: 'Heure de début' });
    expect(hour).toHaveValue('13');
    expect(hour).toHaveAccessibleDescription(/jeudi 19 nov\., 7:30 \(heure de l’Est/);
    expect(screen.getByRole('textbox', { name: 'Minutes de début' })).toHaveValue('30');
    expect(screen.getByRole('textbox', { name: 'Heures' })).toHaveValue('');
    expect(screen.getByRole('textbox', { name: 'Minutes' })).toHaveValue('45');
    expect(screen.getByRole('textbox', { name: 'Secondes' })).toHaveValue('30');
    expect(screen.getByRole('textbox', { name: 'Distance en kilomètres' })).toHaveValue('8,2');
  });

  it.each([500, 429] as const)(
    'keeps the changes under way when the data fails to reload (%i)',
    async (status) => {
      listing([run]);
      const queryClient = createTestQueryClient();
      renderEdit(RUN_ID, queryClient);
      const minutes = await screen.findByRole('textbox', { name: 'Minutes' });
      fireEvent.change(minutes, { target: { value: '50' } });

      server.use(
        http.get('*/api/v1/activities/:activityId', () => failure(status)),
        http.get('*/api/v1/challenges', () => failure(status)),
        http.get('*/api/v1/sports', () => failure(status)),
      );
      await refreshAll(queryClient);

      expect(screen.getByRole('textbox', { name: 'Minutes' })).toHaveValue('50');
      expect(screen.getByRole('radio', { name: 'Course' })).toBeChecked();
      expect(screen.queryByRole('button', { name: 'Réessayer' })).not.toBeInTheDocument();
    },
  );

  it('offers a retry when the time zone cannot load at first', async () => {
    listing([run]);
    let calls = 0;
    server.use(
      // The first answer fails; the next ones are the mock challenges'.
      http.get('*/api/v1/challenges', () => {
        calls += 1;
        return calls === 1 ? failure(500) : undefined;
      }),
    );
    renderEdit();

    fireEvent.click(await screen.findByRole('button', { name: 'Réessayer' }));

    expect(await screen.findByRole('radio', { name: 'Course' })).toBeChecked();
  });

  it('reads that activity only, in one request', async () => {
    const paths: string[] = [];
    server.events.on('request:start', ({ request }) => {
      const { pathname } = new URL(request.url);
      if (pathname.includes('/activities')) paths.push(pathname);
    });
    listing([{ ...run, id: '00000000-0000-4000-8000-0000000001b2' }, run]);
    renderEdit();

    try {
      expect(await screen.findByRole('radio', { name: 'Course' })).toBeChecked();
      expect(paths).toEqual([`/api/v1/activities/${RUN_ID}`]);
    } finally {
      server.events.removeAllListeners();
    }
  });

  it('replaces the activity and shows where it now counts', async () => {
    listing([run]);
    const sent = replaceWith((body) =>
      HttpResponse.json<Activity>({
        ...run,
        ...body,
        contributions: [
          {
            challenge_id: '00000000-0000-4000-8000-000000000002',
            challenge_title: 'Défi 2',
            distance_meters: 10_000,
            duration_seconds: 2730,
          },
        ],
      }),
    );
    renderEdit();
    const distance = await screen.findByRole('textbox', { name: 'Distance en kilomètres' });

    fireEvent.change(distance, { target: { value: '10' } });
    fireEvent.click(save());

    expect(await screen.findByText('Activité modifiée.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Défi 2/ })).toBeInTheDocument();
    expect(sent).toEqual([
      {
        id: RUN_ID,
        body: {
          sport_code: 'run',
          started_at: '2026-11-19T12:30:00.000Z',
          duration_seconds: 2730,
          distance_meters: 10_000,
        },
      },
    ]);
  });

  it('asks before leaving a changed activity, not an untouched one', async () => {
    listing([run]);
    renderEdit();
    const distance = await screen.findByRole('textbox', { name: 'Distance en kilomètres' });
    fireEvent.change(distance, { target: { value: '10' } });
    fireEvent.click(screen.getByRole('link', { name: 'Annuler' }));

    const dialog = await screen.findByRole('dialog', { name: 'Quitter la saisie\u00a0?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Quitter' }));
    expect(await screen.findByText('Mes activités (page)')).toBeInTheDocument();
  });

  it('says why when the server finds the week ended', async () => {
    listing([run]);
    replaceWith(() => refusal('week_locked', 422));
    renderEdit();
    await screen.findByRole('group', { name: 'Sport' });

    fireEvent.click(save());

    // The old week or the new one: the server does not say which.
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Une semaine terminée dans un de tes défis bloque ce changement : la nouvelle date est dans une semaine terminée, ou la semaine de cette activité vient de se terminer. Vérifie la date de début.',
    );
  });

  it('shows it locked once the server says so after a refusal', async () => {
    let refused = false;
    server.use(
      http.get('*/api/v1/activities/:activityId', () =>
        HttpResponse.json<Activity>({ ...run, locked: refused }),
      ),
    );
    replaceWith(() => {
      refused = true;
      return refusal('week_locked', 422);
    });
    renderEdit();
    await screen.findByRole('group', { name: 'Sport' });

    fireEvent.click(save());

    expect(
      await screen.findByText(
        'La semaine de cette activité est terminée dans un de tes défis : elle ne peut plus être modifiée ni supprimée.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Sport' })).not.toBeInTheDocument();
  });

  it('changes a CrossFit session without repetitions, and sends none', async () => {
    // An old activity may still carry some: they are neither shown nor sent.
    const crossfit = {
      ...run,
      sport_code: 'crossfit',
      distance_meters: null,
      repetitions: [{ exercise: 'burpee', repetitions: 120 }],
    };
    listing([crossfit]);
    const sent = replaceWith((body) => HttpResponse.json<Activity>({ ...crossfit, ...body }));
    renderEdit();
    await screen.findByRole('radio', { name: 'CrossFit', checked: true });

    expect(screen.queryByText(/répétitions/i)).not.toBeInTheDocument();
    fireEvent.click(save());
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.body).not.toHaveProperty('repetitions');
  });

  describe('with the result of a WOD', () => {
    const graceResult: WODResult = {
      ...{ challenge_id: '00000000-0000-4000-8000-000000000002', wod_id: 'grace' },
      ...{ wod_title: 'Grace', day: '2026-11-18', format: 'amrap', variant: null },
      ...{ duration_seconds: null, max_value: null, max_unit: null, set_times: null },
      ...{ scoring: 'rounds_reps', rx: true, time_seconds: null, rounds: 5, reps: 25 },
    };
    const crossfit: Activity = {
      ...run,
      sport_code: 'crossfit',
      distance_meters: null,
      wod_results: [graceResult],
    };

    describe('in a CrossFit challenge it counts in', () => {
      const box = { ...mockChallenges[1], reference_sport: 'crossfit', my_status: 'active' };
      const CHALLENGE_ID = '00000000-0000-4000-8000-000000000002';
      // Wednesday's WOD and Thursday's, Tabatas: a total of reps.
      const tabata = { format: 'tabata', variant: 'total', scoring: 'reps' } as const;
      const typed = { ...tabata, duration_seconds: null, time_cap_seconds: null, parts: [] };
      const wods = [
        { id: 'fran', day: '2026-11-18', title: 'Fran', ...typed },
        { id: 'murph', day: '2026-11-19', title: 'Murph', ...typed },
      ];
      const result: WODResult = {
        ...{ challenge_id: CHALLENGE_ID, wod_id: 'fran', wod_title: 'Fran', day: '2026-11-18' },
        ...{ ...tabata, rx: true, time_seconds: null, rounds: null, reps: 86 },
        ...{ duration_seconds: null, max_value: null, max_unit: null, set_times: null },
      };

      /**
       * The session carrying `results` (Fran's) opened among `others`, the
       * program `program`: its week holds it, Fran not closed.
       */
      async function openWithResult(
        others: Activity[] = [],
        results = [result],
        program: object[] = wods,
      ) {
        listing([{ ...crossfit, wod_results: results }, ...others]);
        const sent = replaceWith((body) => HttpResponse.json<Activity>({ ...crossfit, ...body }));
        server.use(
          http.get('*/api/v1/challenges', () =>
            HttpResponse.json({ items: [box], next_cursor: null, counts: {} }),
          ),
          http.get('*/api/v1/challenges/:challengeId/wods', () =>
            HttpResponse.json({ wods: program }),
          ),
        );
        renderEdit();
        expect(await screen.findByRole('checkbox', { name: /Fran/ })).toBeChecked();
        return sent;
      }
      /** The result field of the WOD named `label`, under its box. */
      const totalOf = (label: RegExp) => {
        const frame = screen.getByRole('checkbox', { name: label }).closest('label')?.parentElement;
        if (!frame) throw new Error(`No WOD ${String(label)}`);
        return within(frame).getByRole('textbox', { name: 'Total des 8 intervalles' });
      };

      it('reopens the level recorded, its exercises with it (SC-WEB-470)', async () => {
        const boxJumps = {
          name: 'Box jumps',
          unit: 'reps' as const,
          quantity: { men: 10 },
          height: { men: 24, women: 20, unit: 'in' as const },
          scaled: { height: { men: 20, women: 16, unit: 'in' as const } },
        };
        const program = wods.map((wod) => ({ ...wod, parts: [{ exercises: [boxJumps] }] }));
        await openWithResult([], [result], program);
        const level = within(screen.getByRole('group', { name: 'Rx ou Scaled' }));
        expect(level.getByRole('radio', { name: 'Rx' })).toBeChecked();
        // mockMe is a woman: her Rx height.
        expect(screen.getByText(/· 20.in$/)).toBeVisible();
      });

      it('keeps it when moved to a day whose WOD another session carries', async () => {
        // Wednesday 9:00 in Montréal, Murph's day.
        const other = { ...crossfit, id: 'other', started_at: '2026-11-18T14:00:00Z' };
        const sent = await openWithResult([
          { ...other, wod_results: [{ ...result, wod_id: 'murph' }] },
        ]);
        // Wednesday 13:30 in Paris, 7:30 in Montréal: another session that
        // day blocks nothing, Murph alone closed.
        fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-11-18' } });
        expect(await screen.findByText(/déjà saisi dans ta séance du/)).toBeInTheDocument();
        expect(screen.queryByRole('checkbox', { name: /Murph/ })).not.toBeInTheDocument();
        expect(screen.getByRole('checkbox', { name: /Fran/ })).toBeChecked();
        fireEvent.click(save());

        await waitFor(() => expect(sent).toHaveLength(1));
        expect(sent[0]?.body.wod_results).toEqual([{ wod_id: 'fran', rx: true, reps: 86 }]);
      });

      it('sends the result of another WOD checked instead', async () => {
        const sent = await openWithResult();
        fireEvent.click(screen.getByRole('checkbox', { name: /Fran/ }));
        fireEvent.click(screen.getByRole('checkbox', { name: /Murph/ }));
        const total = screen.getByRole('textbox', { name: 'Total des 8 intervalles' });
        fireEvent.change(total, { target: { value: '50' } });
        fireEvent.click(save());

        await waitFor(() => expect(sent).toHaveLength(1));
        expect(sent[0]?.body.wod_results).toEqual([{ wod_id: 'murph', rx: false, reps: 50 }]);
      });

      it('keeps, adds and removes WODs of the session', async () => {
        const murph: WODResult = { ...result, wod_id: 'murph', wod_title: 'Murph', reps: 60 };
        // Thursday's other WOD.
        const cindy = { id: 'cindy', day: '2026-11-19', title: 'Cindy' };
        const sent = await openWithResult([], [result, murph], [...wods, { ...cindy, ...typed }]);
        // Both WODs it carries checked, with their results.
        expect(screen.getByRole('checkbox', { name: /Murph/ })).toBeChecked();
        expect(screen.getByRole('checkbox', { name: /Cindy/ })).not.toBeChecked();
        expect(totalOf(/Fran/)).toHaveValue('86');
        expect(totalOf(/Murph/)).toHaveValue('60');
        // Fran kept, Murph removed, Cindy added.
        fireEvent.click(screen.getByRole('checkbox', { name: /Murph/ }));
        fireEvent.click(screen.getByRole('checkbox', { name: /Cindy/ }));
        fireEvent.change(totalOf(/Cindy/), { target: { value: '40' } });
        fireEvent.click(save());

        await waitFor(() => expect(sent).toHaveLength(1));
        expect(sent[0]?.body.wod_results).toEqual([
          { wod_id: 'fran', rx: true, reps: 86 },
          { wod_id: 'cindy', rx: false, reps: 40 },
        ]);
      });
    });

    describe('with the result of a typed WOD', () => {
      const box = { ...mockChallenges[1], reference_sport: 'crossfit', my_status: 'active' };
      const CHALLENGE_ID = '00000000-0000-4000-8000-000000000002';
      const typed = { duration_seconds: null, time_cap_seconds: null, variant: null, parts: [] };
      const forTime = { ...typed, format: 'for_time', scoring: 'time', time_cap_seconds: 600 };
      const amrap = { ...typed, format: 'amrap', scoring: 'rounds_reps', duration_seconds: 1200 };
      const tabata = { ...typed, format: 'tabata', variant: 'total', scoring: 'reps' };
      const field = (name: string) => screen.getByRole('textbox', { name });
      const noValue = { time_seconds: null, rounds: null, reps: null };

      /**
       * The session carrying `values` for Grace, of `format`, in the challenge
       * shown, and the results `others` of challenges not shown.
       */
      async function openWithResult(
        format: typeof forTime | typeof amrap | typeof tabata,
        values: object,
        others: WODResult[] = [],
      ) {
        const grace = { id: 'grace', day: '2026-11-18', title: 'Grace' };
        const result = {
          ...{ challenge_id: CHALLENGE_ID, wod_id: 'grace', wod_title: 'Grace', day: grace.day },
          ...{ format: format.format, variant: format.variant, scoring: format.scoring },
          ...{ rx: true, ...noValue, ...values },
        } as components['schemas']['WODResult'];
        listing([{ ...crossfit, wod_results: [result, ...others] }]);
        const sent = replaceWith((body) => HttpResponse.json<Activity>({ ...crossfit, ...body }));
        server.use(
          http.get('*/api/v1/challenges', () =>
            HttpResponse.json({ items: [box], next_cursor: null, counts: {} }),
          ),
          http.get('*/api/v1/challenges/:challengeId/wods', () =>
            HttpResponse.json({ wods: [{ ...grace, ...format }] }),
          ),
        );
        renderEdit();
        expect(await screen.findByRole('checkbox', { name: /Grace/ })).toBeChecked();
        return sent;
      }

      it.each([
        [
          forTime,
          { time_seconds: 425 },
          { 'Temps\u00a0: minutes': '7', 'Temps\u00a0: secondes': '5' },
        ],
        [forTime, { reps: 92 }, { 'Reps faites au cap': '92' }],
        [amrap, { rounds: 5, reps: 25 }, { Tours: '5', 'Reps du tour entamé': '25' }],
        [tabata, { reps: 0 }, { 'Total des 8 intervalles': '0' }],
      ])('opens with its result, sent back unchanged (%#)', async (format, values, fields) => {
        const sent = await openWithResult(format, values);
        Object.entries(fields).forEach(([name, value]) => expect(field(name)).toHaveValue(value));
        // Checked for a For Time with reps in place of its time only.
        const notFinished = { name: 'Pas fini avant le cap', checked: true };
        expect(screen.queryAllByRole('checkbox', notFinished)).toHaveLength(
          format === forTime && 'reps' in values ? 1 : 0,
        );
        expect(screen.getByRole('radio', { name: 'Rx' })).toBeChecked();

        fireEvent.click(save());

        await waitFor(() => expect(sent).toHaveLength(1));
        expect(sent[0]?.body.wod_results).toEqual([{ wod_id: 'grace', rx: true, ...values }]);
      });

      it('opens no removal when the refusal names the WOD chosen only', async () => {
        // Murph, of a challenge not shown, goes back as recorded beside Grace.
        const murph: WODResult = {
          ...{ challenge_id: '00000000-0000-4000-8000-000000000009', wod_id: 'murph' },
          ...{ wod_title: 'Murph', day: '2026-11-18', format: 'amrap', variant: null },
          ...{ duration_seconds: null, max_value: null, max_unit: null, set_times: null },
          ...{ scoring: 'rounds_reps', rx: false, time_seconds: null, rounds: 3, reps: 0 },
        };
        await openWithResult(amrap, { rounds: 5, reps: 25 }, [murph]);
        const sent = replaceWith(() => refusal('wod_part_unavailable', 422, { wods: 'grace' }));
        fireEvent.click(save());

        expect(await screen.findByRole('alert')).toHaveTextContent(/n'est plus disponible/);
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(sent).toHaveLength(1);
        expect(sent[0]?.body.wod_results?.map(({ wod_id }) => wod_id)).toEqual(['grace', 'murph']);
      });

      it('sends it back as recorded once its challenge is no longer shown', async () => {
        const sent = await openWithResult(amrap, { rounds: 5, reps: 25 });
        fireEvent.click(screen.getByRole('radio', { name: 'Yoga' }));
        fireEvent.click(save());

        await waitFor(() => expect(sent).toHaveLength(1));
        expect(sent[0]?.body.sport_code).toBe('yoga');
        expect(sent[0]?.body.wod_results).toEqual([
          { wod_id: 'grace', rx: true, rounds: 5, reps: 25 },
        ]);
      });
    });

    it('says why the change is refused with them (wod_already_entered)', async () => {
      listing([crossfit]);
      replaceWith(() => refusal('wod_already_entered', 422));
      renderEdit();
      await screen.findByRole('radio', { name: 'CrossFit', checked: true });

      fireEvent.click(save());

      expect(await screen.findByRole('alert')).toHaveTextContent(/déjà saisi ce WOD/);
    });

    describe('no longer allowed by the change', () => {
      const removal = (name = 'Retirer le WOD\u00a0?') => screen.findByRole('dialog', { name });

      /**
       * The first change of `activity`, to yoga, refused with `code` naming
       * the WODs `wods` (Grace by default) for `reasons`, the next one saved.
       */
      async function refusedOnce(
        code: string,
        submit = 'Enregistrer les modifications',
        next = (body: Omit<ActivityCreate, 'wod_results'>): Response =>
          HttpResponse.json<Activity>({ ...run, ...body }),
        {
          activity = crossfit,
          wods = 'grace',
          ...reasons
        }: { activity?: Activity; wods?: string; reasons?: string } = {},
      ) {
        listing([activity]);
        const sent = replaceWith((body) =>
          sent.length === 1 ? refusal(code, 422, { wods, ...reasons }) : next(body),
        );
        renderEdit();
        fireEvent.click(await screen.findByRole('radio', { name: 'Yoga' }));
        fireEvent.click(screen.getByRole('button', { name: submit }));
        return sent;
      }

      it.each([
        ['scores_not_allowed', /n'est plus du CrossFit/],
        ['wod_other_week', /plus dans la semaine de ce WOD/],
        ['wod_part_unavailable', /tu ne fais plus partie de son défi/],
      ])('explains and removes the WOD once agreed (%s)', async (code, reason) => {
        const sent = await refusedOnce(code);

        const dialog = await removal();
        expect(dialog).toHaveAccessibleDescription(reason);
        expect(sent).toHaveLength(1);
        fireEvent.click(
          within(dialog).getByRole('button', { name: 'Retirer le WOD et enregistrer' }),
        );

        expect(await screen.findByText('Activité modifiée.')).toBeInTheDocument();
        expect(sent).toHaveLength(2);
        expect(sent[0]?.body.wod_results).toEqual([
          { wod_id: 'grace', rx: true, rounds: 5, reps: 25 },
        ]);
        expect(sent[1]?.body).not.toHaveProperty('wod_results');
        expect(sent[1]?.body.sport_code).toBe('yoga');
      });

      describe('carrying the results of two challenges', () => {
        // Grace in one challenge, Murph in another: both sent back as recorded.
        const murphResult: WODResult = {
          ...graceResult,
          challenge_id: '00000000-0000-4000-8000-000000000003',
          wod_id: 'murph',
          wod_title: 'Murph',
        };
        // Grace's challenge is known; Murph's was left, absent from them.
        const both: Activity = {
          ...crossfit,
          contributions: [
            {
              ...{ challenge_id: graceResult.challenge_id, challenge_title: 'Défi de décembre' },
              ...{ distance_meters: null, duration_seconds: 0 },
            },
          ],
          wod_results: [graceResult, murphResult],
        };
        const saved = (body: Omit<ActivityCreate, 'wod_results'>) =>
          HttpResponse.json<Activity>({ ...run, ...body });

        it('removes only the WOD the refusal names, the other sent again', async () => {
          const sent = await refusedOnce('wod_part_unavailable', undefined, saved, {
            activity: both,
            wods: 'grace',
          });
          const dialog = await removal();
          expect(dialog).toHaveAccessibleDescription(
            /son défi\.\s*Grace, Défi de décembre\.\s*Pour/,
          );
          expect(within(dialog).getAllByRole('listitem')).toHaveLength(1);
          const remove = { name: 'Retirer le WOD et enregistrer' };
          fireEvent.click(within(dialog).getByRole('button', remove));

          expect(await screen.findByText('Activité modifiée.')).toBeInTheDocument();
          expect(sent.map(({ body }) => body.wod_results?.map(({ wod_id }) => wod_id))).toEqual([
            ['grace', 'murph'],
            ['murph'],
          ]);
        });

        it.each([
          ['grace,murph', 'wod_part_unavailable,wod_other_week'],
          // The first refused is a WOD chosen, not one to remove.
          ['fran,grace,murph', 'wod_other_week,wod_part_unavailable,wod_other_week'],
        ])('gives each WOD its own reason (%s)', async (wods, reasons) => {
          const code = reasons.split(',')[0] ?? '';
          const sent = await refusedOnce(code, undefined, saved, { activity: both, wods, reasons });

          const dialog = await removal('Retirer les WOD\u00a0?');
          expect(dialog).toHaveAccessibleDescription(
            /^Ce WOD ne compte plus.*son défi\.\s*Grace, Défi de décembre\.\s*La nouvelle date.*semaine de ce WOD\.\s*Murph\.\s*Pour/,
          );
          fireEvent.click(
            within(dialog).getByRole('button', { name: 'Retirer les WOD et enregistrer' }),
          );

          expect(await screen.findByText('Activité modifiée.')).toBeInTheDocument();
          expect(sent[1]?.body).not.toHaveProperty('wod_results');
        });

        it('groups the WODs refused for the same reason, or for none given', async () => {
          await refusedOnce('wod_other_week', undefined, saved, {
            activity: both,
            wods: 'grace,murph',
            reasons: 'wod_other_week',
          });

          expect(await removal('Retirer les WOD\u00a0?')).toHaveAccessibleDescription(
            /^La nouvelle date.*semaine de ces WOD\.\s*Grace, Défi de décembre\.\s*Murph\.\s*Pour/,
          );
        });

        it('removes them all for another sport', async () => {
          const sent = await refusedOnce('scores_not_allowed', undefined, saved, {
            activity: both,
            wods: '',
          });
          const dialog = await removal('Retirer les WOD\u00a0?');
          expect(dialog).toHaveAccessibleDescription(
            /de ses WOD\.\s*Grace, Défi de décembre\.\s*Murph\.\s*.*scores de ces WOD/,
          );
          expect(within(dialog).getAllByRole('listitem')).toHaveLength(2);
          within(dialog).getByRole('button', { name: 'Garder les WOD' });
          const remove = { name: 'Retirer les WOD et enregistrer' };
          fireEvent.click(within(dialog).getByRole('button', remove));

          expect(await screen.findByText('Activité modifiée.')).toBeInTheDocument();
          expect(sent[1]?.body).not.toHaveProperty('wod_results');
        });

        it('names a WOD without a title by its type, duration and day', async () => {
          const untitled = { ...graceResult, wod_title: null, duration_seconds: 900 };
          await refusedOnce('wod_other_week', undefined, saved, {
            activity: { ...both, wod_results: [untitled] },
          });

          const dialog = await removal();
          expect(dialog).toHaveAccessibleDescription(
            /AMRAP 15\smin du mercredi 18 nov\., Défi de décembre\./,
          );
        });

        it('offers no removal when the refusal names none of them, and says why', async () => {
          const sent = await refusedOnce('wod_other_week', undefined, saved, {
            activity: both,
            wods: 'fran',
          });

          expect(await screen.findByRole('alert')).toHaveTextContent(/autre semaine/);
          expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
          expect(sent).toHaveLength(1);
        });
      });

      it('removes nothing when refused: the form keeps the entry and says why', async () => {
        const sent = await refusedOnce('scores_not_allowed');

        fireEvent.click(within(await removal()).getByRole('button', { name: 'Garder le WOD' }));

        expect(await screen.findByRole('alert')).toHaveTextContent(
          /son sport doit rester CrossFit/,
        );
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(screen.getByRole('radio', { name: 'Yoga' })).toBeChecked();
        expect(sent).toHaveLength(1);
      });

      it('says why when the change without the WOD is refused too', async () => {
        const sent = await refusedOnce('scores_not_allowed', undefined, () =>
          refusal('week_locked', 422),
        );
        const remove = { name: 'Retirer le WOD et enregistrer' };
        fireEvent.click(within(await removal()).getByRole('button', remove));

        expect(await screen.findByRole('alert')).toHaveTextContent(/Une semaine terminée/);
        expect(sent).toHaveLength(2);
      });

      it('asks in English', async () => {
        await i18n.changeLanguage('en');
        try {
          await refusedOnce('wod_part_unavailable', 'Save changes');
          const dialog = await removal('Remove the WOD?');
          expect(dialog).toHaveAccessibleDescription(/you are no longer in its challenge/);
          expect(dialog).toHaveAccessibleDescription(/challenge\.\s*Grace\.\s*To save/);
          within(dialog).getByRole('button', { name: 'Remove the WOD and save' });
          within(dialog).getByRole('button', { name: 'Keep the WOD' });
        } finally {
          await i18n.changeLanguage('fr');
        }
      });
    });
  });

  describe('elevation gain', () => {
    const elevation = () => screen.findByRole('textbox', { name: 'Dénivelé positif en mètres' });

    it('opens with the one recorded and sends it changed', async () => {
      listing([{ ...run, elevation_gain_meters: 85 }]);
      const sent = replaceWith((body) => HttpResponse.json<Activity>({ ...run, ...body }));
      renderEdit();
      const field = await elevation();
      expect(field).toHaveValue('85');

      fireEvent.change(field, { target: { value: '120' } });
      fireEvent.click(save());

      await waitFor(() => expect(sent).toHaveLength(1));
      expect(sent[0]?.body.elevation_gain_meters).toBe(120);
    });

    it('keeps an untouched activity untouched: leaving asks nothing', async () => {
      listing([{ ...run, elevation_gain_meters: 85 }]);
      renderEdit();
      expect(await elevation()).toHaveValue('85');

      fireEvent.click(screen.getByRole('link', { name: 'Annuler' }));

      expect(await screen.findByText('Mes activités (page)')).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('is removed once emptied: the change leaves it out', async () => {
      listing([{ ...run, elevation_gain_meters: 85 }]);
      const sent = replaceWith((body) => HttpResponse.json<Activity>({ ...run, ...body }));
      renderEdit();

      fireEvent.change(await elevation(), { target: { value: '' } });
      fireEvent.click(save());

      await waitFor(() => expect(sent).toHaveLength(1));
      expect(sent[0]?.body).toEqual({
        sport_code: 'run',
        started_at: '2026-11-19T12:30:00.000Z',
        duration_seconds: 2730,
        distance_meters: 8200,
      });
    });
  });

  it('offers no distance for a sport without one', async () => {
    listing([{ ...run, sport_code: 'yoga', distance_meters: null, speed_mps: null }]);
    const sent = replaceWith((body) => HttpResponse.json<Activity>({ ...run, ...body }));
    renderEdit();

    expect(await screen.findByRole('radio', { name: 'Yoga' })).toBeChecked();
    expect(
      screen.queryByRole('textbox', { name: 'Distance en kilomètres' }),
    ).not.toBeInTheDocument();
    fireEvent.click(save());

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.body).toEqual({
      sport_code: 'yoga',
      started_at: '2026-11-19T12:30:00.000Z',
      duration_seconds: 2730,
    });
  });

  it('says when the activity is gone meanwhile', async () => {
    listing([run]);
    replaceWith(() => refusal('activity_not_found', 404));
    renderEdit();
    await screen.findByRole('group', { name: 'Sport' });

    fireEvent.click(save());

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Cette activité n'existe pas ou plus.",
    );
  });

  it('shows a locked activity read only, without the form', async () => {
    listing([{ ...run, locked: true }]);
    renderEdit();

    expect(
      await screen.findByText(
        'La semaine de cette activité est terminée dans un de tes défis : elle ne peut plus être modifiée ni supprimée.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Sport' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('opens with its values of now, not those read before', async () => {
    const queryClient = createTestQueryClient();
    queryClient.setDefaultOptions({ queries: { retry: false, gcTime: 60_000, staleTime: 60_000 } });
    listing([run]);
    renderEdit(RUN_ID, queryClient);
    expect(await screen.findByRole('textbox', { name: 'Minutes' })).toHaveValue('45');
    cleanup();
    // Left: nothing of it is kept, whatever the other queries keep.
    const kept = () =>
      queryClient.getQueryCache().findAll({ queryKey: queryKeys.activities.one(RUN_ID) });
    await waitFor(() => expect(kept()).toEqual([]));

    listing([{ ...run, duration_seconds: 3000 }]);
    renderEdit(RUN_ID, queryClient);

    expect(await screen.findByRole('textbox', { name: 'Minutes' })).toHaveValue('50');
  });

  it('says it is gone once reading it again answers so', async () => {
    listing([run]);
    const queryClient = createTestQueryClient();
    renderEdit(RUN_ID, queryClient);
    await screen.findByRole('radio', { name: 'Course' });

    listing([]);
    await refreshAll(queryClient);

    expect(screen.getByText("Cette activité n'existe pas ou plus.")).toBeInTheDocument();
  });

  it('says so when the user has no such activity', async () => {
    listing([run]);
    renderEdit('00000000-0000-4000-8000-0000000009a1');

    expect(await screen.findByText("Cette activité n'existe pas ou plus.")).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Sport' })).not.toBeInTheDocument();
  });

  it('asks nothing of the API for an id that cannot be one', async () => {
    const asked = listing([run]);
    renderEdit('not-an-id');

    expect(await screen.findByText("Cette activité n'existe pas ou plus.")).toBeInTheDocument();
    await waitFor(() => expect(asked).toEqual([]));
  });
});
