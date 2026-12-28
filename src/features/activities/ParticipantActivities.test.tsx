import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { ChallengeDetail } from '../../api/hooks/useChallenges';
import type { components } from '../../api/generated/schema';
import { mockChallengeDetail, mockChallenges, mockMe } from '../../mocks/handlers';
import { server } from '../../mocks/server';
import { routes } from '../../routes/routes';
import { AppProviders } from '../../test/AppProviders';
import { createFakeAuth } from '../../test/fakeAuth';

type ParticipantActivity = components['schemas']['ParticipantActivity'];
type ParticipantActivityPage = components['schemas']['ParticipantActivityPage'];

const found = mockChallenges[1];
if (!found) throw new Error('No mock challenge');
const summary = found;
const id = summary.id;
const USER_ID = '10000000-0000-4000-8000-000000000001';
const path = `/challenges/${id}/participants/${USER_ID}`;

// A run at 7:30 in Montréal, the time zone of the mock challenges, in week 3.
const run: ParticipantActivity = {
  id: '00000000-0000-4000-8000-0000000001a1',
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
  wod_results: [],
  week: 3,
};

// Padel ("other", no distance), of week 1, which has ended.
const padel: ParticipantActivity = {
  ...run,
  id: '00000000-0000-4000-8000-0000000002a1',
  sport_code: 'other',
  sport_label: 'Padel',
  started_at: '2026-11-08T23:00:00.000Z',
  distance_meters: null,
  speed_mps: null,
  pace_seconds_per_km: null,
  locked: true,
  week: 1,
};

// A challenge of Montréal joined by the user.
function answer(detail: Partial<ChallengeDetail> = {}) {
  server.use(
    http.get('*/api/v1/challenges/:challengeId', () =>
      HttpResponse.json<ChallengeDetail>({
        ...mockChallengeDetail(summary),
        my_role: 'participant',
        my_status: 'active',
        ...detail,
      }),
    ),
  );
}

/** The list answers these pages, one per cursor (none, then "2"...). */
function listing(...pages: ParticipantActivity[][]) {
  const requests: URL[] = [];
  server.use(
    http.get('*/api/v1/challenges/:challengeId/participants/:userId/activities', ({ request }) => {
      const url = new URL(request.url);
      requests.push(url);
      const cursor = url.searchParams.get('cursor');
      const index = cursor === null ? 0 : Number(cursor) - 1;
      return HttpResponse.json<ParticipantActivityPage>({
        items: pages[index] ?? [],
        next_cursor: index + 1 < pages.length ? String(index + 2) : null,
      });
    }),
  );
  return requests;
}

function refuse(status: number, code: string) {
  server.use(
    http.get('*/api/v1/challenges/:challengeId/participants/:userId/activities', () =>
      HttpResponse.json({ error: { code, message: 'Server text' } }, { status }),
    ),
  );
}

function deviceIn(timeZone: string) {
  const resolved = Intl.DateTimeFormat.prototype.resolvedOptions;
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(function (
    this: Intl.DateTimeFormat,
  ) {
    return { ...resolved.call(this), timeZone };
  });
}

