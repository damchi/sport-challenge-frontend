import { fireEvent, render, screen, within } from '@testing-library/react';
import i18n from 'i18next';
import { http, HttpResponse } from 'msw';
import type {
  AdminChallengePreview,
  AdminCorrection,
} from '../../api/hooks/admin/useAdminCorrection';
import type { LeaderboardEntry } from '../../api/hooks/useChallenges';
import { mockAdminChallenges } from '../../mocks/handlers';
import { server } from '../../mocks/server';
import { AppProviders } from '../../test/AppProviders';
import { createFakeAuth } from '../../test/fakeAuth';
import { failure, refreshAll } from '../../test/refresh';
import { createTestQueryClient } from '../../test/render';
import { RecomputePreview } from './RecomputePreview';

const challenge = mockAdminChallenges[0];
if (!challenge) throw new Error('No mock challenge');

// What the change leaves as it was, besides the rankings and eliminations.
const unchanged = {
  title: 'Défi 1',
  status: 'ongoing' as const,
  reference_sport: { before: 'run', after: 'run' },
  results: null,
  weeks: [],
  points: [],
};

function entry(
  pseudo: string,
  rank: number | null,
  value: number | null,
  more: Partial<LeaderboardEntry> = {},
): LeaderboardEntry {
  return {
    rank,
    user: { id: `id-${pseudo}`, pseudo, first_name: null, last_name: null, avatar: null },
    value,
    abandoned: rank === null,
    elimination: null,
    provisional_points: null,
    score: null,
    ...more,
  };
}

function ranking(
  entries: LeaderboardEntry[],
  type: 'cumulative_time' | 'attendance' | 'wod' | 'points' = 'cumulative_time',
) {
  return {
    computed_at: '2026-11-24T12:00:00Z',
    wod: null,
    week: null,
    categories: [
      {
        type,
        ranked_count: entries.filter((line) => !line.abandoned).length,
        podium: null,
        entries,
        me: null,
        next_cursor: null,
      },
    ],
    overall: null,
  };
}

function renderPreview(challenges: AdminChallengePreview[], queryClient = createTestQueryClient()) {
  const correction: AdminCorrection = { dry_run: true, challenges };
  const auth = createFakeAuth({ isAuthenticated: true, user: { id: 'auth0|1' } });
  render(
    <AppProviders auth={auth} queryClient={queryClient}>
      <RecomputePreview correction={correction} />
    </AppProviders>,
  );
}

/** A category's card, by its name, once the challenge's sheet is read. */
async function category(name: string) {
  const heading = await screen.findByRole('heading', { level: 4, name });
  const card = heading.closest('section');
  if (!card) throw new Error(`No category ${name}`);
  return card;
}

/** The cells of a row, by the participant's name, spaces made plain. */
function row(card: HTMLElement, name: string) {
  const line = within(card).getByRole('rowheader', { name }).closest('tr');
  if (!line) throw new Error(`No row ${name}`);
  return within(line)
    .getAllByRole('cell')
    .map((cell) => cell.textContent?.replace(/\s/gu, ' '));
}

