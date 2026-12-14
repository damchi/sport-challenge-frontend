import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import i18n from 'i18next';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider, type InitialEntry } from 'react-router';
import type { ChallengeDetail } from '../../../api/hooks/useChallenges';
import { mockChallengeDetail, mockChallenges, mockMe } from '../../../mocks/handlers';
import { server } from '../../../mocks/server';
import { routes } from '../../../routes/routes';
import { AppProviders } from '../../../test/AppProviders';
import { createFakeAuth } from '../../../test/fakeAuth';

const found = mockChallenges[1];
if (!found) throw new Error('No mock challenge');
const summary = found;
const id = summary.id;

// A challenge of Montréal starting on Sunday 29 November 2026, for 6 weeks.
const upcoming: ChallengeDetail = {
  ...mockChallengeDetail(summary),
  status: 'upcoming',
  my_role: 'participant',
  my_status: 'active',
  visibility: 'public',
  members_can_invite: true,
  can_join: false,
  starts_at: '2026-11-29T05:00:00Z',
  ends_at: '2027-01-10T05:00:00Z',
  registration_deadline: '2026-12-06T05:00:00Z',
  current_week: null,
  week_ends_at: null,
  week_count: 6,
  reference_sport: 'run',
  categories: [
    { type: 'cumulative_time', position: 1, params: {} },
    { type: 'cumulative_distance', position: 2, params: {} },
    { type: 'elimination', position: 3, params: { sport: 'run', step_meters: 2000 } },
    { type: 'points', position: 4, params: { criteria: ['longest_duration'], podium: 10 } },
  ],
};

function answer(detail: Partial<ChallengeDetail> = {}) {
  server.use(
    http.get('*/api/v1/challenges/:challengeId', () =>
      HttpResponse.json<ChallengeDetail>({ ...upcoming, ...detail }),
    ),
  );
}

function renderAt(path: InitialEntry, deviceTimeZone = 'America/Montreal') {
  const resolved = Intl.DateTimeFormat.prototype.resolvedOptions;
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(function (
    this: Intl.DateTimeFormat,
  ) {
    return { ...resolved.call(this), timeZone: deviceTimeZone };
  });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <AppProviders auth={createFakeAuth({ isAuthenticated: true, user: { id: 'auth0|1' } })}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return router;
}

const title = () => screen.findByRole('heading', { level: 1, name: summary.title });

beforeEach(() => {
  // Only the clock is faked: the requests and the rendering keep their timers.
  vi.useFakeTimers({ toFake: ['Date'] });
  // 7 days, 1 h and 31 min before the start.
  vi.setSystemTime(new Date('2026-11-22T03:28:30Z'));
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  cleanup();
  await i18n.changeLanguage('fr');
});