function renderAt(initialPath: string) {
  const router = createMemoryRouter(routes, { initialEntries: [initialPath] });
  render(
    <AppProviders auth={createFakeAuth({ isAuthenticated: true, user: { id: 'auth0|1' } })}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return router;
}

// The region, once its list is loaded (the size choice shows before it).
const list = async (name = 'Activités du participant') => {
  const region = await screen.findByRole('region', { name });
  await within(region).findAllByRole('list');
  return region;
};

describe('ParticipantActivities', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('is titled with the name of the participant, with a way back to the participants', async () => {
    answer();
    listing([run]);
    const router = renderAt(path);

    // The name comes from the leaderboard: the activities route gives none.
    // The title is drawn again once the list is there: read it then.
    await screen.findByRole('article');
    expect(
      screen.getByRole('heading', { level: 2, name: 'Activités de jean.luc1' }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Voir les participants' }));
    await vi.waitFor(() =>
      expect(router.state.location.pathname).toBe(`/challenges/${id}/participants`),
    );
  });

  it("finds the name of a woman of a CrossFit challenge, not in the first ranking (men's)", async () => {
    answer();
    listing([run]);
    const wod = (division: 'men' | 'women', userId: string, pseudo: string) => ({
      type: 'wod',
      division,
      entries: [{ rank: 1, user: { id: userId, pseudo, first_name: null, last_name: null } }],
    });
    server.use(
      http.get('*/api/v1/challenges/:challengeId/leaderboard', () =>
        HttpResponse.json({
          computed_at: '2026-11-18T15:00:00Z',
          categories: [wod('men', mockMe.id, 'paul'), wod('women', USER_ID, 'marie_92')],
        }),
      ),
    );
    renderAt(path);

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Activités de marie_92' }),
    ).toBeInTheDocument();
  });

  it('says "Tes activités" for the user', async () => {
    answer();
    listing([run]);
    renderAt(`/challenges/${id}/participants/${mockMe.id}`);

    // The title is drawn again once the list is there: read it then.
    await screen.findByRole('article');
    expect(screen.getByRole('heading', { level: 2, name: 'Tes activités' })).toBeInTheDocument();
  });

  it('keeps a neutral title while the name is not known', async () => {
    answer();
    listing([run]);
    server.use(
      http.get('*/api/v1/challenges/:challengeId/leaderboard', () =>
        HttpResponse.json({ computed_at: '2026-11-18T15:00:00Z', categories: [] }),
      ),
    );
    renderAt(path);

    await list();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Activités du participant' }),
    ).toBeInTheDocument();
  });

  it('does not name the time zone when the device shares it', async () => {
    deviceIn(summary.timezone);
    answer();
    listing([run]);
    renderAt(path);

    await list();
    expect(screen.queryByText(/Heures affichées/)).not.toBeInTheDocument();
  });

  it('names the challenge time zone when the device is in another one', async () => {
    deviceIn('Europe/Paris');
    answer();
    listing([run]);
    renderAt(path);

    expect(within(await list()).getByText(/^Heures affichées : /)).toBeInTheDocument();
    expect(screen.getByText('19 nov. 2026, 7:30')).toBeInTheDocument();
  });

  it('lists the activities of the participant, read only, marked "manual"', async () => {
    answer();
    const requests = listing([run, padel]);
    renderAt(path);

    const activities = within(await list()).getAllByRole('article');
    expect(activities).toHaveLength(2);
    const first = within(activities[0] as HTMLElement);
    expect(first.getByRole('heading', { name: 'Course' })).toBeInTheDocument();
    expect(first.getByText('Manuelle')).toBeInTheDocument();
    expect(first.getByText('0:45:30')).toBeInTheDocument();
    expect(first.getByText('8,2 km')).toBeInTheDocument();
    expect(first.getByText('19 nov. 2026, 7:30')).toBeInTheDocument();
    expect(within(activities[1] as HTMLElement).getByText('Padel')).toBeInTheDocument();
    // Nothing to change, even an activity of a week still open.
    expect(screen.queryByRole('link', { name: 'Modifier' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Supprimer' })).not.toBeInTheDocument();
    expect(requests[0]?.pathname).toBe(
      `/api/v1/challenges/${id}/participants/${USER_ID}/activities`,
    );
    // Under the title on a phone and in « Détails » from md.
    expect(
      screen.getAllByRole('link', { name: /^Participants \d+$/, current: 'page' }),
    ).toHaveLength(2);
  });

  it('shows the result of the WOD of an activity, as in « Mes activités »', async () => {
    answer();
    listing([
      {
        ...run,
        sport_code: 'crossfit',
        wod_results: [
          {
            challenge_id: id,
            wod_id: '00000000-0000-4000-8000-0000000006a3',
            wod_title: 'Fran',
            day: '2026-12-01',
            format: 'for_time',
            variant: null,
            scoring: 'time',
            duration_seconds: null,
            rx: true,
            time_seconds: 342,
            rounds: null,
            reps: null,
            max_value: null,
            set_times: null,
            max_unit: null,
          },
          {
            ...{ challenge_id: id, wod_id: '00000000-0000-4000-8000-0000000006a4' },
            ...{ wod_title: 'Intervalles', day: '2026-12-02', format: 'for_time', variant: null },
            ...{ scoring: 'set_times', duration_seconds: null, rx: true, time_seconds: null },
            ...{ rounds: null, reps: null, max_value: null, max_unit: null },
            set_times: [122, 146, 165, null, null],
          },
        ],
      },
    ]);
    renderAt(path);

    const activity = within(await list()).getByRole('article');
    expect(within(activity).getByRole('heading', { level: 3, name: 'Fran' })).toBeInTheDocument();
    expect(within(activity).getByText('mardi 1 déc.')).toBeInTheDocument();
    expect(within(activity).getAllByText('For Time')).toHaveLength(2);
    expect(within(activity).getByText('5:42')).toBeInTheDocument();
    expect(within(activity).getAllByText('Rx')).toHaveLength(2);
    expect(within(activity).getByText('3 séries sur 5 · 7:13')).toBeInTheDocument();
    expect(within(activity).getByText('2:02 · 2:26 · 2:45 · – · –')).toBeInTheDocument();
    expect(within(activity).getByText('Série 4 pas finie')).toBeInTheDocument();
  });

  it('opens for a creator too', async () => {
    answer({ my_role: 'creator' });
    listing([run]);
    renderAt(path);

    expect(within(await list()).getAllByRole('article')).toHaveLength(1);
  });

  it('asks for 10 by default, then 50 once chosen, and keeps it', async () => {
    answer();
    const requests = listing([run]);
    renderAt(path);

    const region = await list();
    expect(requests.at(-1)?.searchParams.get('limit')).toBe('10');
    fireEvent.click(within(region).getByRole('radio', { name: '50' }));

    await waitFor(() => expect(requests.at(-1)?.searchParams.get('limit')).toBe('50'));
    expect(requests.at(-1)?.searchParams.has('cursor')).toBe(false);
    expect(await within(region).findByRole('article')).toBeInTheDocument();
    expect(localStorage.getItem('sport-challenge:page-size:participantActivities')).toBe('50');
  });

  it('reads every page in turn, by 100, when « Tout » is chosen', async () => {
    answer();
    const requests = listing([run], [padel]);
    renderAt(path);

    fireEvent.click(within(await list()).getByRole('radio', { name: 'Tout' }));

    expect(await screen.findByRole('heading', { name: 'Padel' })).toBeInTheDocument();
    expect(requests.at(-1)?.searchParams.get('limit')).toBe('100');
    expect(requests.at(-1)?.searchParams.get('cursor')).toBe('2');
    expect(screen.queryByRole('button', { name: 'Charger plus' })).not.toBeInTheDocument();
  });

  it('loads the next page of activities', async () => {
    answer();
    const requests = listing([run], [padel]);
    renderAt(path);

    await list();
    fireEvent.click(screen.getByRole('button', { name: 'Charger plus' }));

    expect(await screen.findByRole('heading', { name: 'Padel' })).toBeInTheDocument();
    expect(within(await list()).getAllByRole('article')).toHaveLength(2);
    expect(requests[1]?.searchParams.get('cursor')).toBe('2');
    expect(screen.queryByRole('button', { name: 'Charger plus' })).not.toBeInTheDocument();
  });

  it.each([
    ['a participant the user never saw join', 'not_found', {}],
    ['a challenge the user may not see', 'challenge_not_found', {}],
  ])('says the same, never the server text, for %s', async (_case, code, detail) => {
    answer(detail);
    refuse(404, code);
    renderAt(path);

    expect(await screen.findByText('Ces activités ne sont pas disponibles.')).toBeInTheDocument();
    expect(screen.queryByText('Server text')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voir les participants' })).toHaveAttribute(
      'href',
      `/challenges/${id}/participants`,
    );
  });

  it.each(['outsider', 'invited'] as const)(
    'says the same to an %s, without asking the API',
    async (role) => {
      answer({ my_role: role, my_status: null });
      const requests = listing([run]);
      renderAt(path);

      expect(await screen.findByText('Ces activités ne sont pas disponibles.')).toBeInTheDocument();
      expect(requests).toHaveLength(0);
    },
  );

  it('does not ask the API for an id that cannot be one', async () => {
    answer();
    const requests = listing([run]);
    renderAt(`/challenges/${id}/participants/not-a-user`);

    expect(await screen.findByText('Ces activités ne sont pas disponibles.')).toBeInTheDocument();
    expect(requests).toHaveLength(0);
  });

  it('says when the participant has no activity yet', async () => {
    answer();
    listing([]);
    renderAt(path);

    expect(
      await screen.findByText("Ce participant n'a pas encore d'activité dans ce défi."),
    ).toBeInTheDocument();
  });

  /** The week titles of the list, in order. */
  const weekTitles = async (regionName?: string) =>
    within(await list(regionName))
      .getAllByRole('heading', { level: 3 })
      .map((heading) => heading.textContent);

  it('groups the activities under their week, in the server order, the current one marked', async () => {
    answer({ current_week: 3 });
    const earlier = { ...run, id: '00000000-0000-4000-8000-0000000005a1' };
    listing([run, earlier, padel]);
    renderAt(path);

    expect(await weekTitles()).toEqual(['Semaine 3 · en cours', 'Semaine 1']);
    const [current, first] = within(await list()).getAllByRole('list');
    expect(within(current as HTMLElement).getAllByRole('article')).toHaveLength(2);
    expect(within(first as HTMLElement).getAllByRole('article')).toHaveLength(1);
    // The page title (h2), then « Semaine N » (h3), then each sport (h4).
    expect(within(await list()).getAllByRole('heading', { level: 2 })).toHaveLength(1);
    expect(within(await list()).getAllByRole('heading', { level: 4 })).toHaveLength(3);
  });

  it('gives a week cut by a page a single title', async () => {
    answer({ current_week: 3 });
    listing([run], [{ ...run, id: '00000000-0000-4000-8000-0000000005a1' }, padel]);
    renderAt(path);

    await list();
    fireEvent.click(screen.getByRole('button', { name: 'Charger plus' }));

    expect(await screen.findByRole('heading', { name: 'Padel' })).toBeInTheDocument();
    expect(await weekTitles()).toEqual(['Semaine 3 · en cours', 'Semaine 1']);
  });

  it('marks no week as current once the challenge is over', async () => {
    answer({ status: 'finished', current_week: null });
    listing([run, padel]);
    renderAt(path);

    expect(await weekTitles()).toEqual(['Semaine 3', 'Semaine 1']);
  });

  it('names the weeks in English', async () => {
    server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language: 'en' })));
    answer({ current_week: 3 });
    listing([run, padel]);
    renderAt(path);

    expect(await weekTitles("Participant's activities")).toEqual(['Week 3 · current', 'Week 1']);
  });

  it('offers a retry when the activities cannot load', async () => {
    answer();
    refuse(500, 'internal');
    renderAt(path);

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    listing([run]);
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));

    expect(within(await list()).getAllByRole('article')).toHaveLength(1);
  });
});
