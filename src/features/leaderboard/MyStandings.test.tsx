import { fireEvent, render, screen, within } from '@testing-library/react';
import i18n from 'i18next';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { ChallengeDetail, Leaderboard, LeaderboardEntry } from '../../api/hooks/useChallenges';
import { mockChallengeDetail, mockChallenges, mockMe } from '../../mocks/handlers';
import { answerLeaderboard, type FullRanking } from '../../mocks/leaderboard';
import { server } from '../../mocks/server';
import { routes } from '../../routes/routes';
import { AppProviders } from '../../test/AppProviders';
import { createFakeAuth } from '../../test/fakeAuth';
import { failure } from '../../test/refresh';

const found = mockChallenges[1];
if (!found) throw new Error('No mock challenge');
const summary = found;
const id = summary.id;

// An ongoing challenge with the four categories, joined by the user.
const fourCategories: ChallengeDetail['categories'] = [
  { type: 'cumulative_time', position: 1, params: {} },
  { type: 'cumulative_distance', position: 2, params: {} },
  { type: 'elimination', position: 3, params: { sport: 'run', step_meters: 2000 } },
  { type: 'points', position: 4, params: { criteria: ['session_count'], podium: 5 } },
];

function answer(detail: Partial<ChallengeDetail> = {}) {
  server.use(
    http.get('*/api/v1/challenges/:challengeId', () =>
      HttpResponse.json<ChallengeDetail>({
        ...mockChallengeDetail(summary),
        status: 'ongoing',
        my_role: 'participant',
        my_status: 'active',
        current_week: 3,
        week_ends_at: '2026-11-23T05:00:00Z',
        categories: fourCategories,
        ...detail,
      }),
    ),
  );
}

let userCount = 0;

/** A line of a category; the user's when `me`. */
function line(rank: number, value: number, me = false): LeaderboardEntry {
  userCount += 1;
  return {
    rank,
    user: {
      id: me ? mockMe.id : `10000000-0000-4000-8000-${String(userCount).padStart(12, '0')}`,
      pseudo: me ? 'marie_92' : `runner_${userCount}`,
      first_name: null,
      last_name: null,
      avatar: null,
    },
    value,
    abandoned: false,
    elimination: null,
    provisional_points: null,
    score: null,
  };
}

const myElimination = (elimination: Partial<NonNullable<LeaderboardEntry['elimination']>>) => ({
  ...line(5, 18_000, true),
  elimination: {
    status: 'at_risk' as const,
    eliminated_week: null,
    minimum_meters: 25_000,
    distance_meters: 18_000,
    week_ends_at: '2026-11-23T05:00:00Z',
    progress_meters: null,
    double_or_nothing: false,
    ...elimination,
  },
});

const fourRankings: FullRanking[] = [
  {
    type: 'cumulative_time',
    ranked_count: 8,
    entries: [line(1, 24_000), line(4, 15_120, true)],
  },
  {
    type: 'cumulative_distance',
    ranked_count: 8,
    entries: [line(1, 52_000), line(2, 41_800, true)],
  },
  { type: 'elimination', ranked_count: 6, entries: [line(1, 30_000), myElimination({})] },
  {
    type: 'points',
    ranked_count: 8,
    entries: [line(1, 25), { ...line(2, 19, true), provisional_points: 4 }],
  },
];

/** The leaderboard as the API answers the request (paginated with `limit`). */
function served(request: Request, categories: FullRanking[]) {
  return answerLeaderboard(
    '2026-11-18T15:00:00Z',
    categories,
    new URL(request.url).searchParams,
    mockMe.id,
  );
}

function leaderboard(categories: FullRanking[]) {
  server.use(
    http.get('*/api/v1/challenges/:challengeId/leaderboard', ({ request }) =>
      HttpResponse.json<Leaderboard>(served(request, categories)),
    ),
  );
}

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <AppProviders auth={createFakeAuth({ isAuthenticated: true, user: { id: 'auth0|1' } })}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return router;
}

const standings = () => screen.findByRole('region', { name: /^(Où tu en es|Where you stand)$/ });

/** The cards, as links, in the order of the categories. */
async function cards() {
  return within(await standings()).getAllByRole('link');
}