describe('UpcomingChallenge', () => {
  it('shows the status, the visibility and the participation above the title', async () => {
    answer();
    renderAt(`/challenges/${id}`);

    const header = (await title()).closest('header') as HTMLElement;
    for (const pill of ['À venir', 'Public', 'Tu participes']) {
      expect(within(header).getByText(pill)).toBeInTheDocument();
    }
    // No line of facts nor week before the start.
    expect(screen.queryByText(/Semaine \d sur/)).not.toBeInTheDocument();
  });

  it('counts down to the start, in the challenge time zone, with its weeks', async () => {
    answer();
    renderAt(`/challenges/${id}`);

    const banner = await screen.findByRole('region', { name: 'Départ dans' });
    expect(banner).toHaveTextContent(/7\s*jours\s*1\s*h\s*31\s*min/);
    expect(within(banner).getByText('Départ dimanche 29 novembre à 00 h')).toBeInTheDocument();
    expect(
      within(banner).getByText("6 semaines, jusqu'au 9 janv. 2027 inclus"),
    ).toBeInTheDocument();
    const weeks = within(banner).getByRole('list', { name: 'Semaines du défi' });
    expect(
      within(weeks)
        .getAllByRole('listitem')
        .map((week) => week.textContent),
    ).toEqual(['S1', 'S2', 'S3', 'S4', 'S5', 'S6']);
    expect(
      within(banner).getByText(
        "Seules les activités faites à partir du départ compteront. Les classements s'ouvriront à ce moment-là.",
      ),
    ).toBeInTheDocument();
  });

  it('names the challenge time zone at the start when the device is elsewhere', async () => {
    answer();
    renderAt(`/challenges/${id}`, 'Europe/Paris');

    expect(await screen.findByText(/^Départ dimanche 29 novembre à 00 h, \S/)).toBeInTheDocument();
  });

  it('reads the countdown whole to screen readers, and counts down', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date('2026-11-22T03:28:30Z'));
    answer();
    renderAt(`/challenges/${id}`);

    const banner = await screen.findByRole('region', { name: 'Départ dans' });
    expect(within(banner).getByText('7 jours, 1 heure et 31 minutes')).toHaveClass('sr-only');
    act(() => vi.advanceTimersByTime(60_000));
    expect(within(banner).getByText('7 jours, 1 heure et 30 minutes')).toBeInTheDocument();
  });

  it('says the challenge is starting and reads it again once the start is reached', async () => {
    vi.setSystemTime(new Date('2026-11-29T05:00:10Z'));
    let reads = 0;
    server.use(
      http.get('*/api/v1/challenges/:challengeId', () => {
        reads += 1;
        return HttpResponse.json<ChallengeDetail>(upcoming);
      }),
    );
    renderAt(`/challenges/${id}`);

    expect(await screen.findByText('Le défi commence…')).toBeInTheDocument();
    await vi.waitFor(() => expect(reads).toBeGreaterThan(1));
  });

  it('reads the challenge again at each tick while the server still says upcoming', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date('2026-11-29T05:00:10Z'));
    let reads = 0;
    server.use(
      http.get('*/api/v1/challenges/:challengeId', () => {
        reads += 1;
        return HttpResponse.json<ChallengeDetail>(upcoming);
      }),
    );
    renderAt(`/challenges/${id}`);

    expect(await screen.findByText('Le défi commence…')).toBeInTheDocument();
    await vi.waitFor(() => expect(reads).toBe(2));
    act(() => vi.advanceTimersByTime(30_000));
    await vi.waitFor(() => expect(reads).toBe(3));
    // 10 reloads at most, then the page waits to be opened again.
    for (let tick = 0; tick < 12; tick += 1) {
      act(() => vi.advanceTimersByTime(30_000));
      await vi.waitFor(() => expect(reads).toBe(Math.min(4 + tick, 11)));
    }
  });

  it('does not load the leaderboard before the start', async () => {
    let leaderboards = 0;
    server.use(
      http.get('*/api/v1/challenges/:challengeId/leaderboard', () => {
        leaderboards += 1;
        return HttpResponse.json({ computed_at: '2026-11-18T15:00:00Z', categories: [] });
      }),
    );
    answer();
    renderAt(`/challenges/${id}`);

    expect(await screen.findByRole('region', { name: 'Détails' })).toBeInTheDocument();
    expect(leaderboards).toBe(0);
  });

  it('says one day in the singular', async () => {
    vi.setSystemTime(new Date('2026-11-28T03:00:00Z'));
    answer();
    renderAt(`/challenges/${id}`);

    expect(await screen.findByRole('region', { name: 'Départ dans' })).toHaveTextContent(
      /1\s*jour\s*2\s*h\s*0\s*min/,
    );
  });

  it.each(['', '/participants', '/activities'])(
    'shows no sections, whatever the address (%s)',
    async (section) => {
      answer();
      renderAt(`/challenges/${id}${section}`);

      expect(await screen.findByRole('heading', { name: 'Comment on gagne' })).toBeInTheDocument();
      expect(
        screen.queryByRole('navigation', { name: 'Sections du défi' }),
      ).not.toBeInTheDocument();
      expect(screen.queryByRole('region', { name: 'Où tu en es' })).not.toBeInTheDocument();
      expect(screen.queryByText('Règles des catégories')).not.toBeInTheDocument();
    },
  );

  describe('program of a CrossFit challenge', () => {
    const crossfit: Partial<ChallengeDetail> = {
      reference_sport: 'crossfit',
      weeks: [
        {
          number: 1,
          starts_at: '2026-11-29T05:00:00Z',
          ends_at: '2026-12-06T05:00:00Z',
          locks_at: '2026-12-06T12:00:00Z',
        },
        {
          number: 2,
          starts_at: '2026-12-06T05:00:00Z',
          ends_at: '2026-12-13T05:00:00Z',
          locks_at: '2026-12-13T12:00:00Z',
        },
      ],
    };
    const open = (section: string, detail: Partial<ChallengeDetail>, state?: unknown) => {
      const list = vi.fn(() => HttpResponse.json({ wods: [] }));
      server.use(http.get('*/api/v1/challenges/:challengeId/wods', list));
      answer({ ...crossfit, ...detail });
      renderAt({ pathname: `/challenges/${id}${section}`, state });
      return list;
    };

    it.each(['', '/program'])('opens to a creator at its first week (%s)', async (section) => {
      open(section, { my_role: 'creator' });

      const program = await screen.findByRole('region', { name: 'Programme · Semaine 1' });
      expect(within(program).getByRole('button', { name: 'S1 (à venir)' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(within(program).getByRole('link', { name: 'Ajouter un WOD' })).toHaveAttribute(
        'href',
        `/challenges/${id}/program/new`,
      );
      expect(
        screen.queryByRole('navigation', { name: 'Sections du défi' }),
      ).not.toBeInTheDocument();
    });

    it('opens at the week of the WOD just published, for a creator who abandoned too', async () => {
      open('/program', { my_role: 'creator', my_status: 'abandoned' }, { week: 2 });

      expect(
        await screen.findByRole('region', { name: 'Programme · Semaine 2' }),
      ).toBeInTheDocument();
    });

    it('is in English too', async () => {
      server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language: 'en' })));
      open('/program', { my_role: 'creator' });

      const program = await screen.findByRole('region', { name: 'Program · Week 1' });
      expect(within(program).getByRole('link', { name: 'Add a WOD' })).toBeInTheDocument();
    });

    it.each([
      { my_role: 'participant' },
      { my_role: 'abandoned' },
      { my_role: 'invited' },
      { my_role: 'outsider' },
      { my_role: 'creator', reference_sport: 'run' },
    ] as const)('is neither shown nor asked for with %o, even at its address', async (detail) => {
      const list = open('/program', detail);

      expect(await screen.findByRole('heading', { name: 'Comment on gagne' })).toBeInTheDocument();
      expect(screen.queryByText(/Programme/)).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Ajouter un WOD' })).not.toBeInTheDocument();
      expect(list).not.toHaveBeenCalled();
    });
  });

  it('lists the participants, without links to activities not done yet', async () => {
    answer();
    renderAt(`/challenges/${id}`);

    const participants = await screen.findByRole('region', { name: 'Participants' });
    expect(await within(participants).findByText('marie_92')).toBeInTheDocument();
    expect(within(participants).queryByRole('link')).not.toBeInTheDocument();
  });

  it('says how each category is won, in their order', async () => {
    answer();
    renderAt(`/challenges/${id}`);

    const howToWin = (await screen.findByRole('heading', { name: 'Comment on gagne' }))
      .parentElement as HTMLElement;
    expect(
      within(howToWin).getByText(
        '4 catégories, chacune avec son classement et son podium. Fixées à la création.',
      ),
    ).toBeInTheDocument();
    expect(
      within(howToWin)
        .getAllByRole('heading', { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual([
      'Général',
      'Temps cumulé',
      'Distance cumulée',
      'Course avec élimination',
      'Grand prix',
    ]);
    for (const wins of [
      "Le plus d'or gagne, puis le plus d'argent, puis le plus de bronze",
      'Le plus de temps cumulé, tous sports confondus, gagne',
      'Le plus de km gagne',
      'La plus forte progression totale, parmi ceux encore en lice, gagne',
      'Le plus de points gagne',
    ]) {
      expect(within(howToWin).getByText(wins)).toBeInTheDocument();
    }
    expect(
      within(howToWin).getByText(/La plus forte progression gagne : chaque semaine, l'écart en km/),
    ).toBeInTheDocument();
  });

  it('keeps the cumulated km for an elimination ranked before the total progress', async () => {
    answer({ elimination_ranking: 'cumulative_distance' });
    renderAt(`/challenges/${id}`);

    const howToWin = (await screen.findByRole('heading', { name: 'Comment on gagne' }))
      .parentElement as HTMLElement;
    expect(
      within(howToWin).getByText('Le plus de km cumulés, parmi ceux encore en lice, gagne'),
    ).toBeInTheDocument();
    expect(within(howToWin).queryByText(/progression/)).not.toBeInTheDocument();
  });

  it('says how the total elevation gain is won, without settings', async () => {
    answer({
      categories: [
        { type: 'cumulative_time', position: 1, params: {} },
        { type: 'cumulative_elevation', position: 5, params: {} },
      ],
    });
    renderAt(`/challenges/${id}`);

    const howToWin = (await screen.findByRole('heading', { name: 'Comment on gagne' }))
      .parentElement as HTMLElement;
    const card = within(howToWin).getByRole('heading', { level: 3, name: 'D+ cumulé' })
      .parentElement as HTMLElement;
    expect(card).toHaveTextContent(
      'D+ cumuléLe dénivelé positif de toutes les activités qui en ont un, tous sports confondus, en mètres réels.Le plus de mètres de dénivelé positif gagne',
    );
  });

  it.each([
    {
      language: 'fr',
      title: 'Comment on gagne',
      names: ['Présence', 'WOD'],
      texts: [
        /deux séances le même jour comptent pour deux/,
        'Le plus de séances gagne',
        /^Chaque WOD a trois classements.*hommes, femmes et scratch.*Rx passe devant Scaled.*AMRAP, For Time, EMOM ou Tabata/,
        /^Top 10 de chaque WOD.* 25, 18, 15, 12, 10, 8, 6, 4, 2 et 1 point\. La semaine additionne ses WODs\.$/,
        /une fois par personne ; une séance peut en porter plusieurs/,
        /provisoires jusqu'au lendemain de la fin de la semaine, à 7.h, heure du défi$/,
        'Le plus de points gagne, dans chaque classement',
      ],
    },
    {
      language: 'en',
      title: 'How to win',
      names: ['Attendance', 'WOD'],
      texts: [
        'The most sessions wins',
        /^Each WOD has three rankings: men, women and scratch.*Rx ranks ahead of Scaled.*AMRAP, For Time, EMOM or Tabata/,
        /^Top 10 of each WOD: 25, 18, 15, 12, 10, 8, 6, 4, 2 and 1 point\. The week adds up its WODs\.$/,
        /once per person; a session can carry several/,
        /provisional until the day after the week ends, at 7 a.m., challenge time$/,
      ],
    },
  ])('explains the two categories of a CrossFit challenge ($language)', async (expected) => {
    const me = { ...mockMe, language: expected.language };
    server.use(http.get('*/api/v1/me', () => HttpResponse.json(me)));
    answer({
      reference_sport: 'crossfit',
      categories: [
        { type: 'attendance', position: 6, params: {} },
        { type: 'wod', position: 7, params: {} },
      ],
      has_overall: false,
    });
    renderAt(`/challenges/${id}`);

    const howToWin = within(
      (await screen.findByRole('heading', { name: expected.title })).parentElement as HTMLElement,
    );
    expect(
      howToWin.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent),
    ).toEqual(expected.names);
    for (const text of expected.texts) expect(howToWin.getByText(text)).toBeInTheDocument();
  });

  it('gives the frozen settings of the categories, without distance factors', async () => {
    answer();
    renderAt(`/challenges/${id}`);

    const howToWin = (await screen.findByRole('heading', { name: 'Comment on gagne' }))
      .parentElement as HTMLElement;
    expect(within(howToWin).getByText('Incrément X : 2 km')).toBeInTheDocument();
    expect(within(howToWin).getByText('Séance la plus longue en temps')).toBeInTheDocument();
    expect(
      within(howToWin).getByText(
        'Top 10 de chaque semaine et critère : 25, 18, 15, 12, 10, 8, 6, 4, 2 et 1 point',
      ),
    ).toBeInTheDocument();
    expect(within(howToWin).queryByText(/×0,3/)).not.toBeInTheDocument();
  });

  it('shows the details, without distance factors', async () => {
    answer();
    renderAt(`/challenges/${id}`);

    const details = await screen.findByRole('region', { name: 'Détails' });
    const rows = within(details)
      .getAllByRole('term')
      .map((term) => [term.textContent, term.nextElementSibling?.textContent]);
    expect(rows).toEqual([
      ['Période', 'Du 29 nov. 2026 au 9 janv. 2027'],
      ['Durée', '6 semaines'],
      ['Fuseau', 'heure de l’Est nord-américain'],
      ['Visibilité', 'Public'],
      ['Invitations', 'Les participants peuvent inviter'],
      ['Sport de référence', 'Course'],
    ]);
    expect(within(details).queryByText(/×/)).not.toBeInTheDocument();
  });

  it('reminds a creator what can still change, and opens the edition', async () => {
    answer({ my_role: 'creator' });
    renderAt(`/challenges/${id}`);

    const card = await screen.findByRole('region', { name: 'Tu as créé ce défi' });
    expect(
      within(card).getByText(
        'Tu peux changer le titre et la description à tout moment. Le reste est fixé à la création.',
      ),
    ).toBeInTheDocument();
    fireEvent.click(within(card).getByRole('button', { name: 'Modifier le défi' }));
    expect(await screen.findByRole('form', { name: 'Modifier le défi' })).toBeInTheDocument();
  });

  it('shows no creator card to a participant', async () => {
    answer();
    renderAt(`/challenges/${id}`);

    expect(await screen.findByRole('region', { name: 'Détails' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Tu as créé ce défi' })).not.toBeInTheDocument();
  });
});
