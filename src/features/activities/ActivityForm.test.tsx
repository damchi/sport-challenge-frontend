import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import i18n from 'i18next';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { Activity, ActivityContribution, ActivityCreate } from '../../api/hooks/useActivities';
import type { components } from '../../api/generated/schema';
import { mockChallengeDetail, mockChallenges, mockMe } from '../../mocks/handlers';
import { server } from '../../mocks/server';
import { AppProviders } from '../../test/AppProviders';
import { createFakeAuth } from '../../test/fakeAuth';
import { failure, refreshAll } from '../../test/refresh';
import { createTestQueryClient } from '../../test/render';
import { ActivityForm } from './ActivityForm';
import type { BackLink } from './useEntryOrigin';

type ChallengePage = components['schemas']['ChallengePage'];
type ActivityPage = components['schemas']['ActivityPage'];

const found = mockChallenges[1];
if (!found) throw new Error('No mock challenge');
const challenge = found;

// Friday 20 November 2026, noon in Montréal, the time zone of the mock
// challenges.
const NOW = new Date('2026-11-20T17:00:00Z');
// 7:30 in Montréal.
const STARTED_AT = '2026-11-20T12:30:00.000Z';
const KEY = 'activity-key-1';

/** Keys as the form makes them: activity-key-1, activity-key-2... */
function keyMaker() {
  let count = 0;
  return () => {
    count += 1;
    return `activity-key-${count}`;
  };
}

