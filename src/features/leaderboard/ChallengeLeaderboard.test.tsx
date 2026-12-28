import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18n from 'i18next';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type {
  ChallengeDetail,
  Leaderboard,
  LeaderboardEntry,
  OverallEntry,
} from '../../api/hooks/useChallenges';
import { timeZoneName } from '../../domain/format/challengeDates';
import { mockChallengeDetail, mockChallenges, mockMe } from '../../mocks/handlers';
import { answerLeaderboard, type FullRanking } from '../../mocks/leaderboard';
import { server } from '../../mocks/server';
import { pages } from '../../routes/pages';
import { routes } from '../../routes/routes';
import { AppProviders } from '../../test/AppProviders';
import { createFakeAuth } from '../../test/fakeAuth';

const found = mockChallenges[1];
if (!found) throw new Error('No mock challenge');
const summary = found;
const id = summary.id;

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

let userCount = 0;

function entry(
  pseudo: string,
  rank: number | null,
  value: number | null,
  userId?: string,
): LeaderboardEntry {
  userCount += 1;
  return {
    rank,
    user: {
      id: userId ?? `10000000-0000-4000-8000-${String(userCount).padStart(12, '0')}`,
      pseudo,
      first_name: 'Alex',
      last_name: 'Gagnon',
      avatar: null,
    },
    value,
    abandoned: rank === null,
    elimination: null,
    provisional_points: null,
    score: null,
  };
}

// Ties in time (1, 1, 3), the user fourth, one participant who abandoned.
const time = [
  entry('julie', 1, 36_000),
  entry('marc', 1, 36_000),
  entry('sofia', 3, 3_900),
  entry('marie_92', 4, 2_700, mockMe.id),
  entry('leo', null, null),
];

function leaderboard(categories: FullRanking[], computedAt?: string) {
  server.use(
    http.get('*/api/v1/challenges/:challengeId/leaderboard', ({ request }) =>
      HttpResponse.json<Leaderboard>(served(request, categories, computedAt)),
    ),
  );
}

type Elimination = NonNullable<LeaderboardEntry['elimination']>;

/** A survivor or an eliminated one of the elimination, in week 3 by default. */
function runner(pseudo: string, rank: number, value: number, elimination: Partial<Elimination>) {
  return {
    ...entry(pseudo, rank, value),
    elimination: {
      status: null,
      eliminated_week: null,
      minimum_meters: null,
      distance_meters: 0,
      week_ends_at: '2026-11-23T05:00:00Z',
      progress_meters: null,
      double_or_nothing: false,
      ...elimination,
    },
  };
}

const threeCategories: FullRanking[] = [
  { type: 'cumulative_time', ranked_count: 0, entries: time },
  { type: 'cumulative_distance', ranked_count: 0, entries: [entry('nina', 1, 12_500)] },
  { type: 'elimination', ranked_count: 0, entries: [entry('hugo', 1, 8_000)] },
];

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <AppProviders auth={createFakeAuth({ isAuthenticated: true, user: { id: 'auth0|1' } })}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return router;
}

/** The leaderboard as the API answers the request (paginated with `limit`). */
function served(request: Request, categories: FullRanking[], computedAt = '2026-11-18T15:00:00Z') {
  return answerLeaderboard(computedAt, categories, new URL(request.url).searchParams, mockMe.id);
}

/** The categories of the challenge: the cumulative time and `other`. */
function timeAnd(other: 'elimination' | 'cumulative_elevation') {
  return {
    categories: [
      { type: 'cumulative_time', position: 1, params: {} },
      other === 'elimination'
        ? { type: 'elimination', position: 3, params: { sport: 'run', step_meters: 5_000 } }
        : { type: 'cumulative_elevation', position: 5, params: {} },
    ],
  } satisfies Partial<ChallengeDetail>;
}

/** A CrossFit challenge, seen by a visitor. */
const crossfit: Partial<ChallengeDetail> = {
  my_role: 'outsider',
  my_status: null,
  reference_sport: 'crossfit',
  categories: [{ type: 'wod', position: 7, params: {} }],
  has_overall: false,
};

const section = (name: string) => screen.findByRole('region', { name });