describe('MyStandings', () => {
  afterEach(async () => {
    await i18n.changeLanguage('fr');
  });

  it('shows a card per category, in their order, with the user’s figures and rank', async () => {
    answer();
    leaderboard(fourRankings);
    renderAt(`/challenges/${id}`);

    const [overall, time, distance, elimination, points] = (await cards()) as [
      HTMLElement,
      HTMLElement,
      HTMLElement,
      HTMLElement,
      HTMLElement,
    ];
    // First, the overall ranking: a silver medal in the distance and in the points.
    expect(overall).toHaveTextContent('Général');
    expect(overall).toHaveTextContent("Médailles : 0 d'or, 2 d'argent, 0 de bronze");
    expect(overall).toHaveTextContent('médailles sur 4 catégories');
    expect(overall).toHaveTextContent('2e sur 2');
    expect(overall).toHaveAttribute('href', `/challenges/${id}?category=overall`);

    expect(time).toHaveTextContent('Temps cumulé');
    expect(time).toHaveTextContent('4:12');
    expect(time).toHaveTextContent('tous sports confondus');
    expect(time).toHaveTextContent('4e sur 8');

    expect(distance).toHaveTextContent('Distance cumulée');
    expect(distance).toHaveTextContent('41,8 km');
    expect(distance).toHaveTextContent('tous sports confondus');
    expect(distance).toHaveTextContent('2e sur 8');

    expect(elimination).toHaveTextContent('Course avec élimination');
    expect(elimination).toHaveTextContent('18 km / 25 km');
    expect(elimination).toHaveTextContent('en course, cette semaine');
    // Ranked among those still in the elimination, as the server counts them.
    expect(elimination).toHaveTextContent('5e sur 6');
    // Never the colour alone: the label with its icon, and the risk border.
    expect(within(elimination).getByText('À risque').querySelector('svg')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    expect(elimination).toHaveClass('border-risk-border');

    expect(points).toHaveTextContent('Grand prix');
    expect(points).toHaveTextContent('19 pts');
    expect(points).toHaveTextContent('+ 4 pts provisoires');
    expect(points).toHaveTextContent('2e sur 8');
  });

  it('shows the meters climbed and the rank of the total elevation gain', async () => {
    answer({
      categories: [
        { type: 'cumulative_time', position: 1, params: {} },
        { type: 'cumulative_elevation', position: 5, params: {} },
      ],
    });
    leaderboard([
      { type: 'cumulative_time', ranked_count: 8, entries: [line(4, 15_120, true)] },
      {
        type: 'cumulative_elevation',
        ranked_count: 8,
        entries: [line(1, 1_250), line(1, 1_250, true)],
      },
    ]);
    renderAt(`/challenges/${id}`);

    const [, , elevation] = (await cards()) as [HTMLElement, HTMLElement, HTMLElement];
    expect(elevation).toHaveTextContent('D+ cumulé');
    expect(elevation).toHaveTextContent('1 250 m');
    expect(elevation).toHaveTextContent('de dénivelé positif, tous sports');
    // Tied with the first: the same rank.
    expect(elevation).toHaveTextContent('1er sur 8');
    expect(elevation).toHaveAttribute('href', `/challenges/${id}?category=cumulative_elevation`);
  });

  it('shows 0 m to a user without any elevation gain', async () => {
    answer({
      categories: [
        { type: 'cumulative_time', position: 1, params: {} },
        { type: 'cumulative_elevation', position: 5, params: {} },
      ],
    });
    leaderboard([
      { type: 'cumulative_time', ranked_count: 2, entries: [line(1, 15_120, true)] },
      { type: 'cumulative_elevation', ranked_count: 2, entries: [line(1, 300), line(2, 0, true)] },
    ]);
    renderAt(`/challenges/${id}`);

    const [, , elevation] = (await cards()) as [HTMLElement, HTMLElement, HTMLElement];
    expect(elevation).toHaveTextContent('0 m');
    expect(elevation).toHaveTextContent('2e sur 2');
  });

  describe('WOD', () => {
    // A CrossFit challenge has the WOD alone.
    const crossfit: Partial<ChallengeDetail> = {
      reference_sport: 'crossfit',
      categories: [{ type: 'wod', position: 7, params: {} }],
      has_overall: false,
    };
    const scratch = (): FullRanking => ({
      type: 'wod',
      division: 'scratch',
      ranked_count: 8,
      entries: [line(6, 60, true)],
    });

    it.each([
      ['fr', 'men', 'WOD · Hommes', '+ 33 pts provisoires', '2e sur 5'],
      ['en', 'women', 'WOD · Women', '+ 33 pts provisional', '2nd of 5'],
    ] as const)(
      'shows a card per ranking of the user, the one shown standing out (%s)',
      async (language, division, name, provisional, rank) => {
        server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language })));
        answer(crossfit);
        const mine = { ...line(2, 112, true), provisional_points: 33 };
        leaderboard([
          { type: 'wod', division, ranked_count: 5, entries: [line(1, 134), mine] },
          scratch(),
        ]);
        const router = renderAt(`/challenges/${id}`);

        const shown = await cards();
        expect(shown).toHaveLength(2);
        expect(shown.map((card) => card.getAttribute('aria-current'))).toEqual(['true', null]);
        expect(shown[0]).toHaveTextContent(name);
        expect(shown[0]).toHaveTextContent(`112 pts${provisional}${rank}`);
        expect(shown[1]).toHaveTextContent(/^WOD · Scratch60 pts6/);

        fireEvent.click(shown[1] as HTMLElement);
        expect(await screen.findByRole('radio', { name: 'Scratch' })).toBeChecked();
        expect(router.state.location.search).toBe('?category=wod&division=scratch');
        const marks = (await cards()).map((card) => card.getAttribute('aria-current'));
        expect(marks).toEqual([null, 'true']);
      },
    );

    it('shows the scratch alone without a division', async () => {
      answer(crossfit);
      leaderboard([
        { type: 'wod', division: 'men', ranked_count: 1, entries: [line(1, 134)] },
        scratch(),
      ]);
      renderAt(`/challenges/${id}?category=wod`);

      const shown = await cards();
      expect(shown).toHaveLength(1);
      expect(shown[0]).toHaveTextContent(/^WOD · Scratch60 pts6e sur 8$/);
      expect(shown[0]).toHaveAttribute('aria-current', 'true');
    });
  });

  it('marks the ranking shown by the leaderboard, and a card chooses it', async () => {
    answer();
    leaderboard(fourRankings);
    const router = renderAt(`/challenges/${id}`);

    const [overall, time, distance] = (await cards()) as [HTMLElement, HTMLElement, HTMLElement];
    // The overall ranking by default.
    expect(overall).toHaveAttribute('aria-current', 'true');
    expect(overall).toHaveClass('border-accent');
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Classement · Général' }),
    ).toBeInTheDocument();
    expect(time).not.toHaveAttribute('aria-current');
    expect(distance).not.toHaveAttribute('aria-current');
    expect(
      within(await standings()).getByText('Choisis une vignette pour voir son classement.'),
    ).toBeInTheDocument();
    // No other selector: the cards choose.
    expect(
      screen.queryByRole('group', { name: 'Catégorie du classement' }),
    ).not.toBeInTheDocument();

    fireEvent.click(distance);
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Classement · Distance cumulée' }),
    ).toBeInTheDocument();
    expect(router.state.location.search).toBe('?category=cumulative_distance');
    const [back, , chosen] = (await cards()) as [HTMLElement, HTMLElement, HTMLElement];
    expect(chosen).toHaveAttribute('aria-current', 'true');

    fireEvent.click(back);
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Classement · Général' }),
    ).toBeInTheDocument();
    expect(router.state.location.search).toBe('?category=overall');
  });

  it('marks the overall card for a category the challenge lacks', async () => {
    answer();
    leaderboard(fourRankings);
    renderAt(`/challenges/${id}?category=cumulative_elevation`);

    const [overall] = (await cards()) as [HTMLElement];
    expect(overall).toHaveAttribute('aria-current', 'true');
  });

  it('says a failed leaderboard in another section, with a retry', async () => {
    answer();
    server.use(
      http.get('*/api/v1/challenges/:challengeId/leaderboard', () => failure(500), { once: true }),
    );
    renderAt(`/challenges/${id}/activities`);

    const section = within(await standings());
    expect(section.getByRole('alert')).toBeInTheDocument();
    leaderboard(fourRankings);
    fireEvent.click(section.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findAllByRole('link', { name: /sur 8/ })).not.toHaveLength(0);
  });

  it('leaves a failed leaderboard to its own section, said once', async () => {
    answer();
    server.use(http.get('*/api/v1/challenges/:challengeId/leaderboard', () => failure(500)));
    renderAt(`/challenges/${id}`);

    expect(await screen.findAllByRole('alert')).toHaveLength(1);
    expect(screen.queryByRole('region', { name: 'Où tu en es' })).not.toBeInTheDocument();
  });

  it('leads back to the leaderboard from another section, marking none there', async () => {
    answer();
    leaderboard(fourRankings);
    const router = renderAt(`/challenges/${id}/activities`);

    const links = await cards();
    for (const link of links) expect(link).not.toHaveAttribute('aria-current');
    fireEvent.click(links[3] as HTMLElement);
    // Once the code of the leaderboard has loaded.
    await vi.waitFor(() => expect(router.state.location.pathname).toBe(`/challenges/${id}`));
    expect(router.state.location.search).toBe('?category=elimination');
  });

  it.each([
    [43_000, '+43 km de progression'],
    [0, '0 km de progression'],
    [-10_000, '-10 km de progression'],
  ])(
    'shows the total progress %i of a survivor, the score that ranks them',
    async (meters, text) => {
      answer();
      leaderboard([
        fourRankings[0] as FullRanking,
        {
          type: 'elimination',
          ranked_count: 6,
          entries: [line(1, 30_000), myElimination({ progress_meters: meters })],
        },
      ]);
      renderAt(`/challenges/${id}`);

      const [, , elimination] = (await cards()) as [HTMLElement, HTMLElement, HTMLElement];
      expect(within(elimination).getByText(text)).toBeInTheDocument();
      // The week, its status, its bar and the rank stay.
      expect(elimination).toHaveTextContent('18 km / 25 km');
      expect(elimination).toHaveTextContent('en course, cette semaine');
      expect(elimination).toHaveTextContent('À risque');
      expect(elimination.querySelector('[aria-hidden="true"].bg-track')).not.toBeNull();
      expect(elimination).toHaveTextContent('5e sur 6');
    },
  );

  it('shows my double-or-nothing week against the doubled minimum', async () => {
    answer();
    leaderboard([
      fourRankings[0] as FullRanking,
      {
        type: 'elimination',
        ranked_count: 6,
        entries: [
          line(1, 30_000),
          myElimination({
            minimum_meters: 20_000,
            distance_meters: 14_200,
            double_or_nothing: true,
          }),
        ],
      },
    ]);
    renderAt(`/challenges/${id}`);

    const [, , elimination] = (await cards()) as [HTMLElement, HTMLElement, HTMLElement];
    expect(within(elimination).getByText('Quitte ou double')).toBeInTheDocument();
    expect(elimination).toHaveTextContent('14,2 km / 20 km');
    expect(elimination).toHaveTextContent('pour rester en lice, en course, cette semaine');
    expect(elimination).toHaveTextContent('À risque');
    expect(elimination).toHaveTextContent('5e sur 6');
  });

  it('shows no double-or-nothing mark without a minimum', async () => {
    answer();
    leaderboard([
      fourRankings[0] as FullRanking,
      {
        type: 'elimination',
        ranked_count: 6,
        entries: [
          line(1, 30_000),
          myElimination({ minimum_meters: null, double_or_nothing: true }),
        ],
      },
    ]);
    renderAt(`/challenges/${id}`);

    const [, , elimination] = (await cards()) as [HTMLElement, HTMLElement, HTMLElement];
    expect(elimination).toHaveTextContent('5e sur 6');
    expect(within(elimination).queryByText('Quitte ou double')).not.toBeInTheDocument();
  });

  it('shows no total progress when the server gives none', async () => {
    answer();
    leaderboard(fourRankings);
    renderAt(`/challenges/${id}`);

    // After the overall, time and distance cards.
    const elimination = (await cards())[3] as HTMLElement;
    expect(elimination).toHaveTextContent('18 km / 25 km');
    expect(elimination).not.toHaveTextContent(/de progression/);
  });

  it('says the week of the elimination of an eliminated user, without a rank', async () => {
    answer();
    leaderboard([
      fourRankings[0] as FullRanking,
      {
        type: 'elimination',
        ranked_count: 5,
        entries: [
          line(1, 30_000),
          // As the contract gives it: no distance of the week once eliminated.
          myElimination({
            status: 'eliminated',
            eliminated_week: 2,
            minimum_meters: null,
            distance_meters: 0,
            week_ends_at: null,
            // The server gives no score to the eliminated.
            progress_meters: null,
          }),
        ],
      },
    ]);
    renderAt(`/challenges/${id}`);

    const [, , elimination] = (await cards()) as [HTMLElement, HTMLElement, HTMLElement];
    expect(elimination).toHaveTextContent('Éliminé en semaine 2');
    // The distance ranked, not the week's (0).
    expect(elimination).toHaveTextContent('18 km');
    expect(elimination).not.toHaveTextContent('0 km');
    expect(elimination).not.toHaveTextContent(/sur 5/);
    expect(elimination).not.toHaveTextContent('À risque');
    expect(elimination).not.toHaveTextContent(/de progression/);
  });

  it('shows the overall card and a single category for the cumulative time only', async () => {
    answer({ categories: [{ type: 'cumulative_time', position: 1, params: {} }] });
    leaderboard([fourRankings[0] as FullRanking]);
    renderAt(`/challenges/${id}`);

    expect(await cards()).toHaveLength(2);
  });

  it('shows the overall rank shared with a tie, without any medal', async () => {
    answer({ categories: [{ type: 'cumulative_time', position: 1, params: {} }] });
    leaderboard([
      {
        type: 'cumulative_time',
        ranked_count: 5,
        entries: [line(1, 300), line(2, 200), line(3, 100), line(4, 50), line(4, 50, true)],
      },
    ]);
    renderAt(`/challenges/${id}`);

    const [overall] = (await cards()) as [HTMLElement];
    expect(overall).toHaveTextContent("Médailles : 0 d'or, 0 d'argent, 0 de bronze");
    expect(overall).toHaveTextContent('médailles sur 1 catégorie');
    expect(overall).toHaveTextContent('4e sur 5');
  });

  it('shows no overall card in a challenge without an overall ranking (CrossFit)', async () => {
    answer({ has_overall: false });
    server.use(
      http.get('*/api/v1/challenges/:challengeId/leaderboard', ({ request }) =>
        HttpResponse.json<Leaderboard>({ ...served(request, fourRankings), overall: null }),
      ),
    );
    renderAt(`/challenges/${id}`);

    const links = await cards();
    expect(links).toHaveLength(4);
    expect(within(await standings()).queryByText('Général')).not.toBeInTheDocument();
    // The first category by default.
    expect(links[0]).toHaveAttribute('aria-current', 'true');
  });

  it('speaks English', async () => {
    server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language: 'en' })));
    answer();
    leaderboard(fourRankings);
    renderAt(`/challenges/${id}`);

    const standing = await screen.findByRole('region', { name: 'Where you stand' });
    const [overall, , distance] = within(standing).getAllByRole('link') as HTMLElement[];
    expect(standing).toHaveTextContent('Pick a card to see its ranking.');
    expect(distance).toHaveTextContent('41.8 kmall sports together');
    expect(overall).toHaveTextContent('Overall');
    expect(overall).toHaveTextContent('Medals: 0 gold, 2 silver, 0 bronze');
    expect(overall).toHaveTextContent('medals across 4 categories');
    expect(overall).toHaveTextContent('2nd of 2');
  });

  it.each([
    ['a visitor', { my_role: 'outsider', my_status: null }],
    ['a participant who abandoned', { my_role: 'abandoned', my_status: 'abandoned' }],
  ] as const)('is not shown to %s', async (_, detail) => {
    answer(detail);
    leaderboard(fourRankings);
    renderAt(`/challenges/${id}`);

    expect(
      await screen.findByRole('heading', { level: 1, name: summary.title }),
    ).toBeInTheDocument();
    // Once the leaderboard is there.
    expect(await screen.findByRole('region', { name: 'Podium' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Où tu en es' })).not.toBeInTheDocument();
    // Without cards, the leaderboard has its own category selector.
    expect(screen.getByRole('group', { name: 'Catégorie du classement' })).toBeInTheDocument();
  });

  it('is shown once the challenge is finished, with the total and score of the elimination', async () => {
    answer({ status: 'finished', current_week: null, week_ends_at: null });
    leaderboard([
      {
        type: 'elimination',
        ranked_count: 6,
        entries: [
          line(1, 30_000),
          // Outside the weeks: no status, no minimum, no distance of the week.
          myElimination({
            status: null,
            minimum_meters: null,
            distance_meters: 0,
            week_ends_at: null,
            // The final score.
            progress_meters: 7_500,
          }),
        ],
      },
    ]);
    renderAt(`/challenges/${id}`);

    const [, elimination] = (await cards()) as [HTMLElement, HTMLElement];
    expect(elimination).toHaveTextContent('18 km');
    expect(elimination).toHaveTextContent('5e sur 6');
    expect(elimination).toHaveTextContent('+7,5 km de progression');
    expect(elimination).not.toHaveTextContent('cette semaine');
  });
});