describe('RecomputePreview', () => {
  afterEach(async () => {
    await i18n.changeLanguage('fr');
  });

  it('shows the ranks that move, said in words, ties at the same rank', async () => {
    renderPreview([
      {
        challenge_id: challenge.id,
        ...unchanged,
        before: ranking([
          entry('ami_1', 1, 7200),
          entry('ami_2', 2, 3600),
          entry('ami_3', 3, 1800),
          entry('ami_9', 4, 600),
        ]),
        after: ranking([
          entry('ami_2', 1, 7200),
          entry('ami_3', 1, 7200),
          entry('ami_1', 3, 7200),
          entry('ami_9', 4, 600),
        ]),
        eliminations: [],
      },
    ]);

    expect(await screen.findByRole('heading', { level: 3, name: 'Défi 1' })).toBeInTheDocument();
    const card = await category('Temps cumulé');
    expect(
      within(card)
        .getAllByRole('columnheader')
        .map((header) => header.textContent),
    ).toEqual(['Participant', 'Rang', 'Avant', 'Après']);
    expect(row(card, 'ami_2')).toEqual(['Monte : 2e à 1er ex æquo', '1:00', '2:00']);
    expect(row(card, 'ami_3')).toEqual(['Monte : 3e à 1er ex æquo', '0:30', '2:00']);
    expect(row(card, 'ami_1')).toEqual(['Descend : 1er à 3e', '2:00', '2:00']);
    // The one whose value changes stands out; ami_9 does not move.
    expect(within(card).getByRole('rowheader', { name: 'ami_2' }).closest('tr')).toHaveClass(
      'bg-accent-soft',
    );
    expect(within(card).getByRole('rowheader', { name: 'ami_1' }).closest('tr')).not.toHaveClass(
      'bg-accent-soft',
    );
    expect(within(card).queryByRole('rowheader', { name: 'ami_9' })).not.toBeInTheDocument();
    expect(within(card).getByText('Les autres rangs ne bougent pas.')).toBeInTheDocument();
  });

  it('gives the attendance in sessions', async () => {
    renderPreview([
      {
        challenge_id: challenge.id,
        ...unchanged,
        before: ranking([entry('ami_1', 1, 2)], 'attendance'),
        after: ranking([entry('ami_1', 1, 1)], 'attendance'),
        eliminations: [],
      },
    ]);

    expect(row(await category('Présence'), 'ami_1')).toEqual(['1er', '2 séances', '1 séance']);
  });

  it.each([
    ['fr', 'Hommes', 'Femmes', 'pts', 'Sort du classement', 'Entre dans le classement'],
    ['en', 'Men', 'Women', 'pts', 'Leaves the ranking', 'Enters the ranking'],
  ])(
    'compares each WOD ranking with the one of its division (%s)',
    async (language, men, women, points, leaves, enters) => {
      await i18n.changeLanguage(language);
      const wod = (division: 'men' | 'women' | 'scratch', entries: LeaderboardEntry[]) =>
        ranking(entries, 'wod').categories.map((category) => ({ ...category, division }));
      const board = (...rankings: ReturnType<typeof wod>[]) => ({
        ...ranking([]),
        categories: rankings.flat(),
      });
      const everyone = wod('scratch', [
        entry('ami_1', 1, 40),
        entry('ami_2', 2, 30),
        entry('ami_3', 3, 20),
      ]);
      // ami_2 goes from the men to the women.
      renderPreview([
        {
          challenge_id: challenge.id,
          ...unchanged,
          before: board(
            wod('men', [entry('ami_1', 1, 50), entry('ami_2', 2, 40)]),
            wod('women', [entry('ami_3', 1, 25)]),
            everyone,
          ),
          after: board(
            wod('men', [entry('ami_1', 1, 50)]),
            wod('women', [entry('ami_2', 1, 50), entry('ami_3', 2, 18)]),
            everyone,
          ),
          eliminations: [],
        },
      ]);

      const menTable = await screen.findByRole('region', { name: `WOD · ${men}` });
      const womenTable = screen.getByRole('region', { name: `WOD · ${women}` });
      expect(row(menTable, 'ami_2')).toEqual([
        expect.stringContaining(leaves),
        `40 ${points}`,
        '—',
      ]);
      expect(within(menTable).queryByRole('rowheader', { name: 'ami_1' })).not.toBeInTheDocument();
      expect(row(womenTable, 'ami_2')).toEqual([
        expect.stringContaining(enters),
        '—',
        `50 ${points}`,
      ]);
      expect(row(womenTable, 'ami_3')).toEqual([
        expect.stringMatching(/^(Descend|Down)/),
        `25 ${points}`,
        `18 ${points}`,
      ]);
      // Nothing moves in the scratch: no table.
      expect(screen.getByRole('heading', { level: 4, name: 'WOD · Scratch' })).toBeInTheDocument();
      expect(screen.queryByRole('region', { name: 'WOD · Scratch' })).not.toBeInTheDocument();
    },
  );

  it.each([
    ['fr', 'Hommes', 'Points par semaine', 'Semaine', 'Provisoire', '0 pt', /^Aucun rang/u],
    ['en', 'Men', 'Points by week', 'Week', 'Provisional', '0 pts', /^No rank/u],
  ])(
    'shows the WOD points a change moves, in their ranking (%s)',
    async (language, men, title, week, provisional, zero, nothing) => {
      await i18n.changeLanguage(language);
      const line = entry('ami_1', 1, 50);
      const board = {
        ...ranking([]),
        categories: (['men', 'women', 'scratch'] as const).flatMap((division) =>
          ranking([line], 'wod').categories.map((category) => ({ ...category, division })),
        ),
      };
      const inMen = { user: line.user, division: 'men' as const };
      renderPreview([
        {
          challenge_id: challenge.id,
          ...unchanged,
          before: board,
          after: board,
          points: [
            { ...inMen, week_number: 1, before: 50, after: 40, provisional: false },
            { ...inMen, week_number: 2, before: 0, after: 1, provisional: true },
            {
              ...inMen,
              division: 'scratch',
              week_number: 1,
              before: 45,
              after: 35,
              provisional: false,
            },
          ],
          eliminations: [],
        },
      ]);

      const table = await screen.findByRole('region', { name: `WOD · ${men} ${title}` });
      const [, ...lines] = within(table).getAllByRole('row');
      expect(lines.map((shown) => shown.textContent?.replace(/\s/gu, ' '))).toEqual([
        `ami_1${week} 150 pts40 pts`,
        `ami_1${week} 2 ${provisional}${zero}1 pt`,
      ]);
      const scratch = screen.getByRole('region', { name: `WOD · Scratch ${title}` });
      expect(row(scratch, 'ami_1')).toEqual([`${week} 1`, '45 pts', '35 pts']);
      // Only the women's, where no points change, says that nothing does.
      expect(screen.getAllByRole('region', { name: new RegExp(title, 'u') })).toHaveLength(2);
      expect(screen.getAllByText(nothing)).toHaveLength(1);
    },
  );

  it('shows the Grand prix points a change moves, not in the other categories', async () => {
    const line = entry('ami_1', 1, 50);
    const board = {
      ...ranking([]),
      categories: [...ranking([line]).categories, ...ranking([line], 'points').categories],
    };
    renderPreview([
      {
        challenge_id: challenge.id,
        ...unchanged,
        before: board,
        after: board,
        points: [{ user: line.user, week_number: 3, before: 12, after: 15, provisional: true }],
        eliminations: [],
      },
    ]);

    const table = await screen.findByRole('region', { name: 'Grand prix Points par semaine' });
    expect(row(table, 'ami_1')).toEqual(['Semaine 3 Provisoire', '12 pts', '15 pts']);
    expect(screen.getAllByRole('region', { name: /Points par semaine/u })).toHaveLength(1);
  });

  it('says who leaves the ranking, and a category where nothing changes', async () => {
    renderPreview([
      {
        challenge_id: challenge.id,
        ...unchanged,
        before: ranking([entry('ami_1', 1, 7200), entry('ami_2', 2, 3600)]),
        after: ranking([entry('ami_2', 1, 3600), entry('ami_1', null, null)]),
        eliminations: [],
      },
      {
        challenge_id: mockAdminChallenges[1]?.id ?? '',
        ...unchanged,
        before: ranking([entry('ami_1', 1, 7200)]),
        after: ranking([entry('ami_1', 1, 7200)]),
        eliminations: [],
      },
    ]);

    await screen.findByRole('heading', { level: 3, name: 'Défi 2' });
    await screen.findByRole('heading', { level: 3, name: 'Défi 1' });
    const [first, second] = screen.getAllByRole('heading', { level: 4, name: 'Temps cumulé' });
    const card = first?.closest('section');
    if (!card || !second) throw new Error('No categories');
    expect(row(card, 'ami_1')).toEqual(['Sort du classement : 1erA abandonné', '2:00', '—']);
    expect(row(card, 'ami_2')).toEqual(['Monte : 2e à 1er', '1:00', '1:00']);
    expect(
      within(second.closest('section') ?? document.body).getByText(
        'Aucun rang ni aucune valeur ne change.',
      ),
    ).toBeInTheDocument();
  });

  it('says who enters the ranking, and hides a line whose shown value does not change', async () => {
    const out = { eliminated_week: 2 } as LeaderboardEntry['elimination'];
    renderPreview([
      {
        challenge_id: challenge.id,
        ...unchanged,
        before: ranking([
          entry('ami_1', 1, 7200),
          entry('ami_2', null, null),
          entry('ami_3', 2, 600, { elimination: out }),
        ]),
        after: ranking([
          entry('ami_1', 1, 7200),
          entry('ami_2', 2, 3600, { abandoned: false }),
          entry('ami_3', 3, 900, { elimination: out }),
        ]),
        eliminations: [],
      },
    ]);

    const card = await category('Temps cumulé');
    expect(row(card, 'ami_2')).toEqual(['Entre dans le classement : A abandonné2e', '—', '1:00']);
    // Eliminated before and after: no value shown, so nothing to show.
    expect(within(card).queryByRole('rowheader', { name: 'ami_3' })).not.toBeInTheDocument();
  });

  it('says an elimination moved to another week, or changed in the same one', async () => {
    const user = (pseudo: string) => ({
      id: `id-${pseudo}`,
      pseudo,
      first_name: null,
      last_name: null,
    });
    renderPreview([
      {
        challenge_id: challenge.id,
        ...unchanged,
        before: ranking([entry('ami_1', 1, 7200)]),
        after: ranking([entry('ami_1', 1, 7200)]),
        eliminations: [
          {
            user: user('ami_5'),
            before: { week_number: 2, distance_meters: 8000, required_meters: 10_000 },
            after: { week_number: 3, distance_meters: 9000, required_meters: 12_000 },
          },
          {
            user: user('ami_6'),
            before: { week_number: 3, distance_meters: 5000, required_meters: 12_000 },
            after: { week_number: 3, distance_meters: 6000, required_meters: 12_000 },
          },
        ],
      },
    ]);

    const moved = (await screen.findByText(/ami_5 est éliminé en semaine 3/u)).closest('li');
    expect(moved?.textContent?.replace(/\s/gu, ' ')).toBe(
      'Élimination : ami_5 est éliminé en semaine 3 au lieu de la semaine 2. 9 km pour un minimum de 12 km.',
    );
    const kept = screen.getByText(/ami_6 reste éliminé en semaine 3/u).closest('li');
    expect(kept?.textContent?.replace(/\s/gu, ' ')).toBe(
      'Élimination : ami_6 reste éliminé en semaine 3. Avant : 5 km pour un minimum de 12 km. Après : 6 km pour un minimum de 12 km.',
    );
  });

  it('says the eliminations that change, by words and colour', async () => {
    renderPreview([
      {
        challenge_id: challenge.id,
        ...unchanged,
        before: ranking([entry('ami_1', 1, 7200)]),
        after: ranking([entry('ami_1', 1, 7200)]),
        eliminations: [
          {
            user: { id: 'id-ami_5', pseudo: 'ami_5', first_name: null, last_name: null },
            before: { week_number: 2, distance_meters: 8000, required_meters: 10_000 },
            after: null,
          },
          {
            user: { id: 'id-ami_6', pseudo: 'ami_6', first_name: null, last_name: null },
            before: null,
            after: { week_number: 3, distance_meters: 5000, required_meters: 12_000 },
          },
        ],
      },
    ]);

    const removed = (await screen.findByText(/ami_5 n'est plus éliminé en semaine 2/u)).closest(
      'li',
    );
    expect(removed?.textContent?.replace(/\s/gu, ' ')).toBe(
      "Élimination : ami_5 n'est plus éliminé en semaine 2. Distance faite : 8 km pour un minimum de 10 km.",
    );
    expect(removed).toHaveClass('bg-ok-bg');
    const given = screen.getByText(/ami_6 est éliminé en semaine 3/u).closest('li');
    expect(given?.textContent?.replace(/\s/gu, ' ')).toBe(
      'Élimination : ami_6 est éliminé en semaine 3. 5 km pour un minimum de 12 km.',
    );
    expect(given).toHaveClass('bg-risk-bg');
  });

  it('shows the whole ranking after a restore, and says why there is none before', async () => {
    renderPreview([
      {
        challenge_id: challenge.id,
        ...unchanged,
        before: null,
        after: ranking([entry('ami_1', 1, 7200)]),
        eliminations: [],
      },
    ]);

    expect(
      await screen.findByText('Pas de classement avant : le défi est supprimé.'),
    ).toBeInTheDocument();
    const card = await category('Temps cumulé');
    expect(
      within(card)
        .getAllByRole('columnheader')
        .map((header) => header.textContent),
    ).toEqual(['Participant', 'Rang', 'Après']);
    expect(row(card, 'ami_1')).toEqual(['1er', '2:00']);
  });

  it('shows the whole ranking before a deletion, and says why there is none after', async () => {
    renderPreview([
      {
        challenge_id: challenge.id,
        ...unchanged,
        before: ranking([entry('ami_1', 1, 7200)]),
        after: null,
        eliminations: [],
      },
    ]);

    expect(
      await screen.findByText('Pas de classement après : le défi sera supprimé.'),
    ).toBeInTheDocument();
    const card = await category('Temps cumulé');
    expect(
      within(card)
        .getAllByRole('columnheader')
        .map((header) => header.textContent),
    ).toEqual(['Participant', 'Rang', 'Avant']);
    expect(row(card, 'ami_1')).toEqual(['1er', '2:00']);
  });

  it('never makes up a rank the server does not give', async () => {
    renderPreview([
      {
        challenge_id: challenge.id,
        ...unchanged,
        before: ranking([entry('ami_1', 1, 7200)]),
        after: ranking([entry('ami_1', null, 7200, { abandoned: false })]),
        eliminations: [],
      },
    ]);

    const card = await category('Temps cumulé');
    expect(row(card, 'ami_1')[0]).toBe('Sort du classement : 1erPas dans le classement');
  });

  it("waits for the challenge's sheet, then offers to read it again when it fails", async () => {
    let fail = true;
    server.use(
      http.get('*/api/v1/admin/challenges/:challengeId', () =>
        fail
          ? HttpResponse.json(
              { error: { code: 'internal_error', message: 'Boom' } },
              { status: 500 },
            )
          : undefined,
      ),
    );
    renderPreview([
      {
        challenge_id: challenge.id,
        ...unchanged,
        before: ranking([entry('ami_1', 1, 7200)]),
        after: ranking([entry('ami_1', 1, 9000)]),
        eliminations: [],
      },
    ]);

    expect(screen.getByRole('status')).toBeInTheDocument();
    const retry = await screen.findByRole('button', { name: 'Réessayer' });
    expect(screen.queryByRole('heading', { level: 4 })).not.toBeInTheDocument();
    fail = false;
    fireEvent.click(retry);

    expect(await screen.findByRole('heading', { level: 3, name: 'Défi 1' })).toBeInTheDocument();
  });

  it('says when the change touches no ranking', () => {
    renderPreview([]);

    expect(screen.getByText('Cette modification ne touche aucun classement.')).toBeInTheDocument();
  });

  it.each([500, 429] as const)(
    "keeps the challenge's card when reading its sheet again fails (%i)",
    async (status) => {
      const queryClient = createTestQueryClient();
      renderPreview(
        [
          {
            challenge_id: challenge.id,
            ...unchanged,
            before: ranking([entry('ami_1', 1, 7200)]),
            after: ranking([entry('ami_1', 1, 9000)]),
            eliminations: [],
          },
        ],
        queryClient,
      );
      await screen.findByRole('heading', { level: 3, name: 'Défi 1' });

      server.use(http.get('*/api/v1/admin/challenges/:challengeId', () => failure(status)));
      await refreshAll(queryClient);

      expect(screen.getByRole('heading', { level: 3, name: 'Défi 1' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Réessayer' })).not.toBeInTheDocument();
    },
  );
});