describe('ChallengeLeaderboard', () => {
  // The challenge page and its leaderboard are lazy routes: imported cold by
  // the first test, they could exceed the one second findBy waits on CI.
  beforeAll(async () => {
    await Promise.all([pages.challenge(), pages.leaderboard()]);
  });

  it('shows the podium and the full ranking with ties sharing a rank', async () => {
    answer();
    leaderboard(threeCategories);
    renderAt(`/challenges/${id}?category=cumulative_time`);

    const podium = within(await section('Podium')).getAllByRole('listitem');
    expect(podium).toHaveLength(3);
    const [first, second, third] = podium as [HTMLElement, HTMLElement, HTMLElement];
    for (const [card, name] of [
      [first, 'julie'],
      [second, 'marc'],
    ] as const) {
      expect(within(card).getByText('1er', { exact: false })).toBeInTheDocument();
      expect(within(card).getByText('ex æquo')).toBeInTheDocument();
      expect(within(card).getByText(name)).toBeInTheDocument();
      expect(within(card).getByText('10:00')).toBeInTheDocument();
    }
    expect(third).toHaveTextContent('3e');
    expect(third).not.toHaveTextContent('ex æquo');
    expect(within(third).getByText('1:05')).toBeInTheDocument();

    // The podium's ranks are not repeated below it.
    const rows = within(await section('Suite du classement')).getAllByRole('listitem');
    expect(rows.map((row) => row.querySelector('span')?.textContent)).toEqual(['4']);
  });

  it('highlights the user, named Toi, and keeps the row on screen', async () => {
    answer();
    leaderboard(threeCategories);
    renderAt(`/challenges/${id}?category=cumulative_time`);

    const rows = within(await section('Suite du classement')).getAllByRole('listitem');
    const mine = rows[0];
    expect(mine).toHaveTextContent('Toi');
    expect(mine).toHaveTextContent('0:45');
    expect(mine).toHaveClass('sticky');
  });

  it('leaves the rows off screen to the browser, the sticky row of the user aside', async () => {
    const many = Array.from({ length: 30 }, (_, index) =>
      entry(`runner_${index + 1}`, index + 1, 100_000 - index),
    );
    answer();
    leaderboard([
      {
        type: 'cumulative_time',
        ranked_count: 0,
        entries: [...many, entry('marie_92', 31, 1_000, mockMe.id), entry('leo', null, null)],
      },
    ]);
    renderAt(`/challenges/${id}?category=cumulative_time`);

    const rows = within(await section('Suite du classement')).getAllByRole('listitem');
    // Skipped, not removed: the browser's find and screen readers reach every
    // row (the first three are on the podium, then a page of 10 and the user's).
    expect(rows).toHaveLength(11);
    const mine = rows.at(-1);
    expect(mine).toHaveTextContent('Toi');
    expect(mine).toHaveClass('sticky');
    // Sticky positioning needs the row painted.
    expect(mine).not.toHaveClass('[content-visibility:auto]');
    for (const row of rows.slice(0, -1)) expect(row).toHaveClass('[content-visibility:auto]');
  });

  it('lists the participants who abandoned apart, without a rank nor the podium', async () => {
    answer();
    leaderboard(threeCategories);
    renderAt(`/challenges/${id}?category=cumulative_time`);

    const out = await section('Éliminés');
    expect(within(out).getByText('leo')).toBeInTheDocument();
    expect(within(out).getByText('A abandonné')).toBeInTheDocument();
    expect(within(await section('Podium')).queryByText('leo')).not.toBeInTheDocument();
    expect(within(await section('Suite du classement')).queryByText('leo')).not.toBeInTheDocument();
  });

  it('puts every participant of the first three ranks on the podium, ties included', async () => {
    answer();
    leaderboard([
      {
        type: 'cumulative_time',
        ranked_count: 0,
        entries: [
          entry('julie', 1, 9_000),
          entry('marc', 2, 8_000),
          entry('sofia', 3, 7_000),
          entry('hugo', 3, 7_000),
          entry('nina', 5, 6_000),
        ],
      },
    ]);
    renderAt(`/challenges/${id}?category=cumulative_time`);

    const podium = await section('Podium');
    expect(within(podium).getAllByRole('listitem')).toHaveLength(4);
    expect(within(podium).queryByText('nina')).not.toBeInTheDocument();
  });

  it('shows the user who abandoned apart, named Toi, off the podium', async () => {
    answer({ my_role: 'abandoned', my_status: 'abandoned' });
    leaderboard([
      {
        type: 'cumulative_time',
        ranked_count: 0,
        entries: [entry('julie', 1, 9_000), entry('marie_92', null, null, mockMe.id)],
      },
    ]);
    renderAt(`/challenges/${id}?category=cumulative_time`);

    const out = await section('Éliminés');
    expect(within(out).getByText('Toi')).toBeInTheDocument();
    expect(within(await section('Podium')).queryByText('Toi')).not.toBeInTheDocument();
    // Julie alone is ranked, on the podium: nothing follows.
    expect(screen.queryByRole('region', { name: 'Suite du classement' })).not.toBeInTheDocument();
  });

  it('shows only the participants who abandoned when no one is ranked', async () => {
    answer();
    leaderboard([
      { type: 'cumulative_time', ranked_count: 0, entries: [entry('leo', null, null)] },
    ]);
    renderAt(`/challenges/${id}?category=cumulative_time`);

    expect(within(await section('Éliminés')).getByText('leo')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Podium' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Suite du classement' })).not.toBeInTheDocument();
  });

  it('shows each category with its own value, the choice kept in the address', async () => {
    // No « Où tu en es » for a visitor: a selector chooses the category.
    answer({ my_role: 'outsider', my_status: null });
    leaderboard(threeCategories);
    const router = renderAt(`/challenges/${id}`);

    const categories = within(
      await screen.findByRole('group', { name: 'Catégorie du classement' }),
    );
    // The overall ranking first, open by default (decision of 2026-12-07).
    expect(categories.getByRole('button', { name: 'Général' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    fireEvent.click(categories.getByRole('button', { name: 'Distance cumulée' }));
    expect(within(await section('Podium')).getByText('12,5 km')).toBeInTheDocument();
    expect(router.state.location.search).toBe('?category=cumulative_distance');

    fireEvent.click(categories.getByRole('button', { name: 'Course avec élimination' }));
    expect(within(await section('Podium')).getByText('8 km')).toBeInTheDocument();
  });

  it('names the reference sport of a cycling challenge in its tabs, not in its km', async () => {
    answer({
      my_role: 'outsider',
      my_status: null,
      reference_sport: 'ride',
      categories: [
        { type: 'cumulative_time', position: 1, params: {} },
        { type: 'cumulative_distance', position: 2, params: {} },
        { type: 'elimination', position: 3, params: { sport: 'ride', step_meters: 10_000 } },
      ],
    });
    leaderboard(threeCategories);
    renderAt(`/challenges/${id}?category=cumulative_distance`);

    expect(within(await section('Podium')).getByText('12,5 km')).toBeInTheDocument();
    const categories = within(screen.getByRole('group', { name: 'Catégorie du classement' }));
    expect(categories.getByRole('button', { name: 'Vélo avec élimination' })).toBeInTheDocument();
  });

  describe('WOD', () => {
    // The user, third of the men and last of the scratch, on its second page.
    const mine = { ...entry('marie_92', 3, 97, mockMe.id), provisional_points: 33 };
    const ranking = (division: 'men' | 'women' | 'scratch', entries: LeaderboardEntry[]) =>
      ({ type: 'wod', division, ranked_count: entries.length, entries }) as const;
    const others = Array.from({ length: 14 }, (_, index) =>
      entry(`athlete${index}`, index + 1, 200 - index),
    );

    beforeEach(() => {
      answer(crossfit);
      leaderboard([
        ranking('men', [
          entry('marc', 1, 134),
          entry('hugo', 1, 134),
          mine,
          entry('leo', null, null),
        ]),
        ranking('women', []),
        ranking('scratch', [...others, { ...mine, rank: 15, value: 60 }]),
      ]);
    });

    it.each([
      ['fr', 'Hommes', 'Femmes', 'pts provisoires', "Personne n'est encore dans ce classement."],
      ['en', 'Men', 'Women', 'pts provisional', 'No one is in this ranking yet.'],
    ])('ranks each division (%s)', async (language, men, women, provisional, empty) => {
      const rule = /^(Les points d'une semaine sont acquis|A week's points are secured)/;
      server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language })));
      renderAt(`/challenges/${id}?category=wod`);

      // Opened on the division of the user, without a choice, in a group named for it.
      const legend = /^(Division du classement|Leaderboard division)$/;
      const divisions = within(await screen.findByRole('group', { name: legend }));
      expect(await divisions.findByRole('radio', { name: men })).toBeChecked();
      await screen.findByText('hugo');
      const podium = within(await section('Podium')).getAllByRole('listitem');
      expect(podium).toHaveLength(3);
      expect(podium[1]).toHaveTextContent(/^1(er|st)(ex æquo|tied)/);
      expect(podium[2]).toHaveTextContent(`97 pts + 33 ${provisional}`);
      expect(screen.getByText(rule)).toBeInTheDocument();
      expect(screen.getByText('leo').closest('li')).toHaveTextContent(/(A abandonné|Abandoned)$/);

      fireEvent.click(screen.getByRole('radio', { name: women }));
      expect(await screen.findByText(empty)).toBeInTheDocument();
      expect(screen.queryByText(rule)).not.toBeInTheDocument();
    });

    it.each([
      ['fr', 'Général', 'Semaine', /provisoires jusqu'à 7.h/, 'Ils sont acquis.'],
      ['en', 'Overall', 'Week', /provisional until 7 a\.m\./, 'They are secured.'],
    ])('ranks a started week (%s)', async (language, general, name, provisional, locked) => {
      server.use(
        http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language })),
        http.get('*/api/v1/challenges/:challengeId/leaderboard', ({ request }) => {
          const week = new URL(request.url).searchParams.get('week');
          const leader = entry(week ? `week${week}` : 'overall', 1, 25);
          return HttpResponse.json(served(request, [ranking('scratch', [leader])]));
        }),
      );
      // A week not started yet opens the general ranking.
      const router = renderAt(`/challenges/${id}?category=wod&division=scratch&week=4`);
      expect(await screen.findByText('overall')).toBeInTheDocument();
      expect(screen.getByRole('radio', { name: general })).toBeChecked();

      fireEvent.click(screen.getByRole('radio', { name: `${name} 3` }));
      expect(await screen.findByText('week3')).toBeInTheDocument();
      expect(screen.getByText(provisional)).toBeInTheDocument();
      expect(router.state.location.search).toContain('week=3');

      // A past week, of the address.
      await act(() => router.navigate(`/challenges/${id}?category=wod&division=scratch&week=1`));
      expect(await screen.findByText('week1')).toBeInTheDocument();
      expect(screen.getByRole('radio', { name: `${name} 1` })).toBeChecked();
      expect(screen.getByText(new RegExp(locked))).toBeInTheDocument();

      fireEvent.click(screen.getByRole('radio', { name: general }));
      expect(await screen.findByText('overall')).toBeInTheDocument();
      expect(router.state.location.search).not.toContain('week');
    });

    it('chooses a past week by its chip, kept for another division and the next page', async () => {
      const asked: Record<string, string>[] = [];
      server.use(
        http.get('*/api/v1/challenges/:challengeId/leaderboard', ({ request }) => {
          const query = new URL(request.url).searchParams;
          if (query.has('limit')) {
            query.delete('limit');
            asked.push(Object.fromEntries(query));
          }
          return undefined;
        }),
      );
      renderAt(`/challenges/${id}?category=wod&division=men`);
      const weekRadio = await screen.findByRole('radio', { name: 'Semaine 3' });
      const weekChips = () => screen.queryByRole('group', { name: 'Semaines du défi' });
      expect(weekChips()).not.toBeInTheDocument();

      fireEvent.click(weekRadio);
      const chips = within(await screen.findByRole('group', { name: 'Semaines du défi' }));
      // Week 4 has not started.
      expect(chips.getAllByRole('button').map((chip) => chip.textContent)).toEqual([
        'S1',
        'S2',
        'S3',
      ]);
      expect(chips.getByRole('button', { name: 'S3' })).toHaveAttribute('aria-pressed', 'true');

      fireEvent.click(chips.getByRole('button', { name: 'S1' }));
      expect(await screen.findByRole('radio', { name: 'Semaine 1' })).toBeChecked();
      expect(chips.getByRole('button', { name: 'S1' })).toHaveAttribute('aria-pressed', 'true');
      await waitFor(() =>
        expect(asked.at(-1)).toEqual({ category: 'wod', division: 'men', week: '1' }),
      );

      const scratch = { category: 'wod', division: 'scratch', week: '1' };
      fireEvent.click(screen.getByRole('radio', { name: 'Scratch' }));
      await waitFor(() => expect(asked.at(-1)).toEqual(scratch));
      fireEvent.click(await screen.findByRole('button', { name: 'Charger plus' }));
      await waitFor(() => expect(asked.at(-1)).toEqual({ ...scratch, cursor: '10' }));
    });

    it('offers no chips when a single week has started', async () => {
      answer({ ...crossfit, current_week: 1 });
      renderAt(`/challenges/${id}?category=wod&division=men&week=1`);
      expect(await screen.findByRole('radio', { name: 'Semaine 1' })).toBeChecked();
      expect(screen.queryByRole('group', { name: 'Semaines du défi' })).not.toBeInTheDocument();
    });

    it('opens the last week of a finished challenge', async () => {
      answer({ ...crossfit, status: 'finished', current_week: null });
      renderAt(`/challenges/${id}?category=wod&division=scratch`);
      fireEvent.click(await screen.findByRole('radio', { name: 'Semaine 4' }));
      expect(
        await screen.findByText(/^Ici, le rang porte sur les points de la semaine 4/),
      ).toBeVisible();
      const chips = within(screen.getByRole('group', { name: 'Semaines du défi' }));
      expect(chips.getAllByRole('button')).toHaveLength(4);
    });

    it('pages the scratch, with the line of the user before its page', async () => {
      renderAt(`/challenges/${id}?category=wod&division=scratch`);
      expect(await screen.findByRole('radio', { name: 'Scratch' })).toBeChecked();

      const rest = within(await section('Suite du classement'));
      expect(rest.getAllByRole('listitem')).toHaveLength(11);
      expect(rest.getByText('Toi').closest('li')).toHaveTextContent('60 pts');
      fireEvent.click(screen.getByRole('button', { name: 'Charger plus' }));
      await waitFor(() => expect(rest.getAllByRole('listitem')).toHaveLength(12));
    });

    it.each([
      ['', 'Hommes', ['men']],
      ['&division=women', 'Femmes', ['women']],
    ])(
      'waits for the whole leaderboard, then ranks the division of the user or of the address (%s)',
      async (address, shown, after) => {
        const asked: (string | null)[] = [];
        let release: () => void = () => undefined;
        const released = new Promise<void>((resolve) => (release = resolve));
        server.use(
          http.get('*/api/v1/challenges/:challengeId/leaderboard', async ({ request }) => {
            const query = new URL(request.url).searchParams;
            if (query.has('limit')) asked.push(query.get('division'));
            else await released;
            return HttpResponse.json(
              served(request, [ranking('men', [mine]), ranking('women', [])]),
            );
          }),
        );
        renderAt(`/challenges/${id}?category=wod${address}`);

        // The ranking shown waits for the whole leaderboard: the cards and the user's division.
        await screen.findByRole('status', { busy: true });
        expect(screen.queryByRole('heading', { name: 'Classement · WOD' })).toBeNull();
        expect(asked).toEqual([]);
        release();
        expect(await screen.findByRole('radio', { name: shown })).toBeChecked();
        await waitFor(() => expect(asked).toEqual(after));
      },
    );

    describe('by WOD', () => {
      const wodId = (suffix: string) => `00000000-0000-4000-8000-0000000000${suffix}`;
      const wod = (suffix: string, day: string, title: string | null) => ({
        id: wodId(suffix),
        day,
        title,
        description: 'Pour le temps',
        format: 'for_time',
      });
      // Weeks 1 and 3 have WODs, week 2 none.
      const wods = [
        wod('f1', '2026-11-03', 'Murph'),
        wod('f2', '2026-11-17', 'Fran'),
        wod('f3', '2026-11-19', null),
        // A second WOD of Tuesday, created after: under the same day.
        wod('f4', '2026-11-17', 'Grace'),
      ];
      const ranking = (suffix: string) => `/challenges/${id}/program/${wodId(suffix)}/ranking`;

      beforeEach(() => {
        answer({ ...crossfit, my_role: 'participant', my_status: 'active' });
        server.use(
          http.get('*/api/v1/challenges/:challengeId/wods', () => HttpResponse.json({ wods })),
        );
      });

      it.each([
        [
          'fr',
          'Par WOD',
          'Semaine',
          ['mardi 17 nov.', 'jeudi 19 nov.'],
          'Pas de WOD en semaine 2.',
        ],
        ['en', 'By WOD', 'Week', ['Tuesday, Nov 17', 'Thursday, Nov 19'], 'No WOD in week 2.'],
      ])('lists the WODs of a started week (%s)', async (language, byWod, name, days, none) => {
        server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language })));
        const router = renderAt(`/challenges/${id}?category=wod&division=men`);

        fireEvent.click(await screen.findByRole('radio', { name: byWod }));
        // The current week, its WODs under their day, each opening its ranking.
        const headings = await screen.findAllByRole('heading', { level: 3, name: /nov/i });
        expect(headings.map((heading) => heading.textContent)).toEqual(days);
        const links = screen.getAllByRole('link', { name: /^(Fran|Grace|For Time)$/ });
        expect(links.map((link) => link.getAttribute('href'))).toEqual([
          ranking('f2'),
          ranking('f4'),
          ranking('f3'),
        ]);
        // Each WOD's ranking chooses its division.
        expect(screen.queryByRole('radio', { name: 'Scratch' })).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /^[SW]2$/ }));
        expect(await screen.findByText(none)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /^[SW]1$/ }));
        expect(await screen.findByRole('link', { name: /Murph/ })).toHaveAttribute(
          'href',
          ranking('f1'),
        );
        const address = () => new URLSearchParams(router.state.location.search);
        expect(address().get('week')).toBe('1');
        expect(address().get('view')).toBe('wods');

        // The week chosen stays for « Semaine ».
        fireEvent.click(screen.getByRole('radio', { name: `${name} 1` }));
        expect(await screen.findByRole('radio', { name: 'Scratch' })).toBeInTheDocument();
        expect(address().get('week')).toBe('1');
        expect(address().has('view')).toBe(false);
      });

      it('retries the WODs that failed to load', async () => {
        let failed = false;
        server.use(
          http.get('*/api/v1/challenges/:challengeId/wods', () => {
            if (failed) return undefined;
            failed = true;
            return HttpResponse.json({ code: 'internal_error' }, { status: 500 });
          }),
        );
        renderAt(`/challenges/${id}?category=wod&division=men&view=wods`);

        fireEvent.click(await screen.findByRole('button', { name: 'Réessayer' }));
        expect(await screen.findByRole('link', { name: /Fran/ })).toBeInTheDocument();
      });

      it('lists the WODs, which show no division, when the whole leaderboard fails', async () => {
        wholeFailsOnce();
        renderAt(`/challenges/${id}?category=wod&view=wods`);

        expect(await screen.findByRole('link', { name: /Fran/ })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Réessayer' })).not.toBeInTheDocument();
      });

      it('is not offered to a visitor, who cannot read the program', async () => {
        answer(crossfit);
        renderAt(`/challenges/${id}?category=wod&division=men&view=wods`);

        expect(await screen.findByText('hugo')).toBeInTheDocument();
        expect(screen.getByRole('radio', { name: 'Général' })).toBeChecked();
        expect(screen.queryByRole('radio', { name: 'Par WOD' })).not.toBeInTheDocument();
      });
    });

    /** The whole leaderboard fails once, then loads; the rankings by page load. */
    function wholeFailsOnce() {
      let failed = false;
      server.use(
        http.get('*/api/v1/challenges/:challengeId/leaderboard', ({ request }) => {
          if (new URL(request.url).searchParams.has('limit') || failed) return undefined;
          failed = true;
          return HttpResponse.json({ code: 'internal_error' }, { status: 500 });
        }),
      );
    }

    it.each(['', '&division=all'])(
      'never guesses the user’s division when the whole leaderboard fails (%s)',
      async (address) => {
        wholeFailsOnce();
        renderAt(`/challenges/${id}?category=wod${address}`);

        // An error with a retry, never the scratch instead (decision of 2026-12-08).
        fireEvent.click(await screen.findByRole('button', { name: 'Réessayer' }));
        expect(await screen.findByRole('radio', { name: 'Hommes' })).toBeChecked();
        expect(await screen.findByText('hugo')).toBeInTheDocument();
      },
    );

    it('shows the division of the address when the whole leaderboard fails', async () => {
      wholeFailsOnce();
      renderAt(`/challenges/${id}?category=wod&division=scratch`);

      expect(await screen.findByRole('radio', { name: 'Scratch' })).toBeChecked();
      expect(await screen.findByText('athlete0')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Réessayer' })).not.toBeInTheDocument();
    });
  });

  it('shows two categories only, as the challenge has them', async () => {
    answer({ my_role: 'outsider', my_status: null, ...timeAnd('elimination') });
    leaderboard([
      { type: 'cumulative_time', ranked_count: 0, entries: time },
      { type: 'elimination', ranked_count: 0, entries: [entry('hugo', 1, 8_000)] },
    ]);
    renderAt(`/challenges/${id}`);

    const categories = within(
      await screen.findByRole('group', { name: 'Catégorie du classement' }),
    );
    expect(categories.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Général',
      'Temps cumulé',
      'Course avec élimination',
    ]);
  });

  it('shows the meters climbed of the total elevation gain, ties sharing a rank', async () => {
    answer({ my_role: 'outsider', my_status: null, ...timeAnd('cumulative_elevation') });
    leaderboard([
      { type: 'cumulative_time', ranked_count: 0, entries: time },
      {
        type: 'cumulative_elevation',
        ranked_count: 0,
        entries: [
          entry('julie', 1, 1_250),
          entry('marc', 1, 1_250),
          entry('sofia', 3, 420),
          // Without any elevation gain entered: ranked on 0 m.
          entry('nina', 4, 0),
          entry('leo', null, null),
        ],
      },
    ]);
    renderAt(`/challenges/${id}?category=cumulative_elevation`);

    const podium = within(await section('Podium')).getAllByRole('listitem');
    const [first, second, third] = podium as [HTMLElement, HTMLElement, HTMLElement];
    expect(first).toHaveTextContent('1er');
    expect(first).toHaveTextContent('ex æquo');
    expect(first).toHaveTextContent('1 250 m D+');
    expect(second).toHaveTextContent('1er');
    expect(second).toHaveTextContent('1 250 m D+');
    expect(third).toHaveTextContent('3e');
    expect(third).toHaveTextContent('420 m D+');
    expect(within(await section('Suite du classement')).getByText('0 m D+')).toBeInTheDocument();
    const out = within(await section('Éliminés'));
    expect(out.getByText('A abandonné')).toBeInTheDocument();
    expect(out.queryByText(/m D\+/)).not.toBeInTheDocument();
    // The challenge's page names the categories too: the leaderboard's own words.
    expect(
      within(await section('Classement · D+ cumulé')).getByText(
        'Le dénivelé positif de toutes les activités qui en ont un, tous sports confondus, en mètres réels.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'D+ cumulé' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('offers no total elevation gain to a challenge without it', async () => {
    answer({ my_role: 'outsider', my_status: null });
    leaderboard(threeCategories);
    renderAt(`/challenges/${id}?category=cumulative_elevation`);

    // The address asks for a category the challenge lacks: the default one is shown.
    const categories = within(
      await screen.findByRole('group', { name: 'Catégorie du classement' }),
    );
    expect(categories.queryByRole('button', { name: 'D+ cumulé' })).not.toBeInTheDocument();
    expect(categories.getByRole('button', { name: 'Général' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.queryByText(/m D\+/)).not.toBeInTheDocument();
  });

  it('offers no category choice when the challenge has the cumulative time only', async () => {
    answer({ categories: [{ type: 'cumulative_time', position: 1, params: {} }] });
    leaderboard([{ type: 'cumulative_time', ranked_count: 0, entries: time }]);
    renderAt(`/challenges/${id}?category=cumulative_time`);

    expect(await section('Podium')).toBeInTheDocument();
    expect(
      screen.queryByRole('group', { name: 'Catégorie du classement' }),
    ).not.toBeInTheDocument();
    // Named in the title of its ranking.
    expect(
      screen.getByRole('heading', { level: 2, name: 'Classement · Temps cumulé' }),
    ).toBeInTheDocument();
  });

  it('does not link to the activities for a visitor of a public challenge', async () => {
    answer({ my_role: 'outsider', my_status: null });
    leaderboard(threeCategories);
    renderAt(`/challenges/${id}?category=cumulative_time`);

    const ranking = await section('Classement · Temps cumulé');
    expect(await within(ranking).findByText('julie')).toBeInTheDocument();
    expect(within(ranking).queryByRole('link')).not.toBeInTheDocument();
  });

  it('says when no one is ranked yet', async () => {
    answer();
    leaderboard([
      { type: 'cumulative_time', ranked_count: 0, entries: [] },
      { type: 'cumulative_distance', ranked_count: 0, entries: [] },
      { type: 'elimination', ranked_count: 0, entries: [] },
    ]);
    renderAt(`/challenges/${id}`);

    expect(
      await screen.findByText("Personne n'est encore classé dans ce défi."),
    ).toBeInTheDocument();
    // Not even the empty podium of the overall ranking.
    expect(screen.queryByRole('region', { name: 'Podium' })).not.toBeInTheDocument();
  });

  it('shows the loading state until the leaderboard arrives', async () => {
    answer();
    let release: () => void = () => undefined;
    const sent = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get('*/api/v1/challenges/:challengeId/leaderboard', async ({ request }) => {
        await sent;
        return HttpResponse.json<Leaderboard>(
          served(request, threeCategories, '2026-11-18T15:00:00Z'),
        );
      }),
    );
    renderAt(`/challenges/${id}?category=cumulative_time`);

    // The challenge is shown; its leaderboard is still on the way.
    expect(
      await screen.findByRole('heading', { level: 1, name: summary.title }),
    ).toBeInTheDocument();
    // The page's other statuses (an abandon being sent) are empty.
    expect(screen.getByRole('status', { busy: true })).toBeInTheDocument();
    release();
    expect(await section('Podium')).toBeInTheDocument();
    expect(screen.queryByRole('status', { busy: true })).not.toBeInTheDocument();
  });

  it('offers a retry when the leaderboard cannot load', async () => {
    answer();
    server.use(
      http.get('*/api/v1/challenges/:challengeId/leaderboard', () =>
        HttpResponse.json({ error: { code: 'internal_error', message: 'Boom' } }, { status: 500 }),
      ),
    );
    renderAt(`/challenges/${id}`);

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    leaderboard(threeCategories);
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await section('Podium')).toBeInTheDocument();
  });
});