function renderForm({
  now = NOW,
  deviceTimeZone = 'America/Montreal',
  queryClient = createTestQueryClient(),
  back,
}: {
  now?: Date;
  deviceTimeZone?: string;
  queryClient?: ReturnType<typeof createTestQueryClient>;
  back?: BackLink;
} = {}) {
  const router = createMemoryRouter(
    [
      {
        path: '/activities/new',
        element: (
          <ActivityForm
            now={() => now}
            deviceTimeZone={deviceTimeZone}
            newIdempotencyKey={keyMaker()}
            back={back}
          />
        ),
      },
      { path: '/', element: <p>Page d'accueil</p> },
      { path: '/challenges/c1', element: <p>Page du défi</p> },
      { path: '/activities', element: <p>Mes activités (page)</p> },
    ],
    { initialEntries: ['/activities/new'] },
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

/** Answers the recording with `respond`, keeping each request's body and key. */
function recordWith(respond: () => Response | Promise<Response>) {
  const sent: { body: ActivityCreate; key: string | null }[] = [];
  server.use(
    http.post('*/api/v1/activities', async ({ request }) => {
      sent.push({
        body: (await request.json()) as ActivityCreate,
        key: request.headers.get('Idempotency-Key'),
      });
      return respond();
    }),
  );
  return sent;
}

/** The recorded activity, counting in these challenges; 200 gives it back. */
function recorded(contributions: ActivityContribution[] = [], status = 201) {
  return HttpResponse.json<Activity>(
    {
      id: '00000000-0000-4000-8000-0000000000a1',
      sport_code: 'run',
      sport_label: null,
      started_at: STARTED_AT,
      duration_seconds: 2700,
      distance_meters: 8200,
      elevation_gain_meters: null,
      source: 'manual',
      speed_mps: 3.04,
      pace_seconds_per_km: 329,
      contributions,
      locked: false,
    },
    { status },
  );
}

/** What the activity brings to the challenge `title`. */
function contribution(id: string, title: string): ActivityContribution {
  return {
    challenge_id: id,
    challenge_title: title,
    distance_meters: 8200,
    duration_seconds: 2700,
  };
}

function refuse(code: string, status = 422, params: Record<string, string> = {}) {
  return recordWith(() =>
    HttpResponse.json({ error: { code, message: 'Refused', params } }, { status }),
  );
}

function type(field: HTMLElement, value: string) {
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
}

const startDate = () => screen.getByLabelText('Date');
const startHour = () => screen.getByRole('textbox', { name: 'Heure de début' });
const startMinute = () => screen.getByRole('textbox', { name: 'Minutes de début' });
const hours = () => screen.getByRole('textbox', { name: 'Heures' });
const minutes = () => screen.getByRole('textbox', { name: 'Minutes' });
const distance = () => screen.queryByRole('textbox', { name: 'Distance en kilomètres' });
/** The distance field, failing at once when it is not shown. */
const distanceField = () => screen.getByRole('textbox', { name: 'Distance en kilomètres' });
const ELEVATION = { name: 'Dénivelé positif en mètres' };
const elevation = () => screen.queryByRole('textbox', ELEVATION);
/** Types the elevation gain, its field shown by now. */
const typeElevation = (value: string) => type(screen.getByRole('textbox', ELEVATION), value);
const save = () => screen.getByRole('button', { name: /Enregistr/ });

/** Picks the sport named `name` among the chips, once they are shown. */
async function pick(name: string) {
  fireEvent.click(await screen.findByRole('radio', { name }));
}

/** Types the start's day and its time, given as HH:MM. */
function typeStart(date: string, time: string) {
  const [hour = '', minute = ''] = time.split(':');
  type(startDate(), date);
  type(startHour(), hour);
  type(startMinute(), minute);
}

/** A run of 45 min and 8,2 km this morning, unless said otherwise. */
async function fill({ sport = 'Course', km = '8,2' }: { sport?: string; km?: string } = {}) {
  await pick(sport);
  typeStart('2026-11-20', '07:30');
  type(minutes(), '45');
  const field = distance();
  if (field && km) type(field, km);
}

describe('ActivityForm', () => {
  afterEach(() => {
    server.events.removeAllListeners();
  });

  it('offers the sports of the catalogue in the order of the mockups, "other" last', async () => {
    renderForm();
    const chips = within(await screen.findByRole('group', { name: 'Sport' }))
      .getAllByRole('radio')
      .map((chip) => chip.closest('label')?.textContent);
    expect(chips).toEqual([
      'Course',
      'Vélo',
      'Marche',
      'Randonnée',
      'Natation',
      'Aviron',
      'Roller',
      'Ski de fond',
      'Yoga',
      'Escalade',
      'Renforcement musculaire',
      'CrossFit',
      'Hyrox',
      'Parapente',
      'Autre',
    ]);
    expect(screen.queryAllByRole('radio', { checked: true })).toHaveLength(0);
    expect(screen.queryByRole('textbox', { name: /vitesse|allure/i })).not.toBeInTheDocument();
    expect(startDate()).toHaveAttribute('type', 'date');
    expect(startDate()).toHaveAttribute('max', '2026-11-20');
    // On 24 hours whatever the browser's language: an hour and minutes, not
    // a native time field.
    expect(screen.getByRole('group', { name: 'Heure' })).toContainElement(startHour());
    expect(startHour()).toHaveAttribute('inputmode', 'numeric');
    expect(startMinute()).toHaveAttribute('inputmode', 'numeric');
  });

  it('sums up the entry as it goes, without pace nor speed', async () => {
    renderForm();
    const summary = await screen.findByRole('region', { name: 'Résumé' });
    expect(summary).toHaveTextContent('Il se remplit au fil de ta saisie.');
    await fill();
    type(hours(), '1');

    const rows = within(summary)
      .getAllByRole('term')
      .map((term) => [term.textContent, term.nextElementSibling?.textContent]);
    expect(rows).toEqual([
      ['Sport', 'Course'],
      ['Début', 'vendredi 20 nov., 7:30'],
      ['Durée', '1:45:00'],
      ['Distance', '8,2\u202fkm'],
    ]);
    expect(summary).not.toHaveTextContent(/Allure|Vitesse/);
    expect(summary).toHaveTextContent(
      "Après l'enregistrement, tu verras ce que l'activité apporte à chacun de tes défis.",
    );

    // A sport without km has no distance; "other" shows its label.
    await pick('Yoga');
    expect(within(summary).queryByText('Distance')).not.toBeInTheDocument();
    await pick('Autre');
    type(screen.getByRole('textbox', { name: 'Quel sport ?' }), '  Padel ');
    expect(within(summary).getByText('Padel')).toBeInTheDocument();
    // CrossFit without a CrossFit challenge: its duration.
    await pick('CrossFit');
    expect(screen.getByRole('group', { name: 'Durée de la séance' })).toHaveAccessibleDescription(
      /^Tout le temps passé à la box, .* le temps cumulé de tes autres défis\.$/,
    );
    expect(within(summary).queryByText('Présence')).not.toBeInTheDocument();
  });

  it('asks before leaving a changed entry', async () => {
    renderForm();
    fireEvent.click(await screen.findByRole('link', { name: 'Annuler' }));
    // Nothing entered: it leaves at once.
    expect(await screen.findByText('Mes activités (page)')).toBeInTheDocument();
  });

  it('keeps a changed entry when leaving is called off', async () => {
    renderForm();
    await pick('Course');
    fireEvent.click(screen.getByRole('link', { name: 'Annuler' }));

    const dialog = await screen.findByRole('dialog', { name: 'Quitter la saisie ?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continuer la saisie' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('radio', { name: 'Course' })).toBeChecked();

    fireEvent.click(screen.getByRole('link', { name: 'Annuler' }));
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Quitter' }),
    );
    expect(await screen.findByText('Mes activités (page)')).toBeInTheDocument();
  });

  describe('opened from a challenge', () => {
    const back = { to: '/challenges/c1', label: 'Retour au défi' };

    it('asks before going back to it with a changed entry', async () => {
      renderForm({ back });
      await pick('Course');
      fireEvent.click(screen.getByRole('link', { name: 'Annuler' }));

      fireEvent.click(
        within(await screen.findByRole('dialog')).getByRole('button', { name: 'Quitter' }),
      );
      expect(await screen.findByText('Page du défi')).toBeInTheDocument();
    });

    it('leads back to it once recorded, still listing where it counts', async () => {
      recordWith(() => recorded([contribution('c2', 'Course du midi')]));
      renderForm({ back });
      await fill();
      fireEvent.click(save());

      expect(await screen.findByRole('link', { name: 'Retour au défi' })).toHaveAttribute(
        'href',
        '/challenges/c1',
      );
      expect(screen.queryByRole('link', { name: 'Retour à mes activités' })).toBeNull();
      expect(screen.getByRole('link', { name: /Course du midi/ })).toHaveAttribute(
        'href',
        '/challenges/c2',
      );
    });
  });

  /** The user's ongoing challenges, in these time zones. */
  function ongoingIn(...timeZones: string[]) {
    server.use(
      http.get('*/api/v1/challenges', () =>
        HttpResponse.json<ChallengePage>({
          items: timeZones.map((timezone, index) => ({
            ...challenge,
            id: `00000000-0000-4000-8000-00000000010${index}`,
            timezone,
            my_role: 'participant',
            my_status: 'active',
            status: 'ongoing',
          })),
          next_cursor: null,
          counts: { upcoming: 0, ongoing: timeZones.length, finished: 0 },
        }),
      ),
    );
  }

  it("reads the start in the device's time zone, with its equivalent in the challenges'", async () => {
    // In France, taking part in a challenge in Montréal.
    ongoingIn('America/Toronto');
    const sent = recordWith(() => recorded());
    renderForm({ deviceTimeZone: 'Europe/Paris' });
    expect(
      await screen.findByText(/^Date et heure de début, heure normale d’Europe centrale\./),
    ).toBeInTheDocument();
    expect(screen.queryByText(/l'heure de tes défis en cours/)).not.toBeInTheDocument();
    await fill();
    typeStart('2026-11-20', '08:50');
    expect(
      screen.getByText(
        "Soit vendredi 20 nov., 2:50 (heure de l’Est nord-américain), l'heure de tes défis en cours.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Heure de début' })).toHaveAccessibleDescription(
      /2:50 \(heure de l’Est nord-américain\)/,
    );
    fireEvent.click(save());

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.body.started_at).toBe('2026-11-20T07:50:00.000Z');
  });

  it("shows no equivalent when the challenges are in the device's time zone", async () => {
    renderForm();
    await fill();
    expect(screen.queryByText(/l'heure de tes défis en cours/)).not.toBeInTheDocument();
  });

  it("reads the start in the device's time zone without an ongoing challenge", async () => {
    ongoingIn();
    const sent = recordWith(() => recorded());
    renderForm({ deviceTimeZone: 'Europe/Paris' });
    expect(
      await screen.findByText(/^Date et heure de début, heure normale d’Europe centrale\./),
    ).toBeInTheDocument();
    // 18:00 in Paris.
    expect(startDate()).toHaveAttribute('max', '2026-11-20');
    await fill();
    fireEvent.click(save());

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.body.started_at).toBe('2026-11-20T06:30:00.000Z');
  });

  it("reads the start in the device's time zone when the challenges are in several", async () => {
    // A run in Montréal while taking part in a challenge there and one in Paris.
    ongoingIn('America/Toronto', 'Europe/Paris');
    const sent = recordWith(() => recorded());
    renderForm({ deviceTimeZone: 'America/Toronto' });
    expect(
      await screen.findByText(/^Date et heure de début, heure de l’Est nord-américain\./),
    ).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: /fuseau/i })).not.toBeInTheDocument();
    await fill();
    expect(screen.queryByText(/l'heure de tes défis en cours/)).not.toBeInTheDocument();
    fireEvent.click(save());

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.body.started_at).toBe(STARTED_AT);
  });

  it('reads every page of the ongoing challenges for their time zones', async () => {
    server.use(
      http.get('*/api/v1/challenges', ({ request }) => {
        const second = new URL(request.url).searchParams.get('cursor') === 'next';
        return HttpResponse.json<ChallengePage>({
          items: [
            {
              ...challenge,
              id: second
                ? '00000000-0000-4000-8000-000000000202'
                : '00000000-0000-4000-8000-000000000201',
              timezone: second ? 'Europe/Paris' : 'America/Toronto',
              my_role: 'participant',
              my_status: 'active',
              status: 'ongoing',
            },
          ],
          next_cursor: second ? null : 'next',
          counts: { upcoming: 0, ongoing: 2, finished: 0 },
        });
      }),
    );
    renderForm({ deviceTimeZone: 'Europe/Paris' });

    // Montréal on the first page, Paris on the second: the device's zone.
    expect(
      await screen.findByText(/^Date et heure de début, heure normale d’Europe centrale\./),
    ).toBeInTheDocument();
  });

  it('records the activity with its idempotency key, then says so', async () => {
    // The development mock answers as the server: 201 with the activity.
    const sent: { body: ActivityCreate; key: string | null }[] = [];
    server.events.on('request:start', ({ request }) => {
      if (request.method !== 'POST' || !request.url.endsWith('/api/v1/activities')) return;
      void request
        .clone()
        .json()
        .then((body: ActivityCreate) => {
          sent.push({ body, key: request.headers.get('Idempotency-Key') });
        });
    });
    renderForm();
    await fill();
    fireEvent.click(save());

    // The development mock counts it in no challenge: a success all the same.
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('Activité enregistrée.');
    expect(status).toHaveTextContent('Elle ne compte encore dans aucun défi.');
    expect(status).toHaveFocus();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    expect(sent).toEqual([
      {
        key: KEY,
        body: {
          sport_code: 'run',
          started_at: STARTED_AT,
          duration_seconds: 2700,
          distance_meters: 8200,
        },
      },
    ]);
    expect(screen.getByRole('link', { name: 'Retour à mes activités' })).toHaveAttribute(
      'href',
      '/activities',
    );
  });

  it('says the challenge it counts in, with a link to its leaderboard', async () => {
    recordWith(() => recorded([contribution('c1', 'Novembre en mouvement')]));
    renderForm();
    await fill();
    fireEvent.click(save());

    expect(await screen.findByRole('status')).toHaveTextContent('Elle compte dans 1 défi :');
    expect(
      screen.getByRole('link', { name: /Novembre en mouvement.*Voir le classement/ }),
    ).toHaveAttribute('href', '/challenges/c1');
  });

  it('lists every challenge it counts in', async () => {
    recordWith(() =>
      recorded([contribution('c1', 'Novembre en mouvement'), contribution('c2', 'Course du midi')]),
    );
    renderForm();
    await fill();
    fireEvent.click(save());

    expect(await screen.findByRole('status')).toHaveTextContent('Elle compte dans 2 défis :');
    const links = within(screen.getByRole('list')).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/challenges/c1',
      '/challenges/c2',
    ]);
    expect(links[1]).toHaveTextContent('Course du midi');
  });

  it.each([500, 429] as const)(
    'keeps the entry under way when the sports and the challenges fail to reload (%i)',
    async (status) => {
      const queryClient = createTestQueryClient();
      renderForm({ queryClient });
      await fill();

      server.use(
        http.get('*/api/v1/challenges', () => failure(status)),
        http.get('*/api/v1/sports', () => failure(status)),
      );
      await refreshAll(queryClient);

      expect(screen.getByRole('radio', { name: 'Course' })).toBeChecked();
      expect(startDate()).toHaveValue('2026-11-20');
      expect(minutes()).toHaveValue('45');
      expect(distanceField()).toHaveValue('8,2');
      expect(screen.queryByRole('button', { name: 'Réessayer' })).not.toBeInTheDocument();
    },
  );

  it('keeps the outcome when the challenges cannot reload afterwards', async () => {
    recordWith(() => recorded([contribution('c1', 'Novembre en mouvement')]));
    renderForm();
    await fill();
    server.use(
      http.get('*/api/v1/challenges', () =>
        HttpResponse.json({ error: { code: 'internal_error', message: 'x' } }, { status: 500 }),
      ),
    );
    fireEvent.click(save());

    expect(await screen.findByRole('status')).toHaveTextContent('Elle compte dans 1 défi :');
    expect(screen.queryByRole('button', { name: 'Réessayer' })).not.toBeInTheDocument();
  });

  it('says so at once, without waiting for the challenges to reload', async () => {
    recordWith(() => recorded([contribution('c1', 'Novembre en mouvement')]));
    renderForm();
    await fill();
    // The reload never answers.
    server.use(http.get('*/api/v1/challenges', () => new Promise<Response>(() => undefined)));
    fireEvent.click(save());

    expect(await screen.findByRole('status')).toHaveTextContent('Elle compte dans 1 défi :');
  });

  it('asks for the distance of a sport with km', async () => {
    const sent = recordWith(() => recorded());
    renderForm();
    await fill({ km: '' });
    expect(screen.getByText('obligatoire pour ce sport')).toBeInTheDocument();
    fireEvent.click(save());

    expect(await screen.findByText('Indique la distance.')).toBeInTheDocument();
    expect(distance()).toHaveAttribute('aria-invalid', 'true');
    expect(sent).toHaveLength(0);
  });

  it('shows no distance for a sport without km, and sends none', async () => {
    const sent = recordWith(() => recorded());
    renderForm();
    await pick('Course');
    const typed = distance();
    expect(typed).toBeInTheDocument();
    if (typed) type(typed, '5');
    await pick('Yoga');
    expect(distance()).not.toBeInTheDocument();
    typeStart('2026-11-20', '07:30');
    type(hours(), '1');
    fireEvent.click(save());

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.body).toEqual({
      sport_code: 'yoga',
      started_at: STARTED_AT,
      duration_seconds: 3600,
    });
  });

  it('takes the hour alone, its minutes left empty', async () => {
    const sent = recordWith(() => recorded());
    renderForm();
    await pick('Yoga');
    type(startDate(), '2026-11-20');
    type(startHour(), '8');
    type(hours(), '1');
    fireEvent.click(save());

    await waitFor(() => expect(sent).toHaveLength(1));
    // 8:00 in Montréal.
    expect(sent[0]?.body).toMatchObject({ started_at: '2026-11-20T13:00:00.000Z' });
  });

  it('says how to type an hour it cannot read', async () => {
    renderForm();
    await pick('Yoga');
    type(startDate(), '2026-11-20');
    type(startHour(), '25');
    fireEvent.click(save());

    expect(
      await screen.findByText(
        "Indique l'heure sur 24 h (de 0 à 23) et les minutes de 0 à 59, par exemple 8 h ou 18 h 45.",
      ),
    ).toBeInTheDocument();
    expect(startHour()).toHaveAttribute('aria-invalid', 'true');
  });

  it('sends a CrossFit session without distance', async () => {
    const sent = recordWith(() => recorded());
    renderForm();
    await pick('CrossFit');
    typeStart('2026-11-20', '07:30');
    type(hours(), '1');
    fireEvent.click(save());

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.body).toEqual({
      sport_code: 'crossfit',
      started_at: STARTED_AT,
      duration_seconds: 3600,
    });
  });

  it('follows the catalogue for CrossFit, Hyrox and paragliding', async () => {
    renderForm();
    await pick('CrossFit');
    expect(distance()).not.toBeInTheDocument();

    const tags = { Hyrox: 'facultative', Parapente: 'obligatoire pour ce sport' };
    for (const [sport, tag] of Object.entries(tags)) {
      await pick(sport);
      expect(screen.getByText(tag)).toBeInTheDocument();
      type(distanceField(), '10');
      // No elevation gain, whatever the distance.
      expect(elevation()).not.toBeInTheDocument();
    }
  });

  it('records a session of Hyrox without distance, and asks for no sport name', async () => {
    const sent = recordWith(() => recorded());
    renderForm();
    await fill({ sport: 'Hyrox', km: '' });
    expect(distanceField()).toHaveAccessibleDescription(
      "facultative Si tu l'indiques, l'activité compte aussi pour la distance.",
    );
    expect(screen.queryByRole('textbox', { name: 'Quel sport ?' })).not.toBeInTheDocument();
    fireEvent.click(save());

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.body).toEqual({
      sport_code: 'hyrox',
      started_at: STARTED_AT,
      duration_seconds: 2700,
    });
  });

  it('names CrossFit, Hyrox and paragliding in English', async () => {
    await i18n.changeLanguage('en');
    try {
      renderForm();
      const sports = within(await screen.findByRole('group', { name: 'Sport' }));
      for (const name of ['CrossFit', 'Hyrox', 'Paragliding']) {
        expect(sports.getByRole('radio', { name })).toBeInTheDocument();
      }
    } finally {
      await i18n.changeLanguage('fr');
    }
  });

  it('records a session of Hyrox with its distance', async () => {
    const sent = recordWith(() => recorded());
    renderForm();
    await fill({ sport: 'Hyrox', km: '8' });
    fireEvent.click(save());

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.body).toEqual({
      sport_code: 'hyrox',
      started_at: STARTED_AT,
      duration_seconds: 2700,
      distance_meters: 8000,
    });
  });

  describe('elevation gain', () => {
    it('is offered, optional, once a sport that takes one has a distance', async () => {
      renderForm();
      await pick('Course');
      expect(elevation()).not.toBeInTheDocument();

      type(distanceField(), '8,2');
      expect(elevation()).toBeInTheDocument();
      expect(screen.getByText('facultatif')).toBeInTheDocument();
    });

    it('is not offered for a sport that takes none, even with a distance', async () => {
      renderForm();
      await fill({ sport: 'Natation', km: '1,5' });
      expect(distance()).toHaveValue('1,5');
      expect(elevation()).not.toBeInTheDocument();
    });

    it('is sent in meters with the activity', async () => {
      const sent = recordWith(() => recorded());
      renderForm();
      await fill();
      typeElevation('85');
      fireEvent.click(save());

      await waitFor(() => expect(sent).toHaveLength(1));
      expect(sent[0]?.body).toEqual({
        sport_code: 'run',
        started_at: STARTED_AT,
        duration_seconds: 2700,
        distance_meters: 8200,
        elevation_gain_meters: 85,
      });
    });

    it('wants a whole number of meters', async () => {
      const sent = recordWith(() => recorded());
      renderForm();
      await fill();
      typeElevation('12,5');
      fireEvent.click(save());

      expect(
        await screen.findByText('Indique un dénivelé en mètres, nombre entier de 0 à 20 000.'),
      ).toBeInTheDocument();
      expect(elevation()).toHaveAttribute('aria-invalid', 'true');
      expect(sent).toHaveLength(0);
    });

    it.each([
      ['the distance is erased', () => type(distanceField(), '')],
      [
        'the sport takes none',
        () => fireEvent.click(screen.getByRole('radio', { name: 'Natation' })),
      ],
    ])('is hidden and emptied once %s', async (_, change) => {
      renderForm();
      await fill();
      typeElevation('85');

      change();
      await waitFor(() => expect(elevation()).not.toBeInTheDocument());
      // Shown again, it opens empty.
      fireEvent.click(screen.getByRole('radio', { name: 'Course' }));
      type(distanceField(), '8,2');
      expect(elevation()).toHaveValue('');
    });

    it('is sent with the optional distance of the "other" sport', async () => {
      const sent = recordWith(() => recorded());
      renderForm();
      await fill({ sport: 'Autre', km: '' });
      type(screen.getByRole('textbox', { name: 'Quel sport ?' }), 'Kayak');
      expect(elevation()).not.toBeInTheDocument();
      type(distanceField(), '3');
      typeElevation('12');
      fireEvent.click(save());

      await waitFor(() => expect(sent).toHaveLength(1));
      expect(sent[0]?.body).toEqual(
        expect.objectContaining({ distance_meters: 3000, elevation_gain_meters: 12 }),
      );
    });

    it('is said in English', async () => {
      await i18n.changeLanguage('en');
      try {
        renderForm();
        await pick('Running');
        type(screen.getByRole('textbox', { name: 'Distance in kilometers' }), '8.2');
        expect(
          screen.getByRole('textbox', { name: 'Elevation gain in meters' }),
        ).toBeInTheDocument();
      } finally {
        await i18n.changeLanguage('fr');
      }
    });
  });

  it('asks for the label of the "other" sport, its distance optional', async () => {
    const sent = recordWith(() => recorded());
    renderForm();
    await fill({ sport: 'Autre', km: '' });
    expect(screen.getByText('facultative')).toBeInTheDocument();
    expect(screen.getByText(/compte aussi pour la distance/)).toBeInTheDocument();
    const label = screen.getByRole('textbox', { name: 'Quel sport ?' });
    type(label, 'a');
    expect(await screen.findByText('Écris entre 2 et 40 caractères.')).toBeInTheDocument();

    type(label, ' <b>Pétanque</b> ');
    fireEvent.click(save());

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.body).toEqual({
      sport_code: 'other',
      sport_label: '<b>Pétanque</b>',
      started_at: STARTED_AT,
      duration_seconds: 2700,
    });
  });

  it('always asks for the duration and refuses a start in the future', async () => {
    const sent = recordWith(() => recorded());
    renderForm();
    await pick('Yoga');
    typeStart('2026-11-20', '12:30');
    fireEvent.click(save());

    expect(
      await screen.findByText("Le début ne peut pas être dans le futur, ni avant l'an 2000."),
    ).toBeInTheDocument();
    expect(screen.getByText('Indique une durée entre 1 seconde et 24 heures.')).toBeInTheDocument();
    expect(sent).toHaveLength(0);
  });

  it('sends once on a double click, and the button waits', async () => {
    let release: () => void = () => undefined;
    const answered = new Promise<void>((resolve) => {
      release = resolve;
    });
    const sent = recordWith(async () => {
      await answered;
      return HttpResponse.json(
        { error: { code: 'internal_error', message: 'x' } },
        { status: 500 },
      );
    });
    renderForm();
    await fill();
    fireEvent.click(save());
    fireEvent.click(save());

    await waitFor(() => expect(save()).toBeDisabled());
    expect(save()).toHaveTextContent('Enregistrement…');
    release();
    await screen.findByRole('alert');
    expect(sent).toHaveLength(1);
  });

  it('sends the same key again when the first attempt got no clear answer', async () => {
    const sent = refuse('internal_error', 500);
    renderForm();
    await fill();
    fireEvent.click(save());
    await screen.findByText(/momentanément indisponible/);
    fireEvent.click(save());

    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent.map(({ key }) => key)).toEqual([KEY, KEY]);
  });

  it('sends a corrected entry with a new key once refused', async () => {
    const sent = refuse('activity_overlap', 422);
    renderForm();
    await fill();
    fireEvent.click(save());
    await screen.findByRole('alert');
    type(minutes(), '30');
    fireEvent.click(save());

    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent.map(({ key }) => key)).toEqual([KEY, 'activity-key-2']);
    expect(sent[1]?.body.duration_seconds).toBe(1800);
  });

  describe('corrected after an attempt that got no clear answer', () => {
    /** The first attempt fails as if unanswered; the next ones get it back. */
    function recordedAtFirst() {
      let attempts = 0;
      return recordWith(() => {
        attempts += 1;
        return attempts === 1 ? HttpResponse.error() : recorded([], 200);
      });
    }

    /** Answers the correction with `respond`, keeping each body. */
    function correctWith(respond: () => Response) {
      const patched: ActivityCreate[] = [];
      server.use(
        http.patch('*/api/v1/activities/:activityId', async ({ request }) => {
          patched.push((await request.json()) as ActivityCreate);
          return respond();
        }),
      );
      return patched;
    }

    async function sendThenCorrect(duration: string) {
      renderForm();
      await fill();
      fireEvent.click(save());
      await screen.findByRole('alert');
      type(minutes(), duration);
      fireEvent.click(save());
    }

    it('applies the correction to the activity recorded the first time', async () => {
      const sent = recordedAtFirst();
      const patched = correctWith(() => recorded());
      await sendThenCorrect('30');

      expect(await screen.findByText('Activité enregistrée.')).toBeInTheDocument();
      expect(sent.map(({ key }) => key)).toEqual([KEY, KEY]);
      expect(patched).toHaveLength(1);
      expect(patched[0]?.duration_seconds).toBe(1800);
      expect(screen.queryByText(/ta correction n'a pas été appliquée/)).not.toBeInTheDocument();
    });

    it('sends no change when the same entry, without a WOD result, comes again', async () => {
      const sent = recordedAtFirst();
      const patched = correctWith(() => recorded());
      await sendThenCorrect('45');

      expect(await screen.findByText('Activité enregistrée.')).toBeInTheDocument();
      expect(sent.map(({ key }) => key)).toEqual([KEY, KEY]);
      expect(patched).toHaveLength(0);
    });

    it('keeps the key when the next attempt is refused, the first maybe recorded', async () => {
      let attempts = 0;
      const sent = recordWith(() => {
        attempts += 1;
        if (attempts === 1) return HttpResponse.error();
        if (attempts === 2) {
          return HttpResponse.json(
            { error: { code: 'activity_overlap', message: 'Refused' } },
            { status: 422 },
          );
        }
        return recorded();
      });
      correctWith(() => recorded());
      await sendThenCorrect('30');
      await screen.findByText(/chevauche une autre de tes activités/);
      fireEvent.click(save());

      expect(await screen.findByText('Activité enregistrée.')).toBeInTheDocument();
      expect(sent.map(({ key }) => key)).toEqual([KEY, KEY, KEY]);
    });

    it.each([
      ['week_locked', /Une semaine terminée dans un de tes défis bloque ce changement/],
      ['activity_overlap', /chevauche une autre de tes activités/],
    ])('says why the correction is refused (%s), the activity kept', async (code, reason) => {
      recordedAtFirst();
      correctWith(() =>
        HttpResponse.json({ error: { code, message: 'Refused' } }, { status: 422 }),
      );
      await sendThenCorrect('30');

      const outcome = await screen.findByRole('status');
      expect(outcome).toHaveTextContent('Activité enregistrée.');
      expect(outcome).toHaveTextContent(/ta correction n'a pas été appliquée/);
      expect(outcome).toHaveTextContent(reason);
    });
  });

  it.each([
    ['week_locked', /La semaine de cette activité est terminée/],
    ['activity_overlap', /chevauche une autre de tes activités/],
    ['distance_required', /Ce sport demande une distance/],
    ['distance_not_allowed', /Ce sport ne prend pas de distance/],
    ['elevation_not_allowed', /dénivelé n'est possible qu'avec un sport qui le permet/],
    ['profile_incomplete', /Complète d'abord ton profil : prénom, nom et division/],
  ])('says why the server refuses it (%s)', async (code, message) => {
    refuse(code);
    renderForm();
    await fill();
    fireEvent.click(save());

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    // Said where the eye is, on a phone too.
    expect(screen.getByRole('alert')).toHaveFocus();
    // The form stays, with its input.
    expect(minutes()).toHaveValue('45');
  });

  it('marks the fields the server refuses', async () => {
    refuse('validation_failed', 400, { fields: 'started_at,duration_seconds' });
    renderForm();
    await fill();
    fireEvent.click(save());

    expect(await screen.findByText(/Certaines informations sont invalides/)).toBeInTheDocument();
    expect(startDate()).toHaveAttribute('aria-invalid', 'true');
    expect(startHour()).toHaveAttribute('aria-invalid', 'true');
    expect(startMinute()).toHaveAttribute('aria-invalid', 'true');
    expect(hours()).toHaveAttribute('aria-invalid', 'true');
    // The first refused field takes the focus.
    await waitFor(() => expect(startDate()).toHaveFocus());
    expect(screen.getAllByText('Valeur refusée. Vérifie-la.')).toHaveLength(2);
  });

  it('enters a CrossFit session without repetitions, and sends none', async () => {
    // An ongoing CrossFit challenge by burpees: it offered their repetitions
    // until SC-WEB-154.
    const items = [
      {
        ...challenge,
        reference_sport: 'crossfit',
        exercise: 'burpee',
        my_status: 'active' as const,
        status: 'ongoing' as const,
      },
    ];
    const page = { items, next_cursor: null, counts: { upcoming: 0, ongoing: 1, finished: 0 } };
    const statuses: (string | null)[] = [];
    server.use(
      http.get('*/api/v1/challenges', ({ request }) => {
        statuses.push(new URL(request.url).searchParams.get('status'));
        return HttpResponse.json<ChallengePage>(page);
      }),
    );
    const sent = recordWith(() => recorded());
    renderForm();
    await pick('CrossFit');
    typeStart('2026-11-20', '07:30');
    type(hours(), '1');

    expect(screen.queryByText(/répétitions/i)).not.toBeInTheDocument();
    fireEvent.click(save());
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.body).not.toHaveProperty('repetitions');
    // Never the finished ones alone: the ongoing ones, then all of them.
    expect(statuses).not.toContain('finished');
  });

  describe('the CrossFit challenges of a session', () => {
    const crossfit = {
      ...challenge,
      title: 'Hiver à la box',
      reference_sport: 'crossfit',
      my_status: 'active' as const,
    };
    // Over since Friday midnight in Montréal.
    const finished = {
      ...crossfit,
      id: 'finished',
      title: 'Open entre amis',
      status: 'finished' as const,
      ends_at: '2026-11-20T05:00:00Z',
    };
    const name = /^(Scores de WOD|WOD scores)$/;
    const titles = () =>
      within(screen.getByRole('region', { name }))
        .queryAllByRole('heading', { level: 3 })
        .map((title) => title.textContent);
    const weeks = () =>
      within(screen.getByRole('region', { name }))
        .getAllByRole('listitem')
        .map((item) => item.querySelector('p')?.textContent);
    // Its weeks start 14 hours before those of Montréal.
    const tokyo = {
      ...crossfit,
      id: 'tokyo',
      title: 'Open entre amis',
      timezone: 'Asia/Tokyo',
      starts_at: '2026-11-01T15:00:00Z',
      ends_at: '2026-11-29T15:00:00Z',
    };
    // Sunday 15 November, noon in Montréal: its week of 9 November still open.
    const SUNDAY = new Date('2026-11-15T17:00:00Z');

    // A Tabata (Total), as the API gives every WOD a type.
    const wod = {
      id: 'fran',
      day: '2026-11-16',
      title: 'Fran',
      coach_note: null,
      format: 'tabata',
      variant: 'total',
      scoring: 'reps',
      duration_seconds: null,
      time_cap_seconds: null,
      parts: [],
    };
    const wods = [
      { ...wod, id: 'run', day: '2026-11-15', title: null },
      wod,
      { ...wod, id: 'last', day: '2026-11-22', title: 'Murph' },
    ];
    const listWods = vi.fn(() => HttpResponse.json({ wods }));
    beforeEach(() => {
      // Back to the WODs above: some tests answer others.
      listWods.mockReset();
      server.use(http.get('*/api/v1/challenges/:challengeId/wods', listWods));
    });
    const wodBox = (challengeTitle: string, label: RegExp) =>
      within(screen.getByRole('group', { name: challengeTitle })).getByRole('checkbox', {
        name: label,
      });
    const choices = (challengeTitle: string) =>
      within(screen.getByRole('group', { name: challengeTitle }))
        .queryAllByRole('checkbox')
        .map((choice) => choice.closest('label')?.textContent);

    /** Answers the detail of these challenges, those in `failing` with an error. */
    function details(items: ChallengePage['items'], failing = new Set<string>()) {
      server.use(
        http.get('*/api/v1/challenges/:challengeId', ({ params }) => {
          const item = items.find(({ id }) => id === params.challengeId);
          return item && !failing.has(item.id)
            ? HttpResponse.json(mockChallengeDetail(item))
            : failure(500);
        }),
      );
    }

    /** Answers the whole list of my challenges with `respond`; none is ongoing. */
    function mine(respond: () => Response | Promise<Response>) {
      server.use(
        http.get('*/api/v1/challenges', ({ request }) =>
          new URL(request.url).searchParams.has('status') ? page([]) : respond(),
        ),
      );
    }
    const page = (items: ChallengePage['items']) =>
      HttpResponse.json<ChallengePage>({
        items,
        next_cursor: null,
        counts: { upcoming: 0, ongoing: 0, finished: 0 },
      });

    it('shows those whose window holds the start, for CrossFit only', async () => {
      mine(() =>
        page([
          crossfit,
          finished,
          { ...crossfit, id: 'run', reference_sport: 'run' },
          { ...crossfit, id: 'left', my_status: 'abandoned' },
          { ...crossfit, id: 'created', my_status: null },
          { ...crossfit, id: 'later', starts_at: '2026-11-23T05:00:00Z' },
        ]),
      );
      renderForm();
      await pick('CrossFit');
      expect(screen.queryByRole('region', { name })).not.toBeInTheDocument();
      typeStart('2026-11-19', '23:59');
      await waitFor(() => expect(titles()).toEqual(['Hiver à la box', 'Open entre amis']));
      typeStart('2026-11-20', '00:00');
      expect(titles()).toEqual(['Hiver à la box']);
      // Before every window, then another sport: no section.
      typeStart('2026-10-01', '07:30');
      expect(screen.queryByRole('region', { name })).not.toBeInTheDocument();
      typeStart('2026-11-19', '07:30');
      await pick('Yoga');
      expect(screen.queryByRole('region', { name })).not.toBeInTheDocument();
    });

    it('shows the week of each challenge, in its time zone', async () => {
      mine(() => page([crossfit, tokyo]));
      details([crossfit, tokyo]);
      renderForm();
      await pick('CrossFit');
      // Sunday in Montréal, already Monday in Tokyo.
      typeStart('2026-11-15', '11:00');
      await waitFor(() =>
        expect(weeks()).toEqual([
          'Semaine du 9 nov.',
          expect.stringMatching(/^Semaine du 16 nov\..*Japon/),
        ]),
      );
      await act(() => i18n.changeLanguage('en'));
      expect(weeks()).toEqual(['Week of Nov 9', expect.stringMatching(/^Week of Nov 16.*Japan/)]);
      await act(() => i18n.changeLanguage('fr'));
      typeStart('2026-11-16', '00:30');
      expect(weeks()[0]).toBe('Semaine du 16 nov.');
    });

    it('says until when the scores can change, once, as the server gives it', async () => {
      let lock: { locks_at: string; timezone: string } | null = {
        locks_at: '2026-11-16T12:00:00Z',
        timezone: 'America/Montreal',
      };
      const starts: (string | null)[] = [];
      server.use(
        http.get('*/api/v1/me/activities/lock', ({ request }) => {
          starts.push(new URL(request.url).searchParams.get('start'));
          return lock ? HttpResponse.json(lock) : new HttpResponse(null, { status: 204 });
        }),
      );
      mine(() => page([crossfit, tokyo]));
      details([crossfit, tokyo]);
      renderForm({ now: SUNDAY });
      await pick('CrossFit');
      // Sunday in Montréal, already Monday in Tokyo.
      typeStart('2026-11-15', '11:00');
      fireEvent.click(await screen.findByRole('checkbox', { name: /^Tabata/ }));
      const summary = screen.getByRole('region', { name: 'Résumé' });
      const deadlines = () =>
        within(summary)
          .queryAllByText(/^Scores (modifiables|can be changed)/)
          .map((deadline) => deadline.textContent);
      // Montréal, the time zone of the entry: not named.
      await waitFor(() =>
        expect(deadlines()).toEqual(["Scores modifiables jusqu'à lundi 16 novembre à 07 h."]),
      );
      expect(starts).toContain('2026-11-15T16:00:00.000Z');
      // Two challenges with a WOD, their locks apart: the server's, once.
      fireEvent.click(wodBox(tokyo.title, /Fran/));
      expect(deadlines()).toEqual(["Scores modifiables jusqu'à lundi 16 novembre à 07 h."]);
      await act(() => i18n.changeLanguage('en'));
      expect(deadlines()).toEqual(['Scores can be changed until Monday, November 16 at 7 AM.']);
      await act(() => i18n.changeLanguage('fr'));
      // Both unchecked: no deadline.
      fireEvent.click(wodBox(crossfit.title, /^Tabata/));
      fireEvent.click(wodBox(tokyo.title, /Fran/));
      expect(deadlines()).toEqual([]);
      // Another start, locked first in Tokyo: its time zone named.
      lock = { locks_at: '2026-11-22T22:00:00Z', timezone: 'Asia/Tokyo' };
      typeStart('2026-11-15', '11:30');
      fireEvent.click(await screen.findByRole('checkbox', { name: /^Tabata/ }));
      await waitFor(() =>
        expect(deadlines()).toEqual([
          expect.stringMatching(/^Scores modifiables jusqu'à lundi 23 novembre à 07 h\..*Japon/),
        ]),
      );
      // A lock already past at NOW: no deadline.
      lock = { locks_at: '2026-11-15T17:00:00Z', timezone: 'America/Montreal' };
      typeStart('2026-11-15', '11:45');
      // The same week: still checked.
      expect(await screen.findByRole('checkbox', { name: /^Tabata/ })).toBeChecked();
      await waitFor(() => expect(starts).toContain('2026-11-15T16:45:00.000Z'));
      expect(deadlines()).toEqual([]);
      // A session that counts in no challenge (204): no deadline.
      lock = null;
      typeStart('2026-11-15', '12:00');
      expect(await screen.findByRole('checkbox', { name: /^Tabata/ })).toBeChecked();
      await waitFor(() => expect(starts).toContain('2026-11-15T17:00:00.000Z'));
      expect(deadlines()).toEqual([]);
    });

    it('shows the last week of a finished challenge, still open', async () => {
      // Over since midnight there, its last week open until 7:00, an hour after NOW.
      const over = {
        ...finished,
        timezone: 'Pacific/Pago_Pago',
        starts_at: '2026-10-23T11:00:00Z',
        ends_at: '2026-11-20T11:00:00Z',
      };
      mine(() => page([over]));
      details([over]);
      renderForm();
      await pick('CrossFit');
      typeStart('2026-11-19', '07:30');
      await waitFor(() => expect(weeks()[0]).toMatch(/^Semaine du 13 nov\./));
      await waitFor(() => expect(choices(over.title)).toHaveLength(2));
    });

    it('sums up the exercises of each WOD, nothing after the name of one without (SC-WEB-456)', async () => {
      const run = { code: 'run', unit: 'meters', quantity: { men: 5000 } };
      server.use(
        http.get('*/api/v1/challenges/:challengeId/wods', () =>
          HttpResponse.json({
            wods: [
              { ...wods[0], parts: [{ exercises: [run] }] },
              { ...wods[0], id: 'cindy', title: 'Cindy', parts: [] },
            ],
          }),
        ),
      );
      mine(() => page([crossfit]));
      details([crossfit]);
      renderForm({ now: SUNDAY });
      await pick('CrossFit');
      typeStart('2026-11-15', '11:00');
      await waitFor(() => expect(choices(crossfit.title)).toHaveLength(2));
      expect(choices(crossfit.title).map((text) => text?.replace(/[\u00a0\u202f]/g, ' '))).toEqual([
        'Tabata du dimanche 15 nov. · 5 000 m Run',
        'Cindy',
      ]);
    });

    it('offers the WODs of the week of each challenge, none checked at first', async () => {
      mine(() => page([crossfit, tokyo]));
      details([crossfit, tokyo]);
      renderForm({ now: SUNDAY });
      await pick('CrossFit');
      // Sunday in Montréal, already Monday in Tokyo.
      typeStart('2026-11-15', '11:00');
      await waitFor(() => expect(choices(tokyo.title)).toHaveLength(2));
      // Named by its title, else its type and day.
      expect(choices(crossfit.title)).toEqual(['Tabata du dimanche 15 nov.']);
      expect(choices(tokyo.title)).toEqual(['Fran', 'Murph']);
      expect(screen.queryAllByRole('checkbox', { checked: true })).toHaveLength(0);
      expect(screen.getByText(/^Coche les WODs faits pendant cette séance/)).toHaveTextContent(
        'Coche les WODs faits pendant cette séance, autant que tu veux dans chaque défi CrossFit.',
      );
      fireEvent.click(wodBox(crossfit.title, /^Tabata/));
      fireEvent.click(wodBox(tokyo.title, /Fran/));
      expect(wodBox(crossfit.title, /^Tabata/)).toBeChecked();
      expect(wodBox(tokyo.title, /Fran/)).toBeChecked();
      expect(wodBox(tokyo.title, /Murph/)).not.toBeChecked();
      await act(() => i18n.changeLanguage('en'));
      expect(choices(crossfit.title)).toEqual(['Tabata on Sunday, Nov 15']);
      // The level of the result of the WOD checked, under it.
      expect(
        within(screen.getByRole('group', { name: crossfit.title }))
          .getAllByRole('radio')
          .map((level) => level.closest('label')?.textContent),
      ).toEqual(['Rx', 'Scaled']);
      expect(
        screen.getByText(
          'Check the WODs done during this session, as many as you like in each CrossFit challenge.',
        ),
      ).toBeInTheDocument();
      await act(() => i18n.changeLanguage('fr'));
    });

    it('speaks of no attendance in the summary once the WODs show', async () => {
      mine(() => page([crossfit]));
      details([crossfit]);
      renderForm();
      await pick('CrossFit');
      typeStart('2026-11-19', '07:30');
      await screen.findByRole('group', { name: crossfit.title });
      const summary = within(screen.getByRole('region', { name: 'Résumé' }));
      expect(summary.queryByText(/présence/i)).not.toBeInTheDocument();
    });

    it('keeps the WODs checked in the same week only, and for CrossFit only', async () => {
      mine(() => page([crossfit]));
      details([crossfit]);
      renderForm();
      await pick('CrossFit');
      typeStart('2026-11-19', '07:30');
      await screen.findByRole('group', { name: crossfit.title });
      fireEvent.click(wodBox(crossfit.title, /Fran/));
      // Hidden while the date or the hour is typed again, the WOD kept.
      type(startDate(), '');
      expect(screen.queryByRole('region', { name })).not.toBeInTheDocument();
      type(startDate(), '2026-11-19');
      expect(wodBox(crossfit.title, /Fran/)).toBeChecked();
      type(startHour(), '');
      expect(screen.queryByRole('region', { name })).not.toBeInTheDocument();
      type(startHour(), '18');
      expect(wodBox(crossfit.title, /Fran/)).toBeChecked();
      // As many as wanted in a challenge, later than the session too.
      fireEvent.click(wodBox(crossfit.title, /Murph/));
      expect(wodBox(crossfit.title, /Fran/)).toBeChecked();
      expect(wodBox(crossfit.title, /Murph/)).toBeChecked();
      // Typed again in another week, then back: none checked left.
      type(startHour(), '');
      typeStart('2026-11-12', '18:30');
      typeStart('2026-11-19', '18:30');
      expect(wodBox(crossfit.title, /Fran/)).not.toBeChecked();
      expect(wodBox(crossfit.title, /Murph/)).not.toBeChecked();
      fireEvent.click(wodBox(crossfit.title, /Fran/));
      await pick('Yoga');
      await pick('CrossFit');
      expect(wodBox(crossfit.title, /Fran/)).not.toBeChecked();
    });

    describe('the WODs already carried', () => {
      /**
       * My sessions of the week, each carrying a WOD of a challenge by its
       * result, one a page (its index the cursor); the bounds asked kept.
       */
      function carrying(...carried: [startedAt: string, challengeId: string, wodId: string][]) {
        const asked: URLSearchParams[] = [];
        const items = carried.map(([started_at, challenge_id, wod_id], index) => {
          const wod = { challenge_id, wod_id, wod_title: null, day: '2026-11-16', rx: false };
          return {
            ...{ id: `session-${index}`, sport_code: 'crossfit', sport_label: null, started_at },
            ...{ duration_seconds: 3600, distance_meters: null, elevation_gain_meters: null },
            ...{ source: 'manual' as const, speed_mps: null, pace_seconds_per_km: null },
            ...{ contributions: [], locked: false },
            wod_results: [
              {
                ...{ ...wod, format: 'for_time' as const, variant: null },
                ...{ scoring: 'time' as const, time_seconds: 425, rounds: null, reps: null },
                ...{ duration_seconds: null, max_value: null, max_unit: null, set_times: null },
              },
            ],
          };
        });
        server.use(
          http.get('*/api/v1/me/activities', ({ request }) => {
            const params = new URL(request.url).searchParams;
            asked.push(params);
            const index = Number(params.get('cursor') ?? 0);
            return HttpResponse.json<ActivityPage>({
              items: items.slice(index, index + 1),
              next_cursor: index + 1 < items.length ? String(index + 1) : null,
            });
          }),
        );
        return asked;
      }

      it('closes a WOD carried by a session of the second page', async () => {
        carrying(
          ['2026-11-16T23:00:00Z', crossfit.id, 'run'],
          ['2026-11-17T23:00:00Z', tokyo.id, 'fran'],
        );
        mine(() => page([tokyo]));
        details([tokyo]);
        renderForm();
        await pick('CrossFit');
        typeStart('2026-11-19', '07:30');
        await waitFor(() => expect(choices(tokyo.title)).toEqual(['Murph']));
      });

      it('retries the sessions of the week that failed, then offers the WODs', async () => {
        let answer = () => failure(500);
        server.use(http.get('*/api/v1/me/activities', () => answer()));
        mine(() => page([crossfit]));
        details([crossfit]);
        renderForm();
        await pick('CrossFit');
        typeStart('2026-11-19', '07:30');
        const retry = await screen.findByRole('button', { name: 'Réessayer' });
        expect(screen.getByText(/^Le service est momentanément indisponible/)).toBeInTheDocument();
        expect(screen.queryByRole('group', { name: crossfit.title })).not.toBeInTheDocument();
        answer = () => HttpResponse.json<ActivityPage>({ items: [], next_cursor: null });
        fireEvent.click(retry);
        await waitFor(() => expect(choices(crossfit.title)).toHaveLength(2));
      });

      it('closes a WOD carried by a session of another day, and says which one', async () => {
        // Tuesday 18:00 in Montréal, Wednesday 8:00 in Tokyo, where it is read.
        const asked = carrying(['2026-11-17T23:00:00Z', tokyo.id, 'fran']);
        mine(() => page([tokyo]));
        details([tokyo]);
        renderForm();
        await pick('CrossFit');
        typeStart('2026-11-19', '07:30');
        await waitFor(() => expect(choices(tokyo.title)).toEqual(['Murph']));
        // Not a box: its name, then its session, a group named by the WOD.
        expect(screen.queryByRole('checkbox', { name: /Fran/ })).not.toBeInTheDocument();
        expect(screen.getByRole('group', { name: 'Fran' }).textContent).toBe(
          'Fran · déjà saisi dans ta séance du mercredi 18 nov., 8:00',
        );
        const week = mockChallengeDetail(tokyo).weeks.find(({ number }) => number === 3);
        expect(asked[0]?.get('from')).toBe(week?.starts_at);
        expect(asked[0]?.get('to')).toBe(week?.ends_at);
      });

      it('still offers the WODs to a second session of the day', async () => {
        // Thursday 7:00 in Montréal, already 21:00 in Tokyo.
        carrying(['2026-11-19T12:00:00Z', crossfit.id, 'fran']);
        mine(() => page([crossfit, tokyo]));
        details([crossfit, tokyo]);
        renderForm();
        await pick('CrossFit');
        // Thursday 18:30 in Montréal, Friday in Tokyo.
        typeStart('2026-11-19', '18:30');
        // Only the WOD the other session carries is closed.
        await waitFor(() => expect(choices(crossfit.title)).toEqual(['Murph']));
        expect(choices(tokyo.title)).toEqual(['Fran', 'Murph']);
        // None checked: none sent.
        const sent = recordWith(() => recorded());
        type(minutes(), '45');
        fireEvent.click(save());
        await waitFor(() => expect(sent).toHaveLength(1));
        expect(sent[0]?.body).not.toHaveProperty('wod_results');
      });
    });

    describe('the WOD chosen', () => {
      // Fran as a Tabata: its result, a total of reps.
      const tabata = { format: 'tabata', variant: 'total', scoring: 'reps' };
      const typedFran = { ...wod, ...tabata, duration_seconds: null, time_cap_seconds: null };
      const chooseFran = async () => {
        listWods.mockImplementation(() => HttpResponse.json({ wods: [typedFran, wods[2]] }));
        mine(() => page([crossfit]));
        details([crossfit]);
        renderForm();
        await pick('CrossFit');
        typeStart('2026-11-19', '07:30');
        fireEvent.click(await screen.findByRole('checkbox', { name: /Fran/ }));
      };
      const total = () => screen.getByRole('textbox', { name: 'Total des 8 intervalles' });
      const level = (name: string) =>
        within(screen.getByRole('group', { name: 'Rx ou Scaled' })).getByRole('radio', { name });

      describe('its exercises (SC-WEB-470)', () => {
        // Box jumps 24/20 in, 20/16 in in Scaled; Burpees, no scaled version.
        const exercises = [
          {
            name: 'Box jumps',
            unit: 'reps',
            quantity: { men: 10 },
            height: { men: 24, women: 20, unit: 'in' },
            scaled: { height: { men: 20, women: 16, unit: 'in' } },
          },
          { name: 'Burpees', unit: 'reps', quantity: { men: 15, women: 12 } },
        ];
        // The line of `name` in the exercises of the WOD, not in its summary.
        const line = (name: string) =>
          screen
            .getAllByRole('listitem')
            .map((item) => item.textContent)
            .filter((text) => text.includes(name))
            .at(-1);
        async function chooseWith(division: 'men' | 'women' | null) {
          server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, division })));
          listWods.mockImplementation(() =>
            HttpResponse.json({ wods: [{ ...typedFran, parts: [{ exercises }] }, wods[2]] }),
          );
          mine(() => page([crossfit]));
          details([crossfit]);
          renderForm();
          await pick('CrossFit');
          typeStart('2026-11-19', '07:30');
          fireEvent.click(await screen.findByRole('checkbox', { name: /Fran/ }));
        }

        it("shows a woman's values, Scaled at first, Rx once chosen, the result kept", async () => {
          await chooseWith('women');
          expect(screen.getByText("Valeurs femmes, d'après ton profil.")).toBeVisible();
          expect(line('Box jumps')).toBe('10 Box jumps · 16\u00a0in');
          // Its scaled version is the list itself: no box under it.
          expect(screen.queryByText('Version assouplie (Scaled)')).not.toBeInTheDocument();
          type(total(), '124');
          fireEvent.click(level('Rx'));
          expect(line('Box jumps')).toBe('10 Box jumps · 20\u00a0in');
          // Without a scaled version, the same in both.
          expect(line('Burpees')).toBe('12 Burpees');
          fireEvent.click(level('Scaled'));
          expect(line('Burpees')).toBe('12 Burpees');
          expect(total()).toHaveValue('124');
        });

        it("shows a man's values", async () => {
          await chooseWith('men');
          expect(screen.getByText("Valeurs hommes, d'après ton profil.")).toBeVisible();
          fireEvent.click(level('Rx'));
          expect(line('Box jumps')).toBe('10 Box jumps · 24\u00a0in');
          expect(line('Burpees')).toBe('15 Burpees');
        });

        it('shows both without a division, and says none', async () => {
          await chooseWith(null);
          // Read « hommes 20, femmes 16 in » too.
          expect(line('Box jumps')).toMatch(/^10 Box jumps · 20\/16\u00a0in/);
          expect(line('Burpees')).toMatch(/^15\/12.*Burpees$/);
          expect(screen.queryByText(/d'après ton profil/)).not.toBeInTheDocument();
        });

        it('says no division when the values are the same for all', async () => {
          server.use(
            http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, division: 'women' })),
          );
          listWods.mockImplementation(() =>
            HttpResponse.json({
              wods: [
                {
                  ...typedFran,
                  parts: [
                    { exercises: [{ name: 'Burpees', unit: 'reps', quantity: { men: 15 } }] },
                  ],
                },
                wods[2],
              ],
            }),
          );
          mine(() => page([crossfit]));
          details([crossfit]);
          renderForm();
          await pick('CrossFit');
          typeStart('2026-11-19', '07:30');
          fireEvent.click(await screen.findByRole('checkbox', { name: /Fran/ }));
          expect(line('Burpees')).toBe('15 Burpees');
          expect(screen.queryByText(/d'après ton profil/)).not.toBeInTheDocument();
        });
      });

      it('keeps its result while the day is typed again at the keyboard, in the same week', async () => {
        await chooseFran();
        type(total(), '124');
        fireEvent.click(level('Rx'));
        // 19 typed again as 18 goes through the 1st, in another week.
        const retype = (day: string) => fireEvent.change(startDate(), { target: { value: day } });
        fireEvent.keyDown(startDate(), { key: '1' });
        retype('2026-11-01');
        retype('2026-11-18');
        fireEvent.blur(startDate());
        expect(wodBox(crossfit.title, /Fran/)).toBeChecked();
        expect(total()).toHaveValue('124');
        expect(level('Rx')).toBeChecked();
        // Left in another week, then back: none checked left.
        fireEvent.keyDown(startDate(), { key: '2' });
        retype('2026-11-12');
        expect(total()).toHaveValue('124');
        fireEvent.blur(startDate());
        expect(screen.queryByRole('checkbox', { name: /Fran/ })).not.toBeInTheDocument();
        type(startDate(), '2026-11-19');
        expect(await screen.findByRole('checkbox', { name: /Fran/ })).not.toBeChecked();
        // Typed, then picked in the calendar: followed at once.
        fireEvent.click(wodBox(crossfit.title, /Fran/));
        fireEvent.keyDown(startDate(), { key: '1' });
        fireEvent.pointerDown(startDate());
        retype('2026-11-12');
        expect(screen.queryByRole('checkbox', { name: /Fran/ })).not.toBeInTheDocument();
      });

      it('sends no result when Enter sends a day typed in another week', async () => {
        await chooseFran();
        const sent = recordWith(() => recorded());
        type(minutes(), '45');
        type(total(), '124');
        fireEvent.keyDown(startDate(), { key: '1' });
        fireEvent.change(startDate(), { target: { value: '2026-11-12' } });
        // Enter lets the WODs follow the day before the form is sent.
        fireEvent.keyDown(startDate(), { key: 'Enter' });
        fireEvent.submit(startDate());
        await waitFor(() => expect(sent).toHaveLength(1));
        expect(sent[0]?.body.started_at).toMatch(/^2026-11-12/);
        expect(sent[0]?.body.wod_results).toBeUndefined();
      });

      it('leaves out a WOD no longer offered once the program reloads', async () => {
        const queryClient = createTestQueryClient();
        listWods.mockImplementation(() => HttpResponse.json({ wods: [typedFran, wods[2]] }));
        mine(() => page([crossfit]));
        details([crossfit]);
        renderForm({ queryClient });
        await pick('CrossFit');
        typeStart('2026-11-19', '07:30');
        type(minutes(), '45');
        fireEvent.click(await screen.findByRole('checkbox', { name: /Fran/ }));
        type(total(), '100');
        listWods.mockImplementation(() => HttpResponse.json({ wods: [wods[2]] }));
        await refreshAll(queryClient);
        expect(screen.getByRole('region', { name: 'Résumé' })).not.toHaveTextContent('Fran');
        expect(screen.queryByRole('checkbox', { name: /Fran/ })).not.toBeInTheDocument();
        expect(wodBox(crossfit.title, /Murph/)).not.toBeChecked();
        const sent = recordWith(() => recorded());
        fireEvent.click(save());
        await waitFor(() => expect(sent).toHaveLength(1));
        expect(sent[0]?.body.wod_results).toBeUndefined();
      });

      describe('sent again after an attempt that got no clear answer', () => {
        /**
         * The first attempt fails as if unanswered; the next ones get back
         * the entry as sent, the result never shown: with 200, the one
         * recorded at the first attempt, with 201, recorded only now.
         */
        function echoedAfterNoAnswer(status = 200) {
          const sent = recordWith(() => {
            const last = sent.at(-1)?.body;
            if (sent.length === 1 || !last) return HttpResponse.error();
            return HttpResponse.json<Activity>(
              {
                sport_code: last.sport_code,
                started_at: last.started_at,
                duration_seconds: last.duration_seconds,
                id: '00000000-0000-4000-8000-0000000000a1',
                sport_label: null,
                distance_meters: null,
                elevation_gain_meters: null,
                source: 'manual',
                speed_mps: null,
                pace_seconds_per_km: null,
                contributions: [],
                locked: false,
              },
              { status },
            );
          });
          const patched: ActivityCreate[] = [];
          server.use(
            http.patch('*/api/v1/activities/:activityId', async ({ request }) => {
              patched.push((await request.json()) as ActivityCreate);
              return recorded();
            }),
          );
          return { sent, patched };
        }

        it('sends no change when the same entry comes again, its result included', async () => {
          await chooseFran();
          const { sent, patched } = echoedAfterNoAnswer();
          type(minutes(), '45');
          type(total(), '100');
          fireEvent.click(save());
          await screen.findByRole('alert');
          fireEvent.click(save());

          expect(await screen.findByText('Activité enregistrée.')).toBeInTheDocument();
          expect(sent.map(({ key }) => key)).toEqual([KEY, KEY]);
          expect(patched).toHaveLength(0);
        });

        it('tries the change of the result again when it fails, without speaking of other values', async () => {
          await chooseFran();
          const { patched } = echoedAfterNoAnswer();
          server.use(
            http.patch(
              '*/api/v1/activities/:activityId',
              () =>
                HttpResponse.json(
                  { error: { code: 'internal_error', message: 'Boom' } },
                  { status: 500 },
                ),
              { once: true },
            ),
          );
          type(minutes(), '45');
          type(total(), '100');
          fireEvent.click(save());
          await screen.findByRole('alert');
          type(total(), '90');
          fireEvent.click(save());
          await screen.findByText(/momentanément indisponible/);
          expect(screen.queryByText(/avec d'autres valeurs/)).not.toBeInTheDocument();

          fireEvent.click(save());
          expect(await screen.findByText('Activité enregistrée.')).toBeInTheDocument();
          expect(patched).toHaveLength(1);
          expect(patched[0]?.wod_results).toEqual([{ wod_id: 'fran', rx: false, reps: 90 }]);
        });

        it('sends the first result by a change once the change to another got no clear answer', async () => {
          await chooseFran();
          const { patched } = echoedAfterNoAnswer();
          server.use(
            http.patch('*/api/v1/activities/:activityId', () => HttpResponse.error(), {
              once: true,
            }),
          );
          type(minutes(), '45');
          for (const reps of ['100', '90']) {
            type(total(), reps);
            fireEvent.click(save());
            await waitFor(() => expect(save()).toBeEnabled());
            await screen.findByRole('alert');
          }
          type(total(), '100');
          fireEvent.click(save());

          expect(await screen.findByText('Activité enregistrée.')).toBeInTheDocument();
          expect(patched).toHaveLength(1);
          expect(patched[0]?.wod_results).toEqual([{ wod_id: 'fran', rx: false, reps: 100 }]);
        });

        it('sends the result by a change, the entry otherwise the same', async () => {
          await chooseFran();
          const { sent, patched } = echoedAfterNoAnswer();
          type(minutes(), '45');
          type(total(), '90');
          fireEvent.click(save());
          await screen.findByRole('alert');
          type(total(), '100');
          fireEvent.click(save());

          expect(await screen.findByText('Activité enregistrée.')).toBeInTheDocument();
          expect(sent.map(({ key }) => key)).toEqual([KEY, KEY]);
          expect(patched).toHaveLength(1);
          expect(patched[0]?.wod_results).toEqual([{ wod_id: 'fran', rx: false, reps: 100 }]);
        });

        it('sends no change when only this attempt recorded them', async () => {
          await chooseFran();
          const { patched } = echoedAfterNoAnswer(201);
          type(minutes(), '45');
          type(total(), '100');
          fireEvent.click(save());
          await screen.findByRole('alert');
          fireEvent.click(save());

          expect(await screen.findByText('Activité enregistrée.')).toBeInTheDocument();
          expect(patched).toHaveLength(0);
        });

        it('removes by a change the result sent before, none sent again', async () => {
          await chooseFran();
          const { patched } = echoedAfterNoAnswer();
          type(minutes(), '45');
          type(total(), '100');
          fireEvent.click(save());
          await screen.findByRole('alert');
          fireEvent.click(wodBox(crossfit.title, /Fran/));
          fireEvent.click(save());

          expect(await screen.findByText('Activité enregistrée.')).toBeInTheDocument();
          expect(patched).toHaveLength(1);
          expect(patched[0]).not.toHaveProperty('wod_results');
        });
      });

      it('sums up the WOD chosen', async () => {
        await chooseFran();
        const summary = screen.getByRole('region', { name: 'Résumé' });
        const paceNote = /^L'allure et la vitesse sont calculées/;
        type(total(), '100');
        expect(within(summary).getByRole('heading', { level: 3 })).toHaveTextContent('Fran');
        // A WOD checked: no note under it.
        expect(within(summary).queryByText(paceNote)).not.toBeInTheDocument();
        // Unchecked: the note of the pace.
        fireEvent.click(wodBox(crossfit.title, /Fran/));
        expect(within(summary).queryByRole('heading', { level: 3 })).not.toBeInTheDocument();
        expect(within(summary).getByText(paceNote)).toBeInTheDocument();
      });

      it.each([
        ['wod_already_entered', 422, 'Tu as déjà saisi ce WOD dans une autre activité'],
        ['wod_other_week', 422, 'Le WOD de cette activité est dans une autre semaine'],
        ['wod_part_unavailable', 422, "Le WOD de cette activité n'est plus disponible"],
      ])('says %s in « Scores de WOD », where the focus goes', async (code, status, text) => {
        await chooseFran();
        refuse(code, status);
        type(minutes(), '45');
        type(total(), '100');
        fireEvent.click(save());
        const section = within(screen.getByRole('region', { name }));
        const alert = await section.findByRole('alert');
        expect(alert).toHaveTextContent(text);
        await waitFor(() => expect(alert).toHaveFocus());
        // Said once, not above the button too.
        expect(screen.getAllByRole('alert')).toHaveLength(1);
        // Gone once the entry changes.
        type(startMinute(), '45');
        expect(section.queryByRole('alert')).not.toBeInTheDocument();
      });

      it('says a refusal of the WOD in English', async () => {
        await chooseFran();
        refuse('wod_other_week');
        type(minutes(), '45');
        type(total(), '100');
        fireEvent.click(save());
        await screen.findByRole('alert');
        await act(() => i18n.changeLanguage('en'));
        expect(within(screen.getByRole('region', { name })).getByRole('alert')).toHaveTextContent(
          "This activity's WOD is in a different week from its start date. Check the date.",
        );
        await act(() => i18n.changeLanguage('fr'));
      });

      it('asks for a result of each WOD checked, or to uncheck it', async () => {
        await chooseFran();
        fireEvent.click(wodBox(crossfit.title, /Murph/));
        const sent = recordWith(() => recorded());
        type(minutes(), '45');
        // Murph's result only: Fran still asks for one.
        const murph = wodBox(crossfit.title, /Murph/).closest('label')?.parentElement;
        if (!murph) throw new Error('No Murph');
        type(within(murph).getByRole('textbox', { name: 'Total des 8 intervalles' }), '90');
        fireEvent.click(save());
        // The first WOD checked takes the focus; said once, for the challenge.
        await waitFor(() => expect(wodBox(crossfit.title, /Fran/)).toHaveFocus());
        expect(screen.getByRole('group', { name: crossfit.title })).toHaveAccessibleDescription(
          'Saisis le résultat de chaque WOD coché, ou décoche-le.',
        );
        expect(screen.getAllByText(/^Saisis le résultat/)).toHaveLength(1);
        await act(() => i18n.changeLanguage('en'));
        expect(
          screen.getByText('Enter the result of each checked WOD, or uncheck it.'),
        ).toBeInTheDocument();
        await act(() => i18n.changeLanguage('fr'));
        expect(sent).toHaveLength(0);
        fireEvent.click(wodBox(crossfit.title, /Fran/));
        fireEvent.click(wodBox(crossfit.title, /Murph/));
        fireEvent.click(save());
        await waitFor(() => expect(sent).toHaveLength(1));
        expect(sent[0]?.body).not.toHaveProperty('wod_results');
      });

      describe('several WODs checked in a challenge', () => {
        /** The result field of the WOD named `label`, under its box. */
        const totalOf = (label: RegExp) => {
          const frame = wodBox(crossfit.title, label).closest('label')?.parentElement;
          if (!frame) throw new Error(`No WOD ${String(label)}`);
          return within(frame).getByRole('textbox', { name: 'Total des 8 intervalles' });
        };
        /** Fran, Grace the same Monday, then Murph on Sunday, each a Tabata. */
        const checkWods = async () => {
          const grace = { ...typedFran, id: 'grace', title: 'Grace' };
          const murph = { ...typedFran, id: 'last', day: '2026-11-22', title: 'Murph' };
          listWods.mockImplementation(() => HttpResponse.json({ wods: [typedFran, grace, murph] }));
          mine(() => page([crossfit]));
          details([crossfit]);
          renderForm();
          await pick('CrossFit');
          typeStart('2026-11-19', '07:30');
          type(minutes(), '45');
          await screen.findByRole('checkbox', { name: /Fran/ });
        };

        it('sends a result for each of two WODs of the same day', async () => {
          await checkWods();
          const sent = recordWith(() => recorded());
          fireEvent.click(wodBox(crossfit.title, /Grace/));
          fireEvent.click(wodBox(crossfit.title, /Fran/));
          type(totalOf(/Grace/), '90');
          type(totalOf(/Fran/), '100');
          const summary = within(screen.getByRole('region', { name: 'Résumé' }));
          expect(
            summary.getAllByRole('heading', { level: 3 }).map((title) => title.textContent),
          ).toEqual(['Fran', 'Grace']);
          fireEvent.click(save());
          await waitFor(() => expect(sent).toHaveLength(1));
          // In the order of the program.
          expect(sent[0]?.body.wod_results).toEqual([
            { wod_id: 'fran', rx: false, reps: 100 },
            { wod_id: 'grace', rx: false, reps: 90 },
          ]);
        });

        it('sends the WODs of two days of its week, not one unchecked', async () => {
          await checkWods();
          const sent = recordWith(() => recorded());
          fireEvent.click(wodBox(crossfit.title, /Murph/));
          fireEvent.click(wodBox(crossfit.title, /Fran/));
          fireEvent.click(wodBox(crossfit.title, /Grace/));
          type(totalOf(/Murph/), '80');
          type(totalOf(/Fran/), '100');
          type(totalOf(/Grace/), '90');
          // Unchecked, its field goes, and what it held.
          fireEvent.click(wodBox(crossfit.title, /Grace/));
          expect(screen.getAllByRole('textbox', { name: 'Total des 8 intervalles' })).toHaveLength(
            2,
          );
          fireEvent.click(save());
          await waitFor(() => expect(sent).toHaveLength(1));
          expect(sent[0]?.body.wod_results).toEqual([
            { wod_id: 'fran', rx: false, reps: 100 },
            { wod_id: 'last', rx: false, reps: 80 },
          ]);
        });
      });
    });

    describe('the result of a typed WOD', () => {
      const typed = { duration_seconds: null, time_cap_seconds: null, variant: null, parts: [] };
      const amrap = { ...typed, format: 'amrap', scoring: 'rounds_reps', duration_seconds: 1200 };
      const emom = { ...typed, format: 'emom', duration_seconds: 720 };
      const deathBy = { ...emom, variant: 'death_by', scoring: 'rounds_reps' };
      const tabata = { ...typed, format: 'tabata', variant: 'total', scoring: 'reps' };
      const maxReps = { ...emom, variant: 'max_reps', scoring: 'reps' };
      const lowest = { ...tabata, variant: 'lowest_interval' };
      const chooseTyped = async (format: object) => {
        const card = { coach_note: 'Rythme régulier' };
        listWods.mockImplementation(() =>
          HttpResponse.json({ wods: [{ ...wod, ...format, ...card }] }),
        );
        mine(() => page([crossfit]));
        details([crossfit]);
        renderForm();
        await pick('CrossFit');
        typeStart('2026-11-19', '07:30');
        fireEvent.click(await screen.findByRole('checkbox', { name: /Fran/ }));
        type(minutes(), '45');
      };
      const field = (name: string) => screen.getByRole('textbox', { name });
      const level = (name: string) =>
        within(screen.getByRole('group', { name: 'Rx ou Scaled' })).getByRole('radio', { name });

      // The fields' labels, separated by « | ».
      it.each([
        [amrap, 'AMRAP 20 min', /^Le plus de tours/, 'Tours|Reps du tour entamé'],
        [deathBy, 'EMOM 12 min|Death by', /^Minute 1/, 'Minutes réussies|Reps de la minute ratée'],
        [maxReps, 'EMOM 12 min|Max reps', /second mouvement jusqu/, 'Reps du second mouvement'],
        [
          tabata,
          'Tabata|Total · 8 × 20 s / 10 s',
          /sur les 8 intervalles/,
          'Total des 8 intervalles',
        ],
        [
          lowest,
          'Tabata|Pire intervalle · 8 × 20 s / 10 s',
          /plus petite série\. Le/,
          'Ta plus petite série',
        ],
      ])('shows its card, text and fields (%#)', async (format, label, text, labels) => {
        await chooseTyped(format);
        // Its type, then what sets it, as the card of the program.
        label.split('|').forEach((line) => expect(screen.getByText(line)).toBeInTheDocument());
        expect(screen.getByText(text)).toBeInTheDocument();
        // Its coach note.
        expect(screen.getByText('Rythme régulier')).toBeInTheDocument();
        labels.split('|').forEach((name) => expect(field(name)).toBeInTheDocument());
        expect(level('Scaled')).toBeChecked();
      });

      it.each([
        [amrap, { Tours: '5', 'Reps du tour entamé': '25' }, { rounds: 5, reps: 25 }],
        [
          deathBy,
          { 'Minutes réussies': '12', 'Reps de la minute ratée': '4' },
          { rounds: 12, reps: 4 },
        ],
        [tabata, { 'Total des 8 intervalles': '86' }, { reps: 86 }],
      ])('sends its result (%#)', async (format, typedValues, result) => {
        await chooseTyped(format);
        const sent = recordWith(() => recorded());
        Object.entries(typedValues).forEach(([name, value]) => type(field(name), value));
        fireEvent.click(level('Rx'));
        fireEvent.click(save());
        await waitFor(() => expect(sent).toHaveLength(1));
        expect(sent[0]?.body.wod_results).toEqual([{ wod_id: 'fran', rx: true, ...result }]);
      });

      describe('the hints to count the reps (SC-WEB-472)', () => {
        // The AMRAP of Tuesday: 8/6 ring rows, 8 dumbbell bench press, 10 cal air bike.
        const tuesday = [
          { name: 'Ring rows', unit: 'reps', quantity: { men: 8, women: 6 } },
          { code: 'dumbbell_bench_press', unit: 'reps', quantity: { men: 8 } },
          { code: 'air_bike', unit: 'calories', quantity: { men: 10 } },
        ];
        const run = { code: 'run', unit: 'meters', quantity: { men: 1000 } };
        const capped = { ...typed, format: 'for_time', scoring: 'time', time_cap_seconds: 1500 };

        it.each([
          ['women', 'Un tour fait 24 reps, les calories comptées comme des reps.'],
          ['men', 'Un tour fait 26 reps, les calories comptées comme des reps.'],
        ])('says the reps of a round of the AMRAP of Tuesday (%s)', async (division, hint) => {
          server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, division })));
          await chooseTyped({ ...amrap, parts: [{ exercises: tuesday }] });
          expect(screen.getByText(hint)).toBeVisible();
          expect(field('Tours')).toHaveAccessibleDescription(hint);
        });

        it('says the part counted, and no round with metres', async () => {
          const boxJumps = { code: 'box_jump', unit: 'reps', quantity: { men: 20 } };
          await chooseTyped({ ...amrap, parts: [{ exercises: [run] }, { exercises: [boxJumps] }] });
          expect(
            screen.getByText('Compte les tours de la partie 2 seulement. Un tour fait 20 reps.'),
          ).toBeVisible();
        });

        it('gives no misleading total of an AMRAP with metres', async () => {
          await chooseTyped({ ...amrap, parts: [{ exercises: [...tuesday, run] }] });
          expect(screen.queryByText(/Un tour fait/)).not.toBeInTheDocument();
        });

        it('gives no misleading total of a For Time with metres', async () => {
          await chooseTyped({ ...capped, parts: [{ exercises: [run] }, { exercises: tuesday }] });
          fireEvent.click(screen.getByRole('checkbox', { name: 'Pas fini avant le cap' }));
          expect(field('Reps faites au cap')).toBeInTheDocument();
        });

        it('says the reps of a whole For Time not finished', async () => {
          await chooseTyped({ ...capped, parts: [{ rounds: 4, exercises: tuesday }] });
          fireEvent.click(screen.getByRole('checkbox', { name: 'Pas fini avant le cap' }));
          expect(field('Reps faites au cap (sur 96)')).toBeInTheDocument();
        });

        it('takes the reps only of an AMRAP at the max of reps, with 0 round', async () => {
          const muscleUps = { code: 'bar_muscle_up', unit: 'reps' };
          await chooseTyped({
            ...amrap,
            duration_seconds: 480,
            parts: [{ exercises: [muscleUps] }],
          });
          expect(screen.queryByRole('textbox', { name: 'Tours' })).not.toBeInTheDocument();
          const sent = recordWith(() => recorded());
          type(field('Reps'), '37');
          fireEvent.click(save());
          await waitFor(() => expect(sent).toHaveLength(1));
          expect(sent[0]?.body.wod_results).toEqual([
            { wod_id: 'fran', rx: false, rounds: 0, reps: 37 },
          ]);
        });
      });

      it("shows a Max's sets with the reps of the division, its exercise as written (SC-WEB-470)", async () => {
        const scaled = { quantity: { men: 4 } };
        const parts = [
          {
            rounds: 4,
            exercises: [
              { name: 'Back squat', unit: 'reps', quantity: { men: 8, women: 6 }, scaled },
            ],
          },
        ];
        await chooseTyped({ ...typed, format: 'max', scoring: 'max', max_unit: 'kg', parts });
        // mockMe is a woman; a Max has no Scaled (Q-T).
        expect(screen.getByText('4 séries de 6 reps')).toBeVisible();
        expect(screen.getByText("Valeurs femmes, d'après ton profil.")).toBeVisible();
      });

      it('takes the value of a Max in its unit, without Rx or Scaled', async () => {
        await chooseTyped({ ...typed, format: 'max', scoring: 'max', max_unit: 'kg' });
        expect(screen.queryByRole('group', { name: 'Rx ou Scaled' })).not.toBeInTheDocument();
        const sent = recordWith(() => recorded());
        type(field('Valeur (kg)'), '112,3');
        fireEvent.click(save());
        expect(
          await screen.findByText('Indique une charge de 0,5 à 1 000, au 0,5 près.'),
        ).toBeInTheDocument();
        type(field('Valeur (kg)'), '112,5');
        fireEvent.click(save());
        await waitFor(() => expect(sent).toHaveLength(1));
        expect(sent[0]?.body.wod_results).toEqual([{ wod_id: 'fran', max_value: 112.5 }]);
      });

      it('marks the result field the server refuses, which takes the focus', async () => {
        await chooseTyped(amrap);
        refuse('validation_failed', 400, { fields: 'wod_results.0.reps' });
        type(field('Tours'), '5');
        type(field('Reps du tour entamé'), '25');
        fireEvent.click(save());
        await waitFor(() => expect(field('Reps du tour entamé')).toHaveFocus());
        expect(field('Reps du tour entamé')).toBeInvalid();
        expect(field('Reps du tour entamé')).toHaveAccessibleDescription(
          'Valeur refusée. Vérifie-la.',
        );
        expect(field('Tours')).toBeValid();
        expect(screen.getByText(/Certaines informations sont invalides/)).toBeInTheDocument();
      });

      it.each([
        [amrap, 'wod_results.0.rounds', { Tours: '5', 'Reps du tour entamé': '25' }, 'Tours'],
        [amrap, 'wod_results.0', { Tours: '5', 'Reps du tour entamé': '25' }, 'Tours'],
        [
          tabata,
          'wod_results.0.reps',
          { 'Total des 8 intervalles': '86' },
          'Total des 8 intervalles',
        ],
        [tabata, 'wod_results.0', { 'Total des 8 intervalles': '86' }, 'Total des 8 intervalles'],
      ])(
        'marks the field matching the scoring of a refused result (%#)',
        async (format, serverField, typedValues, focusedLabel) => {
          await chooseTyped(format);
          refuse('validation_failed', 400, { fields: serverField });
          Object.entries(typedValues).forEach(([name, value]) => type(field(name), value));
          fireEvent.click(save());
          await waitFor(() => expect(field(focusedLabel)).toHaveFocus());
          expect(field(focusedLabel)).toHaveAccessibleDescription('Valeur refusée. Vérifie-la.');
        },
      );

      describe('in time', () => {
        const forTime = { ...typed, format: 'for_time', scoring: 'time', time_cap_seconds: 600 };
        const cumulative = { ...emom, variant: 'cumulative_time', scoring: 'time' };
        const notFinished = () => screen.queryByRole('checkbox', { name: 'Pas fini avant le cap' });
        const typeTime = (minutesValue: string, secondsValue: string, kind = 'Temps') => {
          type(field(`${kind} : minutes`), minutesValue);
          type(field(`${kind} : secondes`), secondsValue);
        };

        it.each([
          ['9', '59', { time_seconds: 599 }],
          // Equal to the time cap, the WOD is finished.
          ['10', '0', { time_seconds: 600 }],
        ])('sends a For Time finished in %s:%s', async (minutesValue, secondsValue, result) => {
          await chooseTyped(forTime);
          const sent = recordWith(() => recorded());
          expect(screen.getByText('Time cap 10 min')).toBeInTheDocument();
          typeTime(minutesValue, secondsValue);
          fireEvent.click(save());
          await waitFor(() => expect(sent).toHaveLength(1));
          expect(sent[0]?.body.wod_results).toEqual([{ wod_id: 'fran', rx: false, ...result }]);
        });

        it('sends the reps done of a For Time not finished, in place of its time', async () => {
          await chooseTyped(forTime);
          const sent = recordWith(() => recorded());
          expect(notFinished()).toHaveAccessibleDescription(/^Time cap 10\smin$/);
          fireEvent.click(notFinished() as HTMLElement);
          expect(
            screen.queryByRole('textbox', { name: 'Temps : minutes' }),
          ).not.toBeInTheDocument();
          type(field('Reps faites au cap'), '92');
          fireEvent.click(save());
          await waitFor(() => expect(sent).toHaveLength(1));
          expect(sent[0]?.body.wod_results).toEqual([{ wod_id: 'fran', rx: false, reps: 92 }]);
        });

        it('brings the time back, without the reps, once « not finished » is unchecked', async () => {
          await chooseTyped(forTime);
          const sent = recordWith(() => recorded());
          fireEvent.click(notFinished() as HTMLElement);
          type(field('Reps faites au cap'), '92');
          fireEvent.click(notFinished() as HTMLElement);
          expect(
            screen.queryByRole('textbox', { name: 'Reps faites au cap' }),
          ).not.toBeInTheDocument();
          typeTime('9', '30');
          fireEvent.click(save());
          await waitFor(() => expect(sent).toHaveLength(1));
          expect(sent[0]?.body.wod_results).toEqual([
            { wod_id: 'fran', rx: false, time_seconds: 570 },
          ]);
        });

        it.each(['wod_results.0.time_seconds', 'wod_results.0'])(
          'marks the minutes of a time refused on %s, which take the focus',
          async (serverField) => {
            await chooseTyped(forTime);
            refuse('validation_failed', 400, { fields: serverField });
            typeTime('9', '30');
            fireEvent.click(save());
            await waitFor(() => expect(field('Temps : minutes')).toHaveFocus());
            expect(field('Temps : minutes')).toHaveAccessibleDescription(
              'Valeur refusée. Vérifie-la.',
            );
            expect(screen.getByText(/Certaines informations sont invalides/)).toBeInTheDocument();
          },
        );

        // Sent without a time, the result shows its reps done, whatever field
        // the server names.
        it.each(['wod_results.0.time_seconds', 'wod_results.0.reps', 'wod_results.0'])(
          'marks the reps done at the cap of a For Time not finished, refused on %s',
          async (serverField) => {
            await chooseTyped(forTime);
            refuse('validation_failed', 400, { fields: serverField });
            fireEvent.click(notFinished() as HTMLElement);
            type(field('Reps faites au cap'), '92');
            fireEvent.click(save());
            await waitFor(() => expect(field('Reps faites au cap')).toHaveFocus());
            expect(field('Reps faites au cap')).toHaveAccessibleDescription(
              'Valeur refusée. Vérifie-la.',
            );
          },
        );

        it('shows only the general error when the refused result matches no WOD sent', async () => {
          await chooseTyped(forTime);
          refuse('validation_failed', 400, { fields: 'wod_results.1.time_seconds' });
          typeTime('9', '30');
          fireEvent.click(save());
          expect(
            await screen.findByText(/Certaines informations sont invalides/),
          ).toBeInTheDocument();
          expect(screen.getByRole('alert')).toHaveFocus();
          expect(field('Temps : minutes')).toBeValid();
        });

        it('has no « not finished » box for a For Time without a time cap', async () => {
          await chooseTyped({ ...forTime, time_cap_seconds: null });
          const sent = recordWith(() => recorded());
          expect(notFinished()).not.toBeInTheDocument();
          typeTime('25', '30');
          fireEvent.click(save());
          await waitFor(() => expect(sent).toHaveLength(1));
          expect(sent[0]?.body.wod_results).toEqual([
            { wod_id: 'fran', rx: false, time_seconds: 1530 },
          ]);
        });

        // Only a For Time has a time cap to not finish before.
        it.each([
          ['For Time', forTime, 'Temps', '10', 'Time cap 10 min', 'le time cap', true],
          ['EMOM', cumulative, 'Temps cumulé', '12', 'EMOM 12 min', 'la durée', false],
        ])(
          'refuses a time over the limit of an %s under its field',
          async (_name, format, kind, limitMinutes, pill, text, hasCap) => {
            await chooseTyped(format);
            const sent = recordWith(() => recorded());
            expect(screen.getByText(pill)).toBeInTheDocument();
            if (hasCap) expect(notFinished()).toBeInTheDocument();
            else expect(notFinished()).not.toBeInTheDocument();
            typeTime(limitMinutes, '1', kind);
            fireEvent.click(save());
            await waitFor(() => expect(field(`${kind} : minutes`)).toHaveFocus());
            expect(field(`${kind} : minutes`)).toHaveAccessibleDescription(new RegExp(text));
            expect(sent).toHaveLength(0);
          },
        );
      });

      describe('a time per set (SC-WEB-471)', () => {
        // 5 sets starting every 3 minutes.
        const spaced = {
          ...typed,
          format: 'for_time',
          scoring: 'set_times',
          start_interval_seconds: 180,
          parts: [{ rounds: 5, exercises: [{ name: 'Burpees', unit: 'reps', quantity: 10 }] }],
        };
        const setField = (number: number, part = 'minutes') => field(`Série ${number} : ${part}`);
        const typeSets = (...times: string[]) =>
          times.forEach((time, index) => {
            const [minutesValue = '', secondsValue = ''] = time.split(':');
            type(setField(index + 1), minutesValue);
            type(setField(index + 1, 'secondes'), secondsValue);
          });
        const notAll = () =>
          screen.getByRole('checkbox', { name: "Je n'ai pas fini toutes les séries à temps" });

        it('adds up the sets and sends them in seconds, in order', async () => {
          await chooseTyped(spaced);
          const sent = recordWith(() => recorded());
          expect(screen.getByText(/l'app les additionne/)).toBeInTheDocument();
          typeSets('2:18', '2:24', '2:31', '2:40');
          expect(screen.getByText('Total (4 sur 5)')).toBeInTheDocument();
          typeSets('2:18', '2:24', '2:31', '2:40', '2:55');
          expect(screen.getByText('Total')).toBeInTheDocument();
          expect(screen.getByText('12:48')).toBeInTheDocument();
          fireEvent.click(save());
          await waitFor(() => expect(sent).toHaveLength(1));
          expect(sent[0]?.body.wod_results).toEqual([
            { wod_id: 'fran', rx: false, set_times: [138, 144, 151, 160, 175] },
          ]);
        });

        it('tells the total once a field is left, not at each digit', async () => {
          await chooseTyped(spaced);
          fireEvent.change(setField(1), { target: { value: '2' } });
          expect(screen.queryByText(/Total \(1 sur 5\), 2 minutes/)).not.toBeInTheDocument();
          fireEvent.blur(setField(1));
          expect(screen.getByText('Total (1 sur 5), 2 minutes')).toHaveAttribute(
            'aria-live',
            'polite',
          );
        });

        it('refuses an empty set under its field, or sends it as not finished', async () => {
          await chooseTyped(spaced);
          const sent = recordWith(() => recorded());
          typeSets('2:18', ':', '2:31', ':', '2:55');
          fireEvent.click(save());
          await waitFor(() => expect(setField(2)).toHaveFocus());
          expect(setField(2)).toHaveAccessibleDescription(/^Saisis le temps de cette série/);
          expect(setField(4)).toBeInvalid();
          fireEvent.click(notAll());
          expect(screen.getByText('Laisse vides les séries pas finies.')).toBeInTheDocument();
          expect(screen.getByText('3 séries finies sur 5')).toBeInTheDocument();
          expect(
            screen.getByText(/Tu passes derrière ceux qui ont fini les 5 séries/),
          ).toBeVisible();
          fireEvent.click(save());
          await waitFor(() => expect(sent).toHaveLength(1));
          expect(sent[0]?.body.wod_results).toEqual([
            { wod_id: 'fran', rx: false, set_times: [138, null, 151, null, 175] },
          ]);
        });

        it('refuses a set over the interval under its field, and takes one equal to it', async () => {
          await chooseTyped(spaced);
          const sent = recordWith(() => recorded());
          typeSets('3:00', '2:24', '3:01', '2:40', '2:55');
          fireEvent.click(save());
          await waitFor(() => expect(setField(3)).toHaveFocus());
          expect(setField(3)).toHaveAccessibleDescription(/l'intervalle de départ/);
          expect(setField(1)).toBeValid();
          typeSets('3:00', '2:24', '3:00', '2:40', '2:55');
          fireEvent.click(save());
          await waitFor(() => expect(sent).toHaveLength(1));
        });

        it('marks the first set when the server refuses the times', async () => {
          await chooseTyped(spaced);
          refuse('validation_failed', 400, { fields: 'wod_results.0.set_times' });
          typeSets('2:18', '2:24', '2:31', '2:40', '2:55');
          fireEvent.click(save());
          await waitFor(() => expect(setField(1)).toHaveFocus());
          expect(setField(1)).toHaveAccessibleDescription('Valeur refusée. Vérifie-la.');
        });
      });

      it('says a value out of bounds under its field, which takes the focus', async () => {
        await chooseTyped(deathBy);
        const sent = recordWith(() => recorded());
        type(field('Minutes réussies'), '13');
        fireEvent.click(save());
        await waitFor(() => expect(field('Minutes réussies')).toHaveFocus());
        expect(field('Minutes réussies')).toHaveAccessibleDescription(
          "Indique un nombre entier de minutes réussies, au plus la durée de l'EMOM.",
        );
        expect(field('Reps de la minute ratée')).toBeValid();
        expect(sent).toHaveLength(0);
      });

      it('says a refusal of the WOD in « Scores de WOD »', async () => {
        await chooseTyped(tabata);
        refuse('wod_already_entered');
        type(field('Total des 8 intervalles'), '86');
        fireEvent.click(save());
        const alert = await within(screen.getByRole('region', { name })).findByRole('alert');
        expect(alert).toHaveTextContent('Tu as déjà saisi ce WOD dans une autre activité');
      });

      it('asks for a result, or the WOD unchecked, which sends none', async () => {
        await chooseTyped(amrap);
        const sent = recordWith(() => recorded());
        fireEvent.click(save());
        await waitFor(() => expect(wodBox(crossfit.title, /Fran/)).toHaveFocus());
        type(field('Tours'), '5');
        fireEvent.click(wodBox(crossfit.title, /Fran/));
        expect(screen.queryByRole('textbox', { name: 'Tours' })).not.toBeInTheDocument();
        fireEvent.click(save());
        await waitFor(() => expect(sent).toHaveLength(1));
        expect(sent[0]?.body).not.toHaveProperty('wod_results');
      });
    });

    it('retries the WODs that failed, and says a week without one', async () => {
      listWods.mockImplementationOnce(() => failure(500));
      mine(() => page([crossfit]));
      details([crossfit]);
      // Its week of 2 November still open.
      renderForm({ now: new Date('2026-11-06T17:00:00Z') });
      await pick('CrossFit');
      typeStart('2026-11-05', '07:30');
      fireEvent.click(await screen.findByRole('button', { name: 'Réessayer' }));
      expect(await screen.findByText(/^Pas de WOD cette semaine/)).toBeInTheDocument();
      expect(screen.queryByRole('group', { name: crossfit.title })).not.toBeInTheDocument();
    });

    describe('a week the server locked', () => {
      // The week of 9 November in Montréal locks on Monday 16 at 7:00.
      const LOCKS_AT = Date.parse('2026-11-16T12:00:00Z');
      const locked = /^(La semaine de cette date|This date's week)/;

      it('offers its WODs until it locks', async () => {
        mine(() => page([crossfit]));
        details([crossfit]);
        renderForm({ now: new Date(LOCKS_AT - 1) });
        await pick('CrossFit');
        typeStart('2026-11-12', '07:30');
        await waitFor(() => expect(choices(crossfit.title)).toHaveLength(1));
        expect(screen.queryByText(locked)).not.toBeInTheDocument();
      });

      it('says so in place of its WODs, with no deadline', async () => {
        server.use(
          http.get('*/api/v1/me/activities/lock', () =>
            HttpResponse.json({ locks_at: '2026-11-23T12:00:00Z', timezone: crossfit.timezone }),
          ),
        );
        mine(() => page([crossfit]));
        details([crossfit]);
        renderForm({ now: new Date(LOCKS_AT) });
        await pick('CrossFit');
        // A WOD checked in the open week, then the start moved to the locked one.
        typeStart('2026-11-19', '07:30');
        fireEvent.click(await screen.findByRole('checkbox', { name: /Fran/ }));
        const summary = within(screen.getByRole('region', { name: 'Résumé' }));
        expect(await summary.findByText(/^Scores modifiables/)).toBeInTheDocument();
        typeStart('2026-11-12', '07:30');
        expect(await screen.findByText(locked)).toHaveTextContent(
          'La semaine de cette date est terminée dans ce défi : la séance ne peut plus y être ' +
            'enregistrée. Vérifie la date de début.',
        );
        expect(screen.queryByRole('checkbox', { name: /^Tabata/ })).not.toBeInTheDocument();
        expect(summary.queryByText('Fran')).not.toBeInTheDocument();
        expect(summary.queryByText(/^Scores modifiables/)).not.toBeInTheDocument();
        await act(() => i18n.changeLanguage('en'));
        expect(screen.getByText(locked)).toHaveTextContent(
          "This date's week is over in this challenge: the session can no longer be recorded " +
            'in it. Check the start date.',
        );
        await act(() => i18n.changeLanguage('fr'));
      });
    });

    it('loads the week of each challenge, and retries only the failed one', async () => {
      const failing = new Set([tokyo.id]);
      mine(() => page([crossfit, tokyo]));
      details([crossfit, tokyo], failing);
      renderForm();
      await pick('CrossFit');
      typeStart('2026-11-19', '07:30');
      await waitFor(() => expect(titles()).toHaveLength(2));
      const section = within(screen.getByRole('region', { name }));
      expect(section.getAllByRole('status')).toHaveLength(2);
      const retry = await section.findByRole('button', { name: 'Réessayer' });
      await waitFor(() => expect(weeks()[0]).toBe('Semaine du 16 nov.'));
      failing.clear();
      fireEvent.click(retry);
      await waitFor(() => expect(weeks()[1]).toMatch(/^Semaine du 16 nov\./));
    });

    it('stays hidden after a retry while the next pages load without CrossFit', async () => {
      let showNext = () => {};
      const answers = [
        () => failure(500),
        () =>
          HttpResponse.json<ChallengePage>({
            items: [{ ...crossfit, id: 'run', reference_sport: 'run' }],
            next_cursor: 'next',
            counts: { upcoming: 0, ongoing: 0, finished: 0 },
          }),
        () => new Promise<Response>((resolve) => (showNext = () => resolve(page([crossfit])))),
      ];
      mine(() => (answers.shift() ?? (() => page([])))());
      renderForm();
      await pick('CrossFit');
      typeStart('2026-11-19', '07:30');
      const retry = await screen.findByRole('button', { name: 'Réessayer' });
      fireEvent.click(retry);
      await waitFor(() => expect(answers).toHaveLength(0));
      expect(screen.queryByRole('region', { name })).not.toBeInTheDocument();
      showNext();
      await waitFor(() => expect(titles()).toEqual(['Hiver à la box']));
    });

    it('stays hidden while it first loads, then offers a retry after an error', async () => {
      let answer = () => failure(500);
      mine(() => answer());
      renderForm();
      await pick('CrossFit');
      typeStart('2026-11-19', '07:30');
      expect(screen.queryByRole('region', { name })).not.toBeInTheDocument();
      const section = within(await screen.findByRole('region', { name }));
      answer = () => page([crossfit]);
      fireEvent.click(section.getByRole('button', { name: 'Réessayer' }));
      // Still there, loading, while it is retried.
      await section.findByRole('status');
      await waitFor(() => expect(titles()).toEqual(['Hiver à la box']));
      await act(() => i18n.changeLanguage('en'));
      expect(screen.getByRole('region', { name: 'WOD scores' })).toBeInTheDocument();
      await act(() => i18n.changeLanguage('fr'));
    });
  });

  it('offers a retry when the catalogue cannot load', async () => {
    let fail = true;
    server.use(
      http.get('*/api/v1/sports', () =>
        fail
          ? HttpResponse.json({ error: { code: 'internal_error', message: 'x' } }, { status: 500 })
          : HttpResponse.json({
              sports: [{ code: 'run', distance_mode: 'required' }],
            }),
      ),
    );
    renderForm();
    const retry = await screen.findByRole('button', { name: 'Réessayer' });
    fail = false;
    fireEvent.click(retry);

    expect(await screen.findByRole('radio', { name: 'Course' })).toBeInTheDocument();
  });
});