/** The device in a time zone: the challenge's one, unless said otherwise. */
function deviceIn(timeZone: string) {
  const resolved = Intl.DateTimeFormat.prototype.resolvedOptions;
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(function (
    this: Intl.DateTimeFormat,
  ) {
    return { ...resolved.call(this), timeZone };
  });
}

describe('ChallengeLeaderboard, refresh', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('says when the server computed the leaderboard, in the challenge time zone', async () => {
    deviceIn(summary.timezone);
    answer();
    leaderboard(threeCategories);
    renderAt(`/challenges/${id}`);

    expect(await screen.findByText('Classements mis à jour : 18 nov., 10:00')).toBeInTheDocument();
  });

  it('names the challenge time zone when the device is elsewhere', async () => {
    deviceIn('Europe/Paris');
    answer();
    leaderboard(threeCategories);
    renderAt(`/challenges/${id}`);

    // Named with the end of the week and with the time of the computation.
    expect(
      await screen.findByText(
        'Semaine 3 · se termine dimanche 22 novembre à 23:59, heure de l’Est nord-américain',
      ),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(
        'Classements mis à jour : 18 nov., 10:00, heure de l’Est nord-américain',
      ),
    ).toBeInTheDocument();
  });

  it('says the time of the rows on screen once another category is chosen', async () => {
    deviceIn(summary.timezone);
    answer({ my_role: 'outsider', my_status: null });
    server.use(
      http.get('*/api/v1/challenges/:challengeId/leaderboard', ({ request }) => {
        const later = new URL(request.url).searchParams.get('category') === 'cumulative_distance';
        return HttpResponse.json<Leaderboard>(
          served(request, threeCategories, later ? '2026-11-18T15:05:00Z' : undefined),
        );
      }),
    );
    renderAt(`/challenges/${id}`);
    expect(await screen.findByText('Classements mis à jour : 18 nov., 10:00')).toBeInTheDocument();

    fireEvent.click(await screen.findByRole('button', { name: 'Distance cumulée' }));

    expect(await screen.findByText('Classements mis à jour : 18 nov., 10:05')).toBeInTheDocument();
  });

  it('reloads when the page comes back into view, not before it is stale', async () => {
    deviceIn(summary.timezone);
    // Only the clock is faked: the requests and the rendering keep their timers.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-18T15:00:30Z'));
    answer();
    let computedAt = '2026-11-18T15:00:00Z';
    // The banner's whole leaderboard, and the page of the category shown.
    const calls = { whole: 0, paged: 0 };
    server.use(
      http.get('*/api/v1/challenges/:challengeId/leaderboard', ({ request }) => {
        calls[new URL(request.url).searchParams.has('limit') ? 'paged' : 'whole'] += 1;
        return HttpResponse.json<Leaderboard>(served(request, threeCategories, computedAt));
      }),
    );
    renderAt(`/challenges/${id}`);
    expect(await screen.findByText('Classements mis à jour : 18 nov., 10:00')).toBeInTheDocument();
    await waitFor(() => expect(calls).toEqual({ whole: 1, paged: 1 }));

    const comeBack = () =>
      act(() => void document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
    computedAt = '2026-11-18T15:20:00Z';
    comeBack();
    // Still fresh: no request, the time stays.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(calls).toEqual({ whole: 1, paged: 1 });
    expect(screen.getByText('Classements mis à jour : 18 nov., 10:00')).toBeInTheDocument();

    vi.setSystemTime(new Date('2026-11-18T15:20:30Z'));
    comeBack();
    expect(await screen.findByText('Classements mis à jour : 18 nov., 10:20')).toBeInTheDocument();
    await waitFor(() => expect(calls).toEqual({ whole: 2, paged: 2 }));
  });
});

describe('ChallengeLeaderboard, finished challenge', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const finished = { status: 'finished', current_week: null, week_ends_at: null } as const;
  // The lock of the last week, Monday 30 November at 7:00 in Montréal.
  const LOCKED = '2026-11-30T12:00:00Z';

  it('says the results are final, with the last day and its year in the challenge time zone', async () => {
    deviceIn(summary.timezone);
    answer(finished);
    leaderboard(threeCategories, LOCKED);
    renderAt(`/challenges/${id}?category=cumulative_time`);

    expect(
      await screen.findByText("Résultats définitifs : le défi s'est terminé le 29 nov. 2026"),
    ).toBeInTheDocument();
    // Frozen: no update time to follow.
    expect(screen.queryByText(/mis à jour/)).not.toBeInTheDocument();
    expect(within(await section('Podium')).getAllByRole('listitem')).toHaveLength(3);
  });

  it('shows the frozen meters of the total elevation gain once the challenge is finished', async () => {
    deviceIn(summary.timezone);
    answer({ ...finished, ...timeAnd('cumulative_elevation') });
    leaderboard(
      [
        { type: 'cumulative_time', ranked_count: 0, entries: time },
        {
          type: 'cumulative_elevation',
          ranked_count: 2,
          entries: [entry('julie', 1, 2_300), entry('marc', 2, 900)],
        },
      ],
      LOCKED,
    );
    renderAt(`/challenges/${id}?category=cumulative_elevation`);

    expect(
      await screen.findByText("Résultats définitifs : le défi s'est terminé le 29 nov. 2026"),
    ).toBeInTheDocument();
    expect(within(await section('Podium')).getByText('2 300 m D+')).toBeInTheDocument();
  });

  it('names the challenge time zone when the device is elsewhere', async () => {
    deviceIn('Europe/Paris');
    answer(finished);
    leaderboard(threeCategories, LOCKED);
    renderAt(`/challenges/${id}`);

    expect(
      await screen.findByText(
        "Résultats définitifs : le défi s'est terminé le 29 nov. 2026, heure de l’Est nord-américain",
      ),
    ).toBeInTheDocument();
  });

  // The whole page is rendered: the participation block is under test too.
  it.each([
    ['an active participant', { my_role: 'participant', my_status: 'active' }],
    ['a visitor', { my_role: 'outsider', my_status: null }],
  ] as const)('offers neither joining nor abandoning to %s, read only', async (_, detail) => {
    deviceIn(summary.timezone);
    answer({ ...finished, ...detail, can_join: false });
    leaderboard(threeCategories, LOCKED);
    renderAt(`/challenges/${id}`);

    expect(await screen.findByText(/Résultats définitifs/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Rejoindre le défi' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Abandonner le défi' })).not.toBeInTheDocument();
  });

  it.each([
    ['America/Montreal', ''],
    ['Europe/Paris', ', heure de l’Est nord-américain'],
  ])('says when the results become final until the last week locks (%s)', async (device, zone) => {
    deviceIn(device);
    answer(finished);
    leaderboard(threeCategories, '2026-11-30T11:59:59Z');
    renderAt(`/challenges/${id}`);

    expect(
      await screen.findByText(
        `Le défi s'est terminé le 29 nov. 2026. Les résultats deviennent définitifs lundi 30 novembre à 07 h${zone}.`,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Résultats définitifs/)).not.toBeInTheDocument();
  });

  it('says nothing of the results when the leaderboard fails', async () => {
    deviceIn(summary.timezone);
    answer(finished);
    server.use(
      http.get('*/api/v1/challenges/:challengeId/leaderboard', () =>
        HttpResponse.json({ error: { code: 'internal_error', message: '' } }, { status: 500 }),
      ),
    );
    renderAt(`/challenges/${id}`);

    expect(await screen.findByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
    expect(screen.getByText("Le défi s'est terminé le 29 nov. 2026.")).toBeInTheDocument();
    expect(screen.queryByText(/définitifs/)).not.toBeInTheDocument();
  });

  it('shows no final mention while the challenge is ongoing', async () => {
    answer({ status: 'ongoing' });
    leaderboard(threeCategories);
    renderAt(`/challenges/${id}`);

    expect(await screen.findByText(/mis à jour/)).toBeInTheDocument();
    expect(screen.queryByText(/Résultats définitifs/)).not.toBeInTheDocument();
  });
});

describe('ChallengeLeaderboard, elimination', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const at = `/challenges/${id}?category=elimination`;
  const board = () => section('Classement · Course avec élimination');

  it('shows each live status with its icon, the minimum, the distance run and the week end', async () => {
    answer({ current_week: 3 });
    leaderboard([
      {
        type: 'elimination',
        ranked_count: 0,
        entries: [
          runner('julie', 4, 30_000, {
            status: 'reached',
            minimum_meters: 10_000,
            distance_meters: 12_000,
            progress_meters: 43_000,
          }),
          runner('marc', 5, 25_000, {
            status: 'in_progress',
            minimum_meters: 10_000,
            distance_meters: 4_500,
            progress_meters: 0,
          }),
          runner('sofia', 6, 20_000, {
            status: 'at_risk',
            minimum_meters: 9_000,
            distance_meters: 2_000,
            progress_meters: 10_000,
          }),
        ],
      },
    ]);
    renderAt(at);

    const rows = within(await section('Suite du classement')).getAllByRole('listitem');
    const [reached, running, risk] = rows as [HTMLElement, HTMLElement, HTMLElement];
    for (const [row, label, progress, total] of [
      [reached, 'Objectif atteint', '12 km sur 10 km cette semaine', '+43 km de progression'],
      [running, 'En cours', '4,5 km sur 10 km cette semaine', '0 km de progression'],
      [risk, 'À risque', '2 km sur 9 km cette semaine', '+10 km de progression'],
    ] as const) {
      // Never the colour alone: a label with its icon.
      const pill = within(row).getByText(label);
      expect(pill.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
      expect(pill.querySelector('svg')).not.toHaveClass('max-md:hidden');
      expect(within(row).getByText(progress)).toBeInTheDocument();
      // The score that ranks a survivor is its value, signed, as the server gives it.
      expect(row).toHaveTextContent(total);
    }
    // Its cumulated km under the bar.
    expect(within(reached).getByText('30 km au total')).toBeInTheDocument();
    expect(risk.firstElementChild).toHaveClass('border-risk-border');
    expect(reached.firstElementChild).not.toHaveClass('border-risk-border');
    expect(
      // The hour of the challenge's time zone, whatever the device's, in the page's banner.
      screen.getByText(/^Semaine 3 · se termine dimanche 22 novembre à 23:59/),
    ).toBeInTheDocument();
  });

  /** Three survivors, three in a double-or-nothing week (20 km), one eliminated. */
  const withDoubles = () => [
    {
      type: 'elimination' as const,
      ranked_count: 6,
      entries: [
        runner('julie', 1, 40_000, {
          status: 'reached',
          minimum_meters: 10_000,
          progress_meters: 5_000,
        }),
        runner('marc', 2, 35_000, { status: 'reached', minimum_meters: 10_000 }),
        runner('sofia', 3, 30_000, { status: 'reached', minimum_meters: 10_000 }),
        ...(
          [
            ['kevin', 'reached', 20_400],
            ['hugo', 'at_risk', 14_200],
            ['sam', 'in_progress', 9_800],
          ] as const
        ).map(([pseudo, status, distance], index) =>
          runner(pseudo, 4 + index, 25_000, {
            status,
            minimum_meters: 20_000,
            distance_meters: distance,
            progress_meters: 12_000,
            double_or_nothing: true,
          }),
        ),
        runner('theo', 7, 5_000, { status: 'eliminated', eliminated_week: 2 }),
      ],
    },
  ];

  it('groups the double-or-nothing weeks between the survivors and the eliminated', async () => {
    answer({ current_week: 4 });
    leaderboard(withDoubles());
    renderAt(at);

    const group = await section('En sursis');
    expect(
      within(group).getByText(
        "Quitte ou double cette semaine : le double de l'objectif manqué, sinon c'est l'élimination.",
      ),
    ).toBeInTheDocument();
    const rows = within(group).getAllByRole('listitem') as [HTMLElement, HTMLElement, HTMLElement];
    for (const [row, rank, label, progress] of [
      [rows[0], '4', 'Objectif atteint', '20,4 km sur 20 km pour rester en lice'],
      [rows[1], '5', 'À risque', '14,2 km sur 20 km pour rester en lice'],
      [rows[2], '6', 'En cours', '9,8 km sur 20 km pour rester en lice'],
    ] as const) {
      // Its mark beside the usual status, each with its icon (never the colour alone).
      expect(within(row).getByText('Quitte ou double').querySelector('svg')).toBeInTheDocument();
      expect(within(row).getByText(label)).toBeInTheDocument();
      expect(within(row).getByText(progress)).toBeInTheDocument();
      // The server's rank, then the avatar's initials.
      expect(row).toHaveTextContent(new RegExp(`^${rank}[A-Z]`));
      // Its km stay the value, its progress under the bar (it does not rank).
      expect(within(row).getByText('25 km')).toBeInTheDocument();
      expect(within(row).getByText('+12 km de progression')).toBeInTheDocument();
      expect(row).not.toHaveTextContent('au total');
    }
    // The survivors keep the podium and their week; the eliminated stay apart.
    const podium = within(await section('Podium')).getAllByRole('listitem');
    expect(podium.map((card) => card.textContent)).toEqual([
      expect.stringContaining('julie'),
      expect.stringContaining('marc'),
      expect.stringContaining('sofia'),
    ]);
    for (const card of podium) {
      expect(within(card).getByText('0 km sur 10 km cette semaine')).toBeInTheDocument();
      expect(card).not.toHaveTextContent('Quitte ou double');
    }
    expect(within(await section('Éliminés')).getByText('Éliminé en semaine 2')).toBeInTheDocument();
  });

  it('keeps a double-or-nothing week off the podium, with fewer than 3 survivors', async () => {
    answer({ current_week: 4 });
    leaderboard([
      {
        type: 'elimination',
        ranked_count: 2,
        entries: [
          runner('julie', 1, 40_000, { status: 'reached', minimum_meters: 10_000 }),
          runner('kevin', 2, 25_000, {
            status: 'in_progress',
            minimum_meters: 20_000,
            double_or_nothing: true,
          }),
        ],
      },
    ]);
    renderAt(at);

    expect(within(await section('Podium')).getAllByRole('listitem')).toHaveLength(1);
    expect(within(await section('En sursis')).getByText('kevin')).toBeInTheDocument();
  });

  it('has no double-or-nothing group without anyone in one', async () => {
    answer({ current_week: 3 });
    leaderboard([
      {
        type: 'elimination',
        ranked_count: 0,
        entries: [runner('julie', 1, 30_000, { status: 'reached', minimum_meters: 10_000 })],
      },
    ]);
    renderAt(at);

    expect(await section('Podium')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'En sursis' })).not.toBeInTheDocument();
    expect(screen.queryByText('Quitte ou double')).not.toBeInTheDocument();
  });

  it('shows the double-or-nothing week in English', async () => {
    server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language: 'en' })));
    answer({ current_week: 4 });
    leaderboard(withDoubles());
    renderAt(at);

    const row = within(await section('On reprieve')).getAllByRole('listitem')[1] as HTMLElement;
    expect(within(row).getByText('Double or nothing')).toBeInTheDocument();
    expect(within(row).getByText('14.2 km of 20 km to stay in')).toBeInTheDocument();
    const first = within(await section('Podium')).getAllByRole('listitem')[0] as HTMLElement;
    expect(first).toHaveTextContent('+5 km of progress');
    expect(within(first).getByText('40 km in total')).toBeInTheDocument();
  });

  it('shows as value of each survivor of the podium the score that ranks them', async () => {
    answer({ current_week: 3 });
    leaderboard([
      {
        type: 'elimination',
        ranked_count: 0,
        entries: [
          runner('julie', 1, 30_000, { progress_meters: 43_000 }),
          runner('marc', 2, 35_000, { progress_meters: 0 }),
          runner('sofia', 3, 20_000, { progress_meters: 2_500 }),
        ],
      },
    ]);
    renderAt(at);

    const podium = within(await section('Podium')).getAllByRole('listitem');
    const [first, second, third] = podium as [HTMLElement, HTMLElement, HTMLElement];
    for (const [card, progress, total] of [
      [first, '+43 km de progression', '30 km au total'],
      [second, '0 km de progression', '35 km au total'],
      [third, '+2,5 km de progression', '20 km au total'],
    ] as const) {
      // The score that ranks is the value; the cumulated km are written under it.
      expect(card).toHaveTextContent(progress);
      expect(within(card).getByText(total)).toBeInTheDocument();
    }
    // No sign for a zero progress.
    expect(second).not.toHaveTextContent('+0');
  });

  it("shows each podium survivor's week: status with its icon, minimum, bar and total", async () => {
    answer({ current_week: 3 });
    leaderboard([
      {
        type: 'elimination',
        ranked_count: 0,
        entries: [
          runner('julie', 1, 30_000, {
            status: 'reached',
            minimum_meters: 10_000,
            distance_meters: 15_100,
            progress_meters: 43_000,
          }),
          runner('marc', 2, 35_000, {
            status: 'in_progress',
            minimum_meters: 18_000,
            distance_meters: 0,
            progress_meters: 37_000,
          }),
          runner('sofia', 3, 20_000, {
            status: 'at_risk',
            minimum_meters: 13_000,
            distance_meters: 9_400,
            progress_meters: 31_000,
          }),
        ],
      },
    ]);
    renderAt(at);

    const podium = within(await section('Podium')).getAllByRole('listitem');
    const [first, second, third] = podium as [HTMLElement, HTMLElement, HTMLElement];
    for (const [card, label, week, total, share] of [
      [first, 'Objectif atteint', '15,1 km sur 10 km cette semaine', '30 km au total', '100%'],
      [second, 'En cours', '0 km sur 18 km cette semaine', '35 km au total', '0%'],
      [
        third,
        'À risque',
        '9,4 km sur 13 km cette semaine',
        '20 km au total',
        `${(9_400 / 13_000) * 100}%`,
      ],
    ] as const) {
      // Never the colour alone: its label, and its icon from a tablet on
      // (the card is too narrow on a phone).
      const pill = within(card).getByText(label);
      expect(pill.querySelector('svg')).toHaveClass('max-md:hidden');
      expect(within(card).getByText(week)).toBeInTheDocument();
      // The bar, filled with the share of the minimum done.
      expect(card.querySelector('[aria-hidden="true"] > span')).toHaveStyle({ width: share });
      // The cumulated km stay under the bar, the progress stays the value.
      expect(within(card).getByText(total)).toBeInTheDocument();
    }
    expect(first).toHaveTextContent('+43 km de progression');
  });

  it('keeps the podium of a week 1 that is not judged without minimum nor status', async () => {
    answer({ current_week: 1, elimination_first_week_minimum_meters: null });
    leaderboard([
      {
        type: 'elimination',
        ranked_count: 0,
        entries: [runner('julie', 1, 6_000, { distance_meters: 6_000, progress_meters: 0 })],
      },
    ]);
    renderAt(at);

    const card = within(await section('Podium')).getAllByRole('listitem')[0] as HTMLElement;
    expect(card).toHaveTextContent('0 km de progression');
    expect(within(card).getByText('6 km au total')).toBeInTheDocument();
    expect(card).not.toHaveTextContent(/cette semaine|En cours|À risque|Objectif atteint/);
  });

  it('shows no score on the podium when the server gives none, nor in another category', async () => {
    // An outsider, so the tabs choose the category (no cards of their own).
    answer({ my_role: 'outsider', my_status: null, current_week: 3, ...timeAnd('elimination') });
    leaderboard([
      { type: 'cumulative_time', ranked_count: 0, entries: time },
      {
        type: 'elimination',
        ranked_count: 0,
        entries: [runner('julie', 1, 30_000, { progress_meters: null })],
      },
    ]);
    renderAt(at);

    const podium = await section('Podium');
    expect(within(podium).getByText('30 km')).toBeInTheDocument();
    expect(within(podium).queryByText(/de progression/)).not.toBeInTheDocument();

    const categories = within(screen.getByRole('group', { name: 'Catégorie du classement' }));
    fireEvent.click(categories.getByRole('button', { name: 'Temps cumulé' }));
    expect(await within(await section('Podium')).findByText('sofia')).toBeInTheDocument();
    expect(screen.queryByText(/de progression/)).not.toBeInTheDocument();
    expect(screen.queryByText(/cette semaine/)).not.toBeInTheDocument();
  });

  it.each([
    ['America/Montreal', /^Semaine 3 · se termine dimanche 22 novembre à 23:59$/],
    ['Europe/Paris', /^Semaine 3 · se termine dimanche 22 novembre à 23:59, \S/],
  ])(
    'names the time zone of the week end only when the device is elsewhere (%s)',
    async (device, text) => {
      const resolved = Intl.DateTimeFormat.prototype.resolvedOptions;
      vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(function (
        this: Intl.DateTimeFormat,
      ) {
        return { ...resolved.call(this), timeZone: device };
      });
      answer({ current_week: 3 });
      leaderboard([
        {
          type: 'elimination',
          ranked_count: 0,
          entries: [runner('julie', 1, 30_000, { status: 'reached', minimum_meters: 10_000 })],
        },
      ]);
      renderAt(at);

      expect(await screen.findByText(text)).toBeInTheDocument();
    },
  );

  it('explains how the minimum moves, with the X of the challenge', async () => {
    answer({ current_week: 3 });
    leaderboard([
      {
        type: 'elimination',
        ranked_count: 0,
        entries: [runner('julie', 1, 30_000, { status: 'reached', minimum_meters: 10_000 })],
      },
    ]);
    renderAt(at);

    expect(
      await screen.findByText(
        'Le minimum de la semaine suivante = ta distance de cette semaine + 2 km. Si tu fais plus que le minimum, ta distance devient la nouvelle base.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Un premier minimum manqué donne un quitte ou double : la semaine suivante, il faut le double de l'objectif manqué. Réussi, le minimum d'après revient à l'objectif manqué + 2 km ; manqué, c'est l'élimination. Une seule chance par défi : un deuxième minimum manqué, ou celui de la dernière semaine, élimine directement. La semaine manquée et celle du quitte ou double ne te donnent aucune médaille d'élimination.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Ta semaine de départ est la semaine 1, ou celle de ton arrivée. Chaque semaine suivante, les km au-dessus de la semaine d'avant s'ajoutent à ta progression ; une semaine en dessous ne retire rien. La semaine manquée et celle du quitte ou double ne comptent pas. Quand le double est réussi, la semaine d'après se mesure contre l'objectif manqué. À progression égale, le plus de km cumulés passe devant.",
      ),
    ).toBeInTheDocument();
  });

  it('explains the double or nothing in English', async () => {
    server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language: 'en' })));
    answer({ current_week: 3 });
    leaderboard([
      {
        type: 'elimination',
        ranked_count: 0,
        entries: [runner('julie', 1, 30_000, { status: 'reached', minimum_meters: 10_000 })],
      },
    ]);
    renderAt(at);

    expect(
      await screen.findByText(
        "A first missed minimum gives a double or nothing: the next week, you need twice the missed target. Make it and the following minimum goes back to the missed target + 2 km; miss it and you are eliminated. One chance per challenge: a second missed minimum, or the last week's, eliminates you directly. The missed week and the double-or-nothing week give you no elimination medal.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Your starting week is week 1, or the week you joined. Each following week, the km above the previous week add to your progress; a week below it takes nothing away. The missed week and the double-or-nothing week do not count. Once the double is made, the week after is measured against the missed target. With equal progress, the most total km comes first.',
      ),
    ).toBeInTheDocument();
  });

  it('says nothing of the total progress for a challenge ranked by cumulated km', async () => {
    answer({ current_week: 3, elimination_ranking: 'cumulative_distance' });
    leaderboard([
      {
        type: 'elimination',
        ranked_count: 0,
        entries: [runner('julie', 1, 30_000, { status: 'reached', minimum_meters: 10_000 })],
      },
    ]);
    renderAt(at);

    expect(await screen.findByText(/Le minimum de la semaine suivante/)).toBeInTheDocument();
    expect(screen.queryByText(/^Ta semaine de départ/)).not.toBeInTheDocument();
    expect(screen.queryByText(/La plus forte progression gagne/)).not.toBeInTheDocument();
    // Its km stay the value (no progress from the server).
    expect(within(await section('Podium')).getByText('30 km')).toBeInTheDocument();
    expect(screen.queryByText(/de progression|au total/)).not.toBeInTheDocument();
  });

  it('shows the minimum of week 1 the challenge judges, and who is not held to it', async () => {
    answer({ current_week: 1 });
    leaderboard([
      {
        type: 'elimination',
        ranked_count: 0,
        entries: [
          runner('julie', 4, 400, {
            status: 'in_progress',
            minimum_meters: 1_000,
            distance_meters: 400,
            progress_meters: 0,
          }),
        ],
      },
    ]);
    renderAt(at);

    // The rule, above the ranking and in the list of categories.
    expect(
      await screen.findAllByText(
        /élimine directement\. En semaine 1, il faut au moins 1 km, sauf si l'on arrive après le début du défi\. La plus forte progression gagne : chaque semaine, les km au-dessus de la semaine d'avant s'additionnent ; une semaine en dessous ne retire rien\.$/,
      ),
    ).not.toHaveLength(0);
    expect(screen.queryByText(/Le premier minimum s'applique/)).not.toBeInTheDocument();
    const ranking = await section('Suite du classement');
    expect(within(ranking).getByText('En cours')).toBeInTheDocument();
    expect(within(ranking).getByText('0,4 km sur 1 km cette semaine')).toBeInTheDocument();
  });

  it('lists the eliminated of week 1 with their week', async () => {
    answer({ current_week: 2 });
    leaderboard([
      {
        type: 'elimination',
        ranked_count: 0,
        entries: [
          runner('julie', 4, 3_000, {
            status: 'reached',
            minimum_meters: 3_000,
            distance_meters: 3_000,
          }),
          runner('marc', 5, 0, { status: 'eliminated', eliminated_week: 1, week_ends_at: null }),
        ],
      },
    ]);
    renderAt(at);

    const eliminated = await section('Éliminés');
    expect(eliminated).toHaveTextContent('Éliminé en semaine 1');
    // No score once eliminated (null).
    expect(eliminated).not.toHaveTextContent('progression');
  });

  it('shows a late arrival without minimum beside a judged participant in week 1', async () => {
    answer({ current_week: 1 });
    leaderboard([
      {
        type: 'elimination',
        ranked_count: 0,
        entries: [
          runner('julie', 4, 400, {
            status: 'in_progress',
            minimum_meters: 1_000,
            distance_meters: 400,
            progress_meters: 0,
          }),
          runner('marc', 5, 0, { progress_meters: 0 }),
        ],
      },
    ]);
    renderAt(at);

    const rows = within(await section('Suite du classement')).getAllByRole('listitem');
    const [judged, late] = rows as [HTMLElement, HTMLElement];
    expect(judged).toHaveTextContent('0,4 km sur 1 km cette semaine');
    // Their base week: 0 until the next one.
    expect(judged).toHaveTextContent('0 km de progression');
    expect(late).toHaveTextContent('marc');
    expect(late).not.toHaveTextContent(/cette semaine|En cours|À risque|Objectif atteint/);
    // In their base week, the score alone, at 0.
    expect(late).toHaveTextContent('0 km de progression');
  });

  it('shows no minimum nor status in a week 1 that is not judged, and says so', async () => {
    answer({ current_week: 1, elimination_first_week_minimum_meters: null });
    leaderboard([
      {
        type: 'elimination',
        ranked_count: 0,
        entries: [runner('julie', 4, 6_000, { distance_meters: 6_000 })],
      },
    ]);
    renderAt(at);

    expect(
      await screen.findByText("Le premier minimum s'applique en semaine 2."),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText(
        /élimine directement\. Pas d'élimination en semaine 1\. La plus forte progression gagne : chaque semaine, les km au-dessus de la semaine d'avant s'additionnent ; une semaine en dessous ne retire rien\.$/,
      ),
    ).not.toHaveLength(0);
    const ranking = await section('Suite du classement');
    expect(within(ranking).queryByText(/cette semaine/)).not.toBeInTheDocument();
    expect(
      within(ranking).queryByText(/Objectif atteint|En cours|À risque/),
    ).not.toBeInTheDocument();
  });

  it('lists the eliminated apart with their week, still ranked in the other categories', async () => {
    answer({ current_week: 3 });
    const hugo = '10000000-0000-4000-8000-000000000999';
    leaderboard([
      { type: 'cumulative_time', ranked_count: 0, entries: [entry('hugo', 1, 9_000, hugo)] },
      {
        type: 'elimination',
        ranked_count: 0,
        entries: [
          runner('julie', 1, 30_000, { status: 'reached', minimum_meters: 10_000 }),
          {
            ...runner('hugo', 2, 8_000, {
              status: 'eliminated',
              eliminated_week: 2,
              week_ends_at: null,
            }),
            user: { ...entry('hugo', 2, 0).user, id: hugo },
          },
          entry('leo', null, null),
        ],
      },
    ]);
    renderAt(at);

    const out = within(await section('Éliminés')).getAllByRole('listitem');
    expect(out.map((row) => row.textContent)).toEqual([
      expect.stringContaining('Éliminé en semaine 2'),
      expect.stringContaining('A abandonné'),
    ]);
    expect(out[0]).toHaveTextContent('hugo');
    expect(screen.queryByRole('region', { name: 'Suite du classement' })).not.toBeInTheDocument();
    expect(within(await section('Podium')).queryByText('hugo')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Temps cumulé' }));
    expect(within(await section('Podium')).getByText('hugo')).toBeInTheDocument();
  });

  it('keeps the at risk status of the user, whose row is highlighted', async () => {
    answer({ current_week: 3 });
    leaderboard([
      {
        type: 'elimination',
        ranked_count: 0,
        entries: [
          {
            ...runner('marie_92', 4, 9_000, {
              status: 'at_risk',
              minimum_meters: 9_000,
              distance_meters: 3_000,
            }),
            user: { ...entry('marie_92', 4, 0).user, id: mockMe.id },
          },
        ],
      },
    ]);
    renderAt(at);

    const [mine] = within(await section('Suite du classement')).getAllByRole('listitem');
    expect(mine).toHaveTextContent('Toi');
    expect(within(mine as HTMLElement).getByText('À risque')).toBeInTheDocument();
  });

  it('shows the eliminated user apart, named Toi, with the week', async () => {
    answer({ current_week: 3 });
    leaderboard([
      {
        type: 'elimination',
        ranked_count: 0,
        entries: [
          runner('julie', 1, 30_000, { status: 'reached', minimum_meters: 10_000 }),
          {
            ...runner('marie_92', 2, 8_000, {
              status: 'eliminated',
              eliminated_week: 2,
              week_ends_at: null,
            }),
            user: { ...entry('marie_92', 2, 0).user, id: mockMe.id },
          },
        ],
      },
    ]);
    renderAt(at);

    const [mine] = within(await section('Éliminés')).getAllByRole('listitem');
    expect(mine).toHaveTextContent('Toi');
    expect(mine).toHaveTextContent('Éliminé en semaine 2');
    expect(mine).not.toHaveClass('sticky');
    // Julie alone is ranked, on the podium: nothing follows.
    expect(screen.queryByRole('region', { name: 'Suite du classement' })).not.toBeInTheDocument();
  });

  it('shows neither status nor week end outside the weeks of the challenge', async () => {
    answer({ status: 'finished', current_week: null, week_ends_at: null });
    leaderboard([
      {
        type: 'elimination',
        ranked_count: 0,
        entries: [runner('julie', 4, 30_000, { week_ends_at: null })],
      },
    ]);
    renderAt(at);

    const ranking = await section('Suite du classement');
    expect(within(ranking).queryByText(/cette semaine/)).not.toBeInTheDocument();
    expect(screen.queryByText(/se termine/)).not.toBeInTheDocument();
    expect(within(await board()).queryByText(/Le minimum de la semaine/)).not.toBeInTheDocument();
  });
});

describe('ChallengeLeaderboard, eliminated after the end', () => {
  it('keeps the eliminated off the podium once the challenge is finished', async () => {
    answer({ status: 'finished', current_week: null, week_ends_at: null });
    leaderboard([
      {
        type: 'elimination',
        ranked_count: 1,
        entries: [
          runner('julie', 1, 30_000, { week_ends_at: null }),
          runner('hugo', 2, 40_000, {
            status: 'eliminated',
            eliminated_week: 2,
            week_ends_at: null,
          }),
        ],
      },
    ]);
    renderAt(`/challenges/${id}?category=elimination`);

    const podium = await section('Podium');
    expect(within(podium).getAllByRole('listitem')).toHaveLength(1);
    expect(within(podium).queryByText('hugo')).not.toBeInTheDocument();
    expect(within(await section('Éliminés')).getByText('hugo')).toBeInTheDocument();
  });
});

describe('ChallengeLeaderboard, points', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** A participant of the points category, with their provisional points. */
  const scorer = (pseudo: string, rank: number, points: number, provisional: number | null) => ({
    ...entry(pseudo, rank, points),
    provisional_points: provisional,
  });

  const withPoints = (entries: LeaderboardEntry[]): FullRanking[] => [
    { type: 'cumulative_time', ranked_count: 0, entries: time },
    { type: 'points', ranked_count: 0, entries },
  ];

  const pointsDetail = {
    categories: [
      { type: 'cumulative_time', position: 1, params: {} },
      {
        type: 'points',
        position: 4,
        params: { criteria: ['longest_duration'], podium: 5 },
      },
    ],
  } satisfies Partial<ChallengeDetail>;

  it('shows the points acquired, ranked on them alone, and the provisional ones apart', async () => {
    deviceIn(summary.timezone);
    answer(pointsDetail);
    leaderboard(
      withPoints([
        // Ties on the points acquired (1, 1, 3), whatever the provisional ones.
        scorer('julie', 1, 43, 12),
        scorer('marc', 1, 43, 0),
        scorer('sofia', 3, 1, null),
        entry('leo', null, null),
      ]),
    );
    renderAt(`/challenges/${id}?category=points`);

    const podium = within(await section('Podium')).getAllByRole('listitem');
    const [first, second, third] = podium as [HTMLElement, HTMLElement, HTMLElement];
    expect(first).toHaveTextContent('1er');
    expect(first).toHaveTextContent('ex æquo');
    expect(within(first).getByText('+ 12 pts provisoires')).toBeInTheDocument();
    expect(first).toHaveTextContent('43 pts');
    // No provisional points to show: nothing apart.
    expect(second).toHaveTextContent('43 pts');
    expect(second).not.toHaveTextContent('provisoire');
    expect(third).toHaveTextContent('1 pt');
    expect(third).not.toHaveTextContent('provisoire');

    expect(first).toHaveTextContent('43 pts + 12 pts provisoires');
    expect(within(await section('Éliminés')).getByText('A abandonné')).toBeInTheDocument();
    expect(
      screen.getByText(
        `Les points d'une semaine sont acquis à 7 h le premier jour de la semaine suivante, heure du défi (${timeZoneName(summary.timezone, 'fr')}). D'ici là, ils sont provisoires et ne comptent pas dans le rang.`,
      ),
    ).toBeInTheDocument();
  });

  it('shows the final points alone once the challenge is finished', async () => {
    deviceIn(summary.timezone);
    answer({ ...pointsDetail, status: 'finished', current_week: null, week_ends_at: null });
    leaderboard(withPoints([scorer('julie', 1, 55, null), scorer('marc', 2, 40, null)]));
    renderAt(`/challenges/${id}?category=points`);

    expect(within(await section('Podium')).getByText('55 pts')).toBeInTheDocument();
    expect(screen.queryByText(/provisoire/)).not.toBeInTheDocument();
  });

  it('keeps the provisional points and their rule after the end, until the last week locks', async () => {
    deviceIn(summary.timezone);
    answer({ ...pointsDetail, status: 'finished', current_week: null, week_ends_at: null });
    leaderboard(withPoints([scorer('julie', 1, 43, 10), scorer('marc', 2, 40, null)]));
    renderAt(`/challenges/${id}?category=points`);

    expect(within(await section('Podium')).getByText('+ 10 pts provisoires')).toBeInTheDocument();
    expect(screen.getByText(/^Les points d'une semaine sont acquis à 7 h/)).toBeInTheDocument();
  });
});

describe('ChallengeLeaderboard, podium then pages', () => {
  afterEach(async () => {
    await i18n.changeLanguage('fr');
  });

  /**
   * 24 ranked (1, 2, 3, 3, 5…24: a tie at the third rank), the user at
   * `myRank` (none: not a participant), then two who abandoned.
   */
  function longRanking(
    type: 'cumulative_time' | 'cumulative_distance',
    myRank: number | null,
  ): FullRanking {
    const ranked = Array.from({ length: 24 }, (_, index) => {
      const rank = index === 3 ? 3 : index + 1;
      const userId = rank === myRank && index !== 3 ? mockMe.id : undefined;
      return entry(
        `p${index + 1}`,
        rank,
        100_000 - Math.min(index, 2) * 1_000 - index * 1_000,
        userId,
      );
    });
    const tied = ranked[2];
    if (ranked[3] && tied) ranked[3] = { ...ranked[3], value: tied.value };
    return {
      type,
      ranked_count: 24,
      entries: [...ranked, entry('zoe', null, null), entry('yann', null, null)],
    };
  }

  /** Serves `categories`, paginated, and records every request. */
  function recorded(categories: FullRanking[]) {
    const requests: URLSearchParams[] = [];
    server.use(
      http.get('*/api/v1/challenges/:challengeId/leaderboard', ({ request }) => {
        const query = new URL(request.url).searchParams;
        if (query.has('limit')) requests.push(query);
        return HttpResponse.json<Leaderboard>(served(request, categories));
      }),
    );
    return requests;
  }

  const ranks = async () =>
    within(await section('Suite du classement'))
      .getAllByRole('listitem')
      .map((row) => row.querySelector('span')?.textContent);

  it('shows the whole podium, the tie at the third rank included, then a page of 10', async () => {
    answer({ my_role: 'outsider', my_status: null });
    const requests = recorded([longRanking('cumulative_time', null)]);
    renderAt(`/challenges/${id}?category=cumulative_time`);

    const podium = within(await section('Podium')).getAllByRole('listitem');
    expect(podium.map((card) => card.querySelector('span')?.firstChild?.textContent)).toEqual([
      '1er',
      '2e',
      '3e',
      '3e',
    ]);
    expect(podium[2]).toHaveTextContent('ex æquo');
    expect(await ranks()).toEqual(['5', '6', '7', '8', '9', '10', '11', '12', '13', '14']);
    expect(requests[0]?.get('category')).toBe('cumulative_time');
    expect(requests[0]?.get('limit')).toBe('10');
    expect(requests[0]?.has('cursor')).toBe(false);
    // Not a participant: no line of « Toi ».
    expect(screen.queryByText('Toi')).not.toBeInTheDocument();
  });

  it('loads the pages after the podium one after the other, those who abandoned last', async () => {
    answer({ my_role: 'outsider', my_status: null });
    const requests = recorded([longRanking('cumulative_time', null)]);
    renderAt(`/challenges/${id}?category=cumulative_time`);

    await section('Suite du classement');
    fireEvent.click(screen.getByRole('button', { name: 'Charger plus' }));
    await waitFor(async () => expect(await ranks()).toHaveLength(20));
    expect(requests.at(-1)?.get('cursor')).toBe('10');
    expect(screen.queryByRole('region', { name: 'Éliminés' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Charger plus' }));
    const out = within(await section('Éliminés')).getAllByRole('listitem');
    expect(out.map((row) => row.textContent)).toEqual([
      expect.stringContaining('zoe'),
      expect.stringContaining('yann'),
    ]);
    expect(requests.at(-1)?.get('cursor')).toBe('20');
    // The podium stays whole, never repeated below it.
    expect(within(await section('Podium')).getAllByRole('listitem')).toHaveLength(4);
    expect((await ranks()).at(0)).toBe('5');
    expect(screen.queryByRole('button', { name: 'Charger plus' })).not.toBeInTheDocument();
  });

  it('reads every line after the podium with « Tout », and keeps the choice', async () => {
    answer({ my_role: 'outsider', my_status: null });
    const requests = recorded([longRanking('cumulative_time', null)]);
    renderAt(`/challenges/${id}?category=cumulative_time`);

    await section('Suite du classement');
    fireEvent.click(screen.getByRole('radio', { name: 'Tout' }));

    expect(await section('Éliminés')).toBeInTheDocument();
    expect(await ranks()).toHaveLength(20);
    expect(requests.at(-1)?.get('limit')).toBe('100');
    expect(within(await section('Podium')).getAllByRole('listitem')).toHaveLength(4);
    expect(screen.queryByRole('button', { name: 'Charger plus' })).not.toBeInTheDocument();
    expect(localStorage.getItem('sport-challenge:page-size:leaderboard')).toBe('all');
  });

  it('keeps the size chosen when another category is shown', async () => {
    answer({ my_role: 'outsider', my_status: null });
    const requests = recorded([
      longRanking('cumulative_time', null),
      longRanking('cumulative_distance', null),
      { type: 'elimination', ranked_count: 0, entries: [] },
    ]);
    renderAt(`/challenges/${id}?category=cumulative_time`);

    await section('Suite du classement');
    fireEvent.click(screen.getByRole('radio', { name: '50' }));
    await waitFor(async () => expect(await ranks()).toHaveLength(20));
    fireEvent.click(screen.getByRole('button', { name: 'Distance cumulée' }));

    await screen.findByRole('heading', { name: 'Classement · Distance cumulée' });
    await waitFor(() => expect(requests.at(-1)?.get('category')).toBe('cumulative_distance'));
    expect(requests.at(-1)?.get('limit')).toBe('50');
    expect(screen.getByRole('radio', { name: '50' })).toBeChecked();
  });

  it('shows the user on the podium once, not below it', async () => {
    answer();
    recorded([longRanking('cumulative_time', 2)]);
    renderAt(`/challenges/${id}?category=cumulative_time`);

    const podium = within(await section('Podium')).getAllByRole('listitem');
    expect(podium[1]).toHaveTextContent('Toi');
    await section('Suite du classement');
    expect(screen.getAllByText('Toi')).toHaveLength(1);
  });

  it('shows the user in the loaded page once, kept on screen', async () => {
    answer();
    recorded([longRanking('cumulative_time', 8)]);
    renderAt(`/challenges/${id}?category=cumulative_time`);

    const rows = within(await section('Suite du classement')).getAllByRole('listitem');
    expect(rows).toHaveLength(10);
    expect(rows[3]).toHaveTextContent('Toi');
    expect(rows[3]).toHaveClass('sticky');
    expect(screen.getAllByText('Toi')).toHaveLength(1);
  });

  it('shows the user apart, with the rank, until the page that holds it is loaded', async () => {
    answer();
    recorded([longRanking('cumulative_time', 20)]);
    renderAt(`/challenges/${id}?category=cumulative_time`);

    const rows = within(await section('Suite du classement')).getAllByRole('listitem');
    expect(rows).toHaveLength(11);
    const mine = rows.at(-1);
    expect(mine).toHaveTextContent('Toi');
    expect(mine?.querySelector('span')?.textContent).toBe('20');
    expect(mine).toHaveClass('sticky');

    fireEvent.click(screen.getByRole('button', { name: 'Charger plus' }));
    await waitFor(async () => expect(await ranks()).toHaveLength(20));
    // In its place now, once only.
    expect((await ranks()).indexOf('20')).toBe(15);
    expect(screen.getAllByText('Toi')).toHaveLength(1);
  });

  it('shows the user who abandoned apart, before the page of those who abandoned', async () => {
    answer({ my_role: 'abandoned', my_status: 'abandoned' });
    const ranking = longRanking('cumulative_time', null);
    ranking.entries.push(entry('marie_92', null, null, mockMe.id));
    recorded([ranking]);
    renderAt(`/challenges/${id}?category=cumulative_time`);

    const out = within(await section('Éliminés')).getAllByRole('listitem');
    expect(out).toHaveLength(1);
    expect(out[0]).toHaveTextContent('Toi');
    expect(out[0]).toHaveTextContent('A abandonné');
    expect(await ranks()).toHaveLength(10);
  });

  it('keeps the loaded lines and offers a retry when the next page fails', async () => {
    answer({ my_role: 'outsider', my_status: null });
    const categories = [longRanking('cumulative_time', null)];
    let fail = true;
    server.use(
      http.get('*/api/v1/challenges/:challengeId/leaderboard', ({ request }) => {
        if (fail && new URL(request.url).searchParams.has('cursor')) {
          return HttpResponse.json(
            { error: { code: 'internal_error', message: 'boom' } },
            { status: 500 },
          );
        }
        return HttpResponse.json<Leaderboard>(served(request, categories));
      }),
    );
    renderAt(`/challenges/${id}?category=cumulative_time`);

    await section('Suite du classement');
    fireEvent.click(screen.getByRole('button', { name: 'Charger plus' }));
    expect(
      await screen.findByText("La suite n'a pas pu être chargée.", {}, { timeout: 5_000 }),
    ).toBeInTheDocument();
    expect(await ranks()).toHaveLength(10);
    expect(within(await section('Podium')).getAllByRole('listitem')).toHaveLength(4);

    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    await waitFor(async () => expect(await ranks()).toHaveLength(20));
  }, 10_000);

  it('starts again from the first page when the ranking changed since the cursor', async () => {
    answer({ my_role: 'outsider', my_status: null });
    const categories = [longRanking('cumulative_time', null)];
    const requests: URLSearchParams[] = [];
    let stale = true;
    server.use(
      http.get('*/api/v1/challenges/:challengeId/leaderboard', ({ request }) => {
        const query = new URL(request.url).searchParams;
        if (query.has('limit')) requests.push(query);
        if (stale && query.has('cursor')) {
          stale = false;
          return HttpResponse.json(
            { error: { code: 'cursor_invalid', message: 'Cursor invalid' } },
            { status: 400 },
          );
        }
        return HttpResponse.json<Leaderboard>(served(request, categories));
      }),
    );
    renderAt(`/challenges/${id}?category=cumulative_time`);

    await section('Suite du classement');
    fireEvent.click(screen.getByRole('button', { name: 'Charger plus' }));

    await waitFor(() => expect(requests).toHaveLength(3));
    expect(requests[2]?.has('cursor')).toBe(false);
    expect(await ranks()).toHaveLength(10);
    // Neither the failure of the list nor the banner of the app.
    expect(screen.queryByText("La suite n'a pas pu être chargée.")).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('offers a retry under the category, without the size choice, when the ranking fails', async () => {
    answer({ my_role: 'outsider', my_status: null });
    const categories = [longRanking('cumulative_time', null)];
    let fail = true;
    server.use(
      http.get('*/api/v1/challenges/:challengeId/leaderboard', ({ request }) => {
        if (fail && new URL(request.url).searchParams.has('limit')) {
          return HttpResponse.json(
            { error: { code: 'validation_failed', message: 'Invalid' } },
            { status: 400 },
          );
        }
        return HttpResponse.json<Leaderboard>(served(request, categories));
      }),
    );
    renderAt(`/challenges/${id}?category=cumulative_time`);

    const ranking = await section('Classement · Temps cumulé');
    const retry = await within(ranking).findByRole('button', { name: 'Réessayer' });
    // The category stays chosen above the failure.
    expect(within(ranking).getByRole('group', { name: 'Catégorie du classement' })).toBeVisible();
    expect(within(ranking).queryByRole('radio')).not.toBeInTheDocument();

    fail = false;
    fireEvent.click(retry);
    expect(await section('Podium')).toBeInTheDocument();
    expect(within(ranking).getByRole('radio', { name: '10' })).toBeChecked();
  });

  it('leaves the podium out while nobody has scored, the tied lines below', async () => {
    answer({ my_role: 'outsider', my_status: null });
    recorded([
      {
        type: 'cumulative_time',
        ranked_count: 2,
        entries: [entry('julie', 1, 0), entry('marc', 1, 0)],
      },
    ]);
    renderAt(`/challenges/${id}?category=cumulative_time`);

    expect(await ranks()).toEqual(['1 ex æquo', '1 ex æquo']);
    expect(screen.queryByRole('region', { name: 'Podium' })).not.toBeInTheDocument();
  });

  it('hides the size choice when no one is ranked', async () => {
    answer({ my_role: 'outsider', my_status: null });
    recorded([{ type: 'cumulative_time', ranked_count: 0, entries: [] }]);
    renderAt(`/challenges/${id}`);

    expect(
      await screen.findByText("Personne n'est encore classé dans ce défi."),
    ).toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  });

  it('stops starting again when every cursor is refused, then retries from the first page', async () => {
    answer({ my_role: 'outsider', my_status: null });
    const categories = [longRanking('cumulative_time', null)];
    const requests: URLSearchParams[] = [];
    server.use(
      http.get('*/api/v1/challenges/:challengeId/leaderboard', ({ request }) => {
        const query = new URL(request.url).searchParams;
        if (query.has('limit')) requests.push(query);
        if (query.has('cursor')) {
          return HttpResponse.json(
            { error: { code: 'cursor_invalid', message: 'Cursor invalid' } },
            { status: 400 },
          );
        }
        return HttpResponse.json<Leaderboard>(served(request, categories));
      }),
    );
    renderAt(`/challenges/${id}?category=cumulative_time`);

    await section('Suite du classement');
    const firstPages = () => requests.filter((query) => !query.has('cursor')).length;
    // Each refused cursor starts again from the first page, twice in a row at most.
    for (const restarted of [2, 3]) {
      fireEvent.click(await screen.findByRole('button', { name: 'Charger plus' }));
      await waitFor(() => expect(firstPages()).toBe(restarted));
    }
    fireEvent.click(await screen.findByRole('button', { name: 'Charger plus' }));
    const retry = await screen.findByRole('button', { name: 'Réessayer' });
    expect(screen.getByText("La suite n'a pas pu être chargée.")).toBeInTheDocument();
    expect(firstPages()).toBe(3);
    expect(await ranks()).toHaveLength(10);

    // The retry starts again too.
    fireEvent.click(retry);
    await waitFor(() => expect(firstPages()).toBe(4));
  });

  it('shows the frozen ranking of a finished challenge the same way', async () => {
    answer({ status: 'finished', current_week: null, week_ends_at: null });
    recorded([longRanking('cumulative_time', 20)]);
    renderAt(`/challenges/${id}?category=cumulative_time`);

    expect(within(await section('Podium')).getAllByRole('listitem')).toHaveLength(4);
    expect(await ranks()).toHaveLength(11);
    expect(screen.getByRole('button', { name: 'Charger plus' })).toBeInTheDocument();
  });

  it('speaks English', async () => {
    server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language: 'en' })));
    answer();
    recorded([longRanking('cumulative_time', 20)]);
    // The pages of a category: asked for, the overall ranking opens by default.
    renderAt(`/challenges/${id}?category=cumulative_time`);

    const rows = within(await section('Rest of the ranking')).getAllByRole('listitem');
    expect(rows.at(-1)).toHaveTextContent('You');
    expect(screen.getByRole('button', { name: 'Load more' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'All' })).toBeInTheDocument();
  });
});

describe('ChallengeLeaderboard, overall', () => {
  afterEach(async () => {
    await i18n.changeLanguage('fr');
  });

  const rankOf = (row: HTMLElement | undefined) => row?.querySelector('span')?.textContent;

  it('opens the overall ranking first and by default without cards, with the medals', async () => {
    answer({ my_role: 'outsider', my_status: null });
    leaderboard(threeCategories);
    renderAt(`/challenges/${id}`);

    const categories = within(
      await screen.findByRole('group', { name: 'Catégorie du classement' }),
    );
    expect(categories.getAllByRole('button')[0]).toHaveTextContent('Général');
    expect(categories.getByRole('button', { name: 'Général' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('heading', { name: 'Classement · Général' })).toBeInTheDocument();
    // On the podium, Julie and Marc tie with a gold each, Sofia has a bronze.
    const podium = within(await section('Podium')).getAllByRole('listitem');
    expect(podium).toHaveLength(3);
    expect(podium[0]).toHaveTextContent(/^1erex æquo/);
    expect(podium[0]).toHaveTextContent("Médailles : 1 d'or, 0 d'argent, 0 de bronze");
    expect(podium[2]).toHaveTextContent(/^3e/);
    expect(podium[2]).toHaveTextContent("Médailles : 0 d'or, 0 d'argent, 1 de bronze");
    // The user, without a medal, apart below.
    expect(screen.queryByRole('region', { name: 'Suite du classement' })).not.toBeInTheDocument();
    const rows = within(await section('Sans médaille')).getAllByRole('listitem');
    expect(rows.map(rankOf)).toEqual(['4']);
    expect(rows[0]).toHaveTextContent('Aucune médaille');
    const out = within(await section('Abandons')).getAllByRole('listitem');
    expect(out).toHaveLength(1);
    expect(out[0]).toHaveTextContent('A abandonné');
    // Without a medal: no counts, as before.
    expect(out[0]).not.toHaveTextContent('Médailles');
    expect(rankOf(out[0])).not.toMatch(/\d/);
    expect(within(await section('Podium')).queryByText('A abandonné')).not.toBeInTheDocument();
  });

  it('opens the overall ranking from the address, the row of the user kept on screen', async () => {
    answer();
    leaderboard(threeCategories);
    renderAt(`/challenges/${id}?category=overall`);

    const rows = within(await section('Sans médaille')).getAllByRole('listitem');
    expect(screen.getByRole('heading', { name: 'Classement · Général' })).toBeInTheDocument();
    expect(rows.at(-1)).toHaveTextContent('Toi');
    expect(rows.at(-1)).toHaveClass('sticky');
    // Its card of « Où tu en es » marked as the one shown.
    const cards = within(await section('Où tu en es'));
    expect(cards.getByRole('link', { current: true })).toHaveTextContent('Général');
  });

  it('shows the user apart, with the rank, until the page that holds it is loaded', async () => {
    answer({ my_role: 'outsider', my_status: null });
    const ranked = Array.from({ length: 24 }, (_, index) =>
      entry(
        `p${index + 1}`,
        index + 1,
        100_000 - index * 1_000,
        index === 23 ? mockMe.id : undefined,
      ),
    );
    leaderboard([{ type: 'cumulative_time', ranked_count: 24, entries: ranked }]);
    renderAt(`/challenges/${id}`);

    // Three medallists on the podium, a page of 10 without a medal, then the user.
    expect(within(await section('Podium')).getAllByRole('listitem')).toHaveLength(3);
    expect(screen.queryByRole('region', { name: 'Suite du classement' })).not.toBeInTheDocument();
    const rows = within(await section('Sans médaille · ex æquo')).getAllByRole('listitem');
    expect(rows).toHaveLength(11);
    expect(rows.at(-1)).toHaveTextContent('Toi');
    expect(rankOf(rows.at(-1))).toBe('4 ex æquo');
    expect(screen.getByRole('button', { name: 'Charger plus' })).toBeInTheDocument();
  });

  it('highlights the user’s card on the overall podium', async () => {
    answer();
    leaderboard([
      {
        type: 'cumulative_time',
        ranked_count: 2,
        entries: [entry('julie', 1, 300), entry('marie_92', 2, 200, mockMe.id)],
      },
    ]);
    renderAt(`/challenges/${id}?category=overall`);

    const podium = within(await section('Podium')).getAllByRole('listitem');
    expect(podium[1]).toHaveTextContent('Toi');
    expect(podium[1]?.firstElementChild).toHaveClass('border-accent');
    expect(podium[1]).toHaveTextContent("Médailles : 0 d'or, 1 d'argent, 0 de bronze");
  });

  it('shows an empty overall podium while nobody has a medal, everyone tied below', async () => {
    answer({ my_role: 'outsider', my_status: null });
    leaderboard([
      {
        type: 'cumulative_time',
        ranked_count: 2,
        entries: [entry('julie', 1, 0), entry('marc', 1, 0)],
      },
    ]);
    renderAt(`/challenges/${id}`);

    const rows = within(await section('Tous les participants · ex æquo')).getAllByRole('listitem');
    expect(rows.map(rankOf)).toEqual(['1 ex æquo', '1 ex æquo']);
    // An empty podium: its three places hidden from a screen reader, the sentence read.
    const podium = await section('Podium');
    expect(within(podium).queryAllByRole('listitem')).toHaveLength(0);
    expect(podium).toHaveTextContent(
      /^Podium1er2e3eAucun participant classé n'a encore de médaille\./,
    );
    expect(
      screen.getByText(
        "Tous les participants, classés par médailles : le plus d'or, puis d'argent, puis de bronze. Chaque semaine, semaine en cours comprise, le podium de la semaine de chaque catégorie donne des médailles ; à la fin du défi, le podium final de chaque catégorie aussi. Toutes les médailles se valent.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: 'Sans médaille · ex æquo' }),
    ).not.toBeInTheDocument();
  });

  it('lists the medallists below the podium under the medal columns, then those without one', async () => {
    answer({ my_role: 'outsider', my_status: null });
    // Every participant in both categories, in these orders; paul last in each.
    const ids = new Map<string, string>();
    const ranking = (names: string[]) =>
      names.map((name, index) => {
        const line = entry(name, index + 1, 1_000 - index * 100, ids.get(name));
        ids.set(name, line.user.id);
        return line;
      });
    leaderboard([
      {
        type: 'cumulative_time',
        ranked_count: 7,
        entries: ranking(['julie', 'marc', 'sofia', 'nina', 'hugo', 'leo', 'paul']),
      },
      {
        type: 'cumulative_distance',
        ranked_count: 7,
        entries: ranking(['nina', 'hugo', 'leo', 'julie', 'marc', 'sofia', 'paul']),
      },
    ]);
    renderAt(`/challenges/${id}`);

    // Two golds and two silvers on the podium, the two bronzes after it.
    expect(within(await section('Podium')).getAllByRole('listitem')).toHaveLength(4);
    const rest = await section('Suite du classement');
    const medallists = within(rest).getAllByRole('listitem');
    expect(medallists.map(rankOf)).toEqual(['5 ex æquo', '5 ex æquo']);
    expect(medallists[0]).toHaveTextContent("Médailles : 0 d'or, 0 d'argent, 1 de bronze");
    // The headings of the columns, which a screen reader skips.
    const columns = within(rest).getByText('Or').parentElement;
    expect(columns).toHaveTextContent('OrArg.Br.');
    expect(columns).toHaveAttribute('aria-hidden', 'true');
    const withoutMedal = within(await section('Sans médaille')).getAllByRole('listitem');
    expect(withoutMedal.map(rankOf)).toEqual(['7']);
    expect(withoutMedal[0]).toHaveTextContent('paul');
    expect(withoutMedal[0]).toHaveTextContent('Aucune médaille');
  });

  it('says in English that nobody has a medal yet', async () => {
    server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language: 'en' })));
    answer({ my_role: 'outsider', my_status: null });
    leaderboard([{ type: 'cumulative_time', ranked_count: 1, entries: [entry('julie', 1, 0)] }]);
    renderAt(`/challenges/${id}`);

    expect(await section('Podium')).toHaveTextContent(
      'No ranked participant has a medal yet. The podium fills up as soon as a category has its first ranked participants of the week.',
    );
    expect(await section('Every participant')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Every participant, ranked by medals: most gold, then silver, then bronze. Each week, the current week included, the podium of the week of each category gives medals; at the end of the challenge, the final podium of each category too. All medals are worth the same.',
      ),
    ).toBeInTheDocument();
  });

  it('offers no overall ranking to a challenge without one', async () => {
    answer({ my_role: 'outsider', my_status: null, has_overall: false });
    server.use(
      http.get('*/api/v1/challenges/:challengeId/leaderboard', ({ request }) =>
        HttpResponse.json<Leaderboard>({ ...served(request, threeCategories), overall: null }),
      ),
    );
    renderAt(`/challenges/${id}?category=overall`);

    const categories = within(
      await screen.findByRole('group', { name: 'Catégorie du classement' }),
    );
    expect(categories.queryByRole('button', { name: 'Général' })).not.toBeInTheDocument();
    expect(categories.getByRole('button', { name: 'Temps cumulé' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('opens the overall ranking when the whole leaderboard fails', async () => {
    // Whether it has one is the challenge's.
    answer({ my_role: 'outsider', my_status: null });
    server.use(
      http.get('*/api/v1/challenges/:challengeId/leaderboard', ({ request }) =>
        new URL(request.url).searchParams.has('limit')
          ? HttpResponse.json<Leaderboard>(served(request, threeCategories))
          : HttpResponse.json({ code: 'internal_error' }, { status: 500 }),
      ),
    );
    renderAt(`/challenges/${id}`);

    expect(
      await screen.findByRole('heading', { name: 'Classement · Général' }),
    ).toBeInTheDocument();
    expect(await section('Podium')).toBeInTheDocument();
  });

  /**
   * Julie and Marc tie 1st in time (a gold each), Sofia 3rd; in distance Sofia
   * 1st, Julie 2nd, Marc 3rd. The user has no medal, Leo abandoned.
   */
  function medalCategories(): FullRanking[] {
    const ids = new Map<string, string>([['marie_92', mockMe.id]]);
    const line = (name: string, rank: number | null, value: number | null) => {
      const made = entry(name, rank, value, ids.get(name));
      ids.set(name, made.user.id);
      return made;
    };
    return [
      {
        type: 'cumulative_time',
        ranked_count: 4,
        entries: [
          line('julie', 1, 3_600),
          line('marc', 1, 3_600),
          line('sofia', 3, 1_800),
          line('marie_92', 4, 900),
          line('leo', null, null),
        ],
      },
      {
        type: 'cumulative_distance',
        ranked_count: 4,
        entries: [
          line('sofia', 1, 30_000),
          line('julie', 2, 20_000),
          line('marc', 3, 10_000),
          line('marie_92', 4, 5_000),
          line('leo', null, null),
        ],
      },
    ];
  }

  async function openMedals(sectionName: string, name: RegExp) {
    fireEvent.click(within(await section(sectionName)).getByRole('button', { name }));
    return screen.findByRole('dialog');
  }

  // One line per week (or « Finale »), its medals: place and category.
  const medalsOf = (sheet: HTMLElement) =>
    [...(within(sheet).getAllByRole('list')[0]?.children ?? [])].map((week) => week.textContent);

  it('opens the medals of a participant from the podium, each with its place, week and category', async () => {
    answer({ my_role: 'outsider', my_status: null });
    leaderboard(medalCategories());
    renderAt(`/challenges/${id}`);

    const julie = await openMedals('Podium', /julie/);
    expect(julie).toHaveAccessibleName('Médailles de julie');
    // Computed before the last week locked: the final medals may still change.
    expect(medalsOf(julie)).toEqual(['FinaleprovisoireOr·Temps cumuléArgent·Distance cumulée']);
    fireEvent.click(within(julie).getByRole('button', { name: 'Fermer' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    // A tie at the 1st place: Marc has the gold of the time too.
    const marc = await openMedals('Podium', /marc/);
    expect(medalsOf(marc)).toEqual(['FinaleprovisoireOr·Temps cumuléBronze·Distance cumulée']);
    fireEvent.click(within(marc).getByRole('button', { name: 'Fermer' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    // The server's order: the gold first, whatever the order of the categories.
    const sofia = await openMedals('Podium', /sofia/);
    expect(medalsOf(sofia)).toEqual(['FinaleprovisoireOr·Distance cumuléeBronze·Temps cumulé']);
    // Neither the visitor's sheet nor the rows lead to the activities.
    expect(within(sofia).queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /julie/ })).not.toBeInTheDocument();
  });

  it('shows the medals by week, the current one said, those not locked provisional, the final last, in the server order inside a week, not recounted', async () => {
    answer({ my_role: 'outsider', my_status: null, current_week: 4 });
    // Not what the categories give: weeks, a final, the same category thrice,
    // the distance before the time in week 1, which a sort by category would
    // change; counts that are not the list's length.
    const servedMedals: OverallEntry['medals'] = [
      { category: 'cumulative_distance', week: 1, place: 'gold' },
      { category: 'cumulative_time', week: 1, place: 'gold' },
      { category: 'cumulative_time', week: 3, place: 'gold' },
      { category: 'cumulative_time', week: null, place: 'gold' },
      { category: 'cumulative_distance', week: 2, place: 'bronze' },
      { category: 'elimination', week: 4, place: 'gold' },
    ];
    // Medals kept by someone who abandoned: no rank.
    const leoMedals: OverallEntry['medals'] = [
      { category: 'cumulative_time', week: 2, place: 'silver' },
    ];
    server.use(
      http.get('*/api/v1/challenges/:challengeId/leaderboard', ({ request }) => {
        const answered = served(request, medalCategories());
        const overall = answered.overall && {
          ...answered.overall,
          podium: (answered.overall.podium ?? []).map((line) =>
            line.user.pseudo === 'julie'
              ? { ...line, gold: 9, silver: 0, bronze: 1, medals: servedMedals }
              : line,
          ),
          entries: answered.overall.entries.map((line) =>
            line.user.pseudo === 'leo' ? { ...line, silver: 1, medals: leoMedals } : line,
          ),
        };
        return HttpResponse.json<Leaderboard>({ ...answered, overall });
      }),
    );
    renderAt(`/challenges/${id}`);

    const julie = await openMedals('Podium', /julie/);
    // Computed on November 18: week 3 is not locked yet (November 23), the
    // current one says « en cours » alone, weeks 1 and 2 are locked.
    expect(medalsOf(julie)).toEqual([
      'Semaine 4en coursOr·Course avec élimination',
      'Semaine 3provisoireOr·Temps cumulé',
      'Semaine 2Bronze·Distance cumulée',
      'Semaine 1Or·Distance cumuléeOr·Temps cumulé',
      'FinaleprovisoireOr·Temps cumulé',
    ]);
    expect(julie).toHaveTextContent('Or9Argent0Bronze1');
    expect(julie).toHaveTextContent('10 médailles, dont 1 finale · 1er au général');
    fireEvent.click(within(julie).getByRole('button', { name: 'Fermer' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    const leo = await openMedals('Abandons', /leo/);
    expect(medalsOf(leo)).toEqual(['Semaine 2Argent·Temps cumulé']);
    expect(leo).toHaveTextContent(/1 médaille(?!s)/);
    expect(leo).not.toHaveTextContent(/finale|au général/);
  });

  it('shows the medals kept by a participant who abandoned, without rank nor podium', async () => {
    // Nobody ranked has a medal: the podium stays empty, the medals of the one
    // who abandoned do not fill it. Finished: no week is current any more.
    answer({ my_role: 'outsider', my_status: null, status: 'finished', current_week: null });
    const leoMedals: OverallEntry['medals'] = [
      { category: 'cumulative_time', week: 1, place: 'gold' },
      { category: 'cumulative_distance', week: 2, place: 'silver' },
    ];
    server.use(
      http.get('*/api/v1/challenges/:challengeId/leaderboard', ({ request }) => {
        const answered = served(request, medalCategories());
        const overall = answered.overall && {
          ...answered.overall,
          podium: [],
          entries: [...(answered.overall.podium ?? []), ...answered.overall.entries].map((line) =>
            line.user.pseudo === 'leo'
              ? { ...line, gold: 1, silver: 1, medals: leoMedals }
              : { ...line, gold: 0, silver: 0, bronze: 0, medals: [] },
          ),
        };
        return HttpResponse.json<Leaderboard>({ ...answered, overall });
      }),
    );
    renderAt(`/challenges/${id}`);

    const out = within(await section('Abandons')).getAllByRole('listitem');
    expect(out).toHaveLength(1);
    // Initials, name, status and medals: no rank anywhere.
    expect(out[0]).toHaveTextContent(
      /^LEleoA abandonnéMédailles : 1 d'or, 1 d'argent, 0 de bronze110$/,
    );
    expect(await section('Podium')).toHaveTextContent(
      "Aucun participant classé n'a encore de médaille.",
    );
    expect(screen.queryByRole('region', { name: 'Suite du classement' })).not.toBeInTheDocument();

    const leo = await openMedals('Abandons', /leo/);
    expect(medalsOf(leo)).toEqual(['Semaine 2Argent·Distance cumulée', 'Semaine 1Or·Temps cumulé']);
    expect(leo).not.toHaveTextContent('en cours');
  });

  it('names the user’s sheet « Tes médailles », said without a medal, and leads to the activities', async () => {
    answer();
    leaderboard(medalCategories());
    const router = renderAt(`/challenges/${id}`);

    const mine = await openMedals('Sans médaille', /Toi/);
    expect(mine).toHaveAccessibleName('Tes médailles');
    expect(mine).toHaveTextContent('Aucune médaille');
    fireEvent.click(within(mine).getByRole('button', { name: 'Fermer' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    const leo = await openMedals('Abandons', /leo/);
    expect(leo).toHaveAccessibleName('Médailles de leo');
    expect(leo).toHaveTextContent('Aucune médaille');
    fireEvent.click(within(leo).getByRole('link', { name: 'Voir les activités' }));
    // Once the code of the participant's page has loaded.
    await waitFor(() =>
      expect(router.state.location.pathname).toMatch(
        new RegExp(`^/challenges/${id}/participants/[0-9a-f-]+$`),
      ),
    );
  });

  it('says the last week and the final provisional after the end, before the freeze', async () => {
    answer({ my_role: 'outsider', my_status: null, status: 'finished', current_week: null });
    const julieMedals: OverallEntry['medals'] = [
      { category: 'cumulative_time', week: 4, place: 'gold' },
      { category: 'cumulative_time', week: 3, place: 'gold' },
      { category: 'cumulative_time', week: null, place: 'gold' },
    ];
    server.use(
      http.get('*/api/v1/challenges/:challengeId/leaderboard', ({ request }) => {
        // Over on November 30 at 5 am (UTC), its last week locks at noon.
        const answered = served(request, medalCategories(), '2026-11-30T08:00:00Z');
        const overall = answered.overall && {
          ...answered.overall,
          podium: (answered.overall.podium ?? []).map((line) =>
            line.user.pseudo === 'julie' ? { ...line, gold: 3, medals: julieMedals } : line,
          ),
        };
        return HttpResponse.json<Leaderboard>({ ...answered, overall });
      }),
    );
    renderAt(`/challenges/${id}`);

    const julie = await openMedals('Podium', /julie/);
    expect(medalsOf(julie)).toEqual([
      'Semaine 4provisoireOr·Temps cumulé',
      'Semaine 3Or·Temps cumulé',
      'FinaleprovisoireOr·Temps cumulé',
    ]);
  });

  it('says no medal provisional once the results are frozen', async () => {
    answer({ my_role: 'outsider', my_status: null, status: 'finished', current_week: null });
    // At 7 am the first day after the challenge, when its last week locks.
    leaderboard(medalCategories(), '2026-11-30T12:00:00Z');
    renderAt(`/challenges/${id}`);

    const julie = await openMedals('Podium', /julie/);
    expect(medalsOf(julie)).toEqual(['FinaleOr·Temps cumuléArgent·Distance cumulée']);
    expect(julie).not.toHaveTextContent(/provisoire|en cours/);
  });

  it('details the medals in English', async () => {
    server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language: 'en' })));
    answer({ my_role: 'outsider', my_status: null });
    leaderboard(medalCategories());
    renderAt(`/challenges/${id}`);

    const julie = await openMedals('Podium', /julie/);
    expect(julie).toHaveAccessibleName("julie's medals");
    expect(medalsOf(julie)).toEqual(['FinalprovisionalGold·Total timeSilver·Total distance']);
    expect(julie).toHaveTextContent('2 medals, 2 of them final · 1st overall');
  });

  it('speaks English', async () => {
    server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language: 'en' })));
    answer({ my_role: 'outsider', my_status: null });
    leaderboard(threeCategories);
    renderAt(`/challenges/${id}`);

    const podium = within(await section('Podium')).getAllByRole('listitem');
    expect(screen.getByRole('button', { name: 'Overall' })).toHaveAttribute('aria-pressed', 'true');
    expect(podium[0]).toHaveTextContent(/^1sttied/);
    expect(podium[0]).toHaveTextContent('Medals: 1 gold, 0 silver, 0 bronze');
    const rows = within(await section('No medal')).getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('No medal');
    expect(await section('Abandoned')).toHaveTextContent('Abandoned');
  });
});

describe('ChallengeLeaderboard, by week', () => {
  /** The rankings of each week asked (`week`), the total otherwise; the weeks asked, in order. */
  function byWeek(weeks: Record<number, FullRanking[]>, locked = true) {
    const asked: number[] = [];
    server.use(
      http.get('*/api/v1/challenges/:challengeId/leaderboard', ({ request }) => {
        const week = Number(new URL(request.url).searchParams.get('week'));
        if (!week) return HttpResponse.json<Leaderboard>(served(request, threeCategories));
        asked.push(week);
        return HttpResponse.json<Leaderboard>({
          ...served(request, weeks[week] ?? []),
          week: { number: week, locked },
        });
      }),
    );
    return asked;
  }

  const timeOf = (pseudo: string, seconds: number): FullRanking[] => [
    { type: 'cumulative_time', ranked_count: 1, entries: [entry(pseudo, 1, seconds)] },
  ];
  const view = async () => within(await screen.findByRole('group', { name: 'Vue du classement' }));
  const weekMenu = () => screen.getByRole('combobox', { name: 'Semaine' });

  it('opens the current week, then another one of the menu, and back to the total', async () => {
    answer();
    const asked = byWeek({ 3: timeOf('nina', 3_600), 2: timeOf('hugo', 1_800) });
    const router = renderAt(`/challenges/${id}?category=cumulative_time`);

    const buttons = await view();
    expect(buttons.getByRole('button', { name: 'Total' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(await section('Podium')).getByText('julie')).toBeInTheDocument();
    fireEvent.click(buttons.getByRole('button', { name: 'Par semaine' }));

    expect(within(await section('Podium')).getByText('nina')).toBeInTheDocument();
    expect(weekMenu()).toHaveValue('3');
    expect(within(weekMenu()).getAllByRole('option')).toHaveLength(4);
    expect(router.state.location.search).toBe('?category=cumulative_time&week=3');

    fireEvent.change(weekMenu(), { target: { value: '2' } });
    expect(within(await section('Podium')).getByText('hugo')).toBeInTheDocument();
    expect(asked).toEqual([3, 2]);

    fireEvent.click(buttons.getByRole('button', { name: 'Total' }));
    expect(within(await section('Podium')).getByText('julie')).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Semaine' })).not.toBeInTheDocument();
    expect(router.state.location.search).toBe('?category=cumulative_time');
  });

  it('opens the last week once the challenge is finished', async () => {
    answer({ status: 'finished', current_week: null });
    byWeek({});
    renderAt(`/challenges/${id}?category=cumulative_time`);

    fireEvent.click((await view()).getByRole('button', { name: 'Par semaine' }));
    expect(weekMenu()).toHaveValue('4');
  });

  it('says a week to come has not started, without asking the server', async () => {
    // In week 3 (the server's current week): the 4th is to come.
    answer();
    const asked = byWeek({ 4: timeOf('nina', 3_600) });
    renderAt(`/challenges/${id}?category=cumulative_time&week=4`);

    expect(await screen.findByText("Cette semaine n'a pas encore commencé.")).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Podium' })).not.toBeInTheDocument();
    expect(asked).toEqual([]);
  });

  it('marks a week that is not locked yet as provisional', async () => {
    answer();
    byWeek({ 3: timeOf('nina', 3_600) }, false);
    renderAt(`/challenges/${id}?category=cumulative_time&week=3`);

    expect(within(await section('Podium')).getByText('nina')).toBeInTheDocument();
    expect(
      screen.getByText(
        "Provisoire : ce classement peut encore changer jusqu'au lundi 23 novembre à 07 h, heure du défi.",
      ),
    ).toBeInTheDocument();
  });

  it('says nothing provisional of a locked week', async () => {
    answer();
    byWeek({ 2: timeOf('nina', 3_600) });
    renderAt(`/challenges/${id}?category=cumulative_time&week=2`);

    expect(within(await section('Podium')).getByText('nina')).toBeInTheDocument();
    expect(screen.queryByText(/^Provisoire/)).not.toBeInTheDocument();
  });

  it('shows the progress of the week in the elimination, even below 0', async () => {
    answer(timeAnd('elimination'));
    byWeek({
      3: [
        {
          type: 'elimination',
          ranked_count: 2,
          entries: [entry('nina', 1, 2_500), entry('hugo', 2, -500)],
        },
      ],
    });
    renderAt(`/challenges/${id}?category=elimination&week=3`);

    const podium = await section('Podium');
    expect(podium).toHaveTextContent('+2,5 km');
    expect(podium).toHaveTextContent('de progression');
    expect(within(await section('Suite du classement')).getByRole('listitem')).toHaveTextContent(
      /-0,5 km\s*de progression/,
    );
  });

  it('says when no one is ranked in the week', async () => {
    answer(timeAnd('elimination'));
    byWeek({ 1: [{ type: 'elimination', ranked_count: 0, entries: [] }] });
    renderAt(`/challenges/${id}?category=elimination&week=1`);

    expect(await screen.findByText("Personne n'est classé cette semaine.")).toBeInTheDocument();
  });

  it.each(['0', '5', '2.5', 'abc'])('shows the total for a wrong week %s', async (week) => {
    answer();
    const asked = byWeek({});
    renderAt(`/challenges/${id}?category=cumulative_time&week=${week}`);

    expect(within(await section('Podium')).getByText('julie')).toBeInTheDocument();
    expect((await view()).getByRole('button', { name: 'Total' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(asked).toEqual([]);
  });

  it('offers no week of the overall ranking', async () => {
    answer();
    byWeek({});
    renderAt(`/challenges/${id}?category=overall&week=3`);

    expect(await section('Podium')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Vue du classement' })).not.toBeInTheDocument();
  });
});
