import { fireEvent, render, screen } from '@testing-library/react';
import i18n from 'i18next';
import { http, HttpResponse } from 'msw';
import { useState } from 'react';
import type { Leaderboard, LeaderboardEntry, WodDivision } from '../../api/hooks/useChallenges';
import { mockMe } from '../../mocks/handlers';
import { server } from '../../mocks/server';
import { AppProviders } from '../../test/AppProviders';
import { createFakeAuth } from '../../test/fakeAuth';
import { WodPartRanking } from './WodPartRanking';

type Score = NonNullable<LeaderboardEntry['score']>;
type Part = Parameters<typeof WodPartRanking>[0]['part'];
const values = { time_seconds: null, rounds: null, reps: null, calories: null, load: null };
const score = (rx: boolean, value: Partial<Score>): Score => ({
  ...values,
  height_distance_meters: null,
  rx,
  ...value,
});

const line = (
  pseudo: string,
  rank: number,
  given: Score | null,
  id: string = crypto.randomUUID(),
) => ({
  rank,
  user: { id, pseudo, first_name: null, last_name: null, avatar: null },
  value: rank === 1 ? 25 : 15,
  abandoned: false,
  elimination: null,
  provisional_points: null,
  score: given,
});

/** The part's rankings; `mine`, the user's ranking of the WOD, scored on the part or not. */
function answer(
  lines: Partial<Record<WodDivision, LeaderboardEntry[]>>,
  { mine, status = 200 }: { mine?: WodDivision; status?: number } = {},
) {
  const user = line('marie_92', 2, null, mockMe.id);
  const overall = (mine ? [mine, 'scratch' as const] : []).map((division) => ({
    type: 'wod' as const,
    division,
    ranked_count: 2,
    podium: null,
    entries: [user],
    next_cursor: null,
    me: user,
  }));
  const categories = Object.entries(lines).map(([division, entries]) => ({
    type: 'wod' as const,
    division: division as WodDivision,
    ranked_count: entries.length,
    podium: null,
    entries,
    next_cursor: null,
    me: entries.find(({ user }) => user.id === mockMe.id) ?? null,
  }));
  server.use(
    http.get('*/api/v1/challenges/:challengeId/leaderboard', () =>
      HttpResponse.json<Leaderboard>({
        computed_at: '2026-12-02T12:00:00Z',
        week: null,
        categories: overall,
      }),
    ),
    http.get('*/api/v1/challenges/:challengeId/wods/:wodId/parts/:partId/leaderboard', () =>
      HttpResponse.json<Leaderboard>(
        { computed_at: '2026-12-02T12:00:00Z', week: null, categories },
        { status },
      ),
    ),
  );
}

function Ranking({ part }: { part: Part }) {
  const [division, setDivision] = useState<WodDivision | null>(null);
  return (
    <WodPartRanking
      challengeId="c1"
      wodId="w1"
      part={part}
      division={division}
      onDivision={setDivision}
    />
  );
}

function open(part: Part = { id: 'p1', score_type: 'time', load_unit: null }) {
  render(
    <AppProviders auth={createFakeAuth({ isAuthenticated: true, user: { id: 'auth0|1' } })}>
      <Ranking part={part} />
    </AppProviders>,
  );
}

const rows = async () =>
  (await screen.findAllByRole('listitem')).map(({ textContent }) => textContent);

describe('WodPartRanking', () => {
  beforeEach(() => i18n.changeLanguage('fr'));

  it('opens on the user ranking: score, Rx or Scaled and points, the score alone when given', async () => {
    const tied = score(true, { time_seconds: 702 });
    answer(
      {
        men: [line('marc', 1, null)],
        women: [
          line('julie', 1, tied),
          line('marie_92', 1, tied, mockMe.id),
          line('sofia', 3, score(false, { time_seconds: 591 })),
        ],
        scratch: [],
      },
      { mine: 'women' },
    );
    open();

    expect(await rows()).toEqual([
      '1 ex æquoJUjulieScore : 11:42Rx25 pts',
      '1 ex æquoMAToiScore : 11:42Rx25 pts',
      '3SOsofiaScore : 9:51Scaled15 pts',
    ]);
    expect(screen.getByRole('radio', { name: 'Femmes' })).toBeChecked();
    // Not a member: the server gives the rank and the points alone.
    fireEvent.click(screen.getByRole('radio', { name: 'Hommes' }));
    expect(await rows()).toEqual(['1MAmarc25 pts']);
  });

  it("opens on the user's division even without a score on the part", async () => {
    answer({ men: [], women: [], scratch: [line('marc', 1, null)] }, { mine: 'women' });
    open();

    expect(await screen.findByText(/Personne n'a encore de score/)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Femmes' })).toBeChecked();
  });

  it('shows a load in the unit of the part, by language, on the scratch without the user', async () => {
    answer({ men: [], women: [], scratch: [line('marc', 1, score(true, { load: 52.5 }))] });
    open({ id: 'p2', score_type: 'load', load_unit: 'kg' });

    expect(await rows()).toEqual(['1MAmarcScore : 52,5\u202fkgRx25 pts']);
    expect(screen.getByRole('radio', { name: 'Scratch' })).toBeChecked();
    await i18n.changeLanguage('en');
    expect(await screen.findByText('52.5 kg')).toBeInTheDocument();
  });

  it('offers to try again when the ranking fails', async () => {
    answer({}, { status: 500 });
    open();

    expect(await screen.findByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
  });

  it("never guesses the user's division when the WOD's leaderboard fails", async () => {
    answer({ men: [], women: [], scratch: [line('marc', 1, null)] }, { mine: 'women' });
    server.use(
      http.get(
        '*/api/v1/challenges/:challengeId/leaderboard',
        () => HttpResponse.json({ code: 'internal' }, { status: 500 }),
        { once: true },
      ),
    );
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByText(/Personne n'a encore de score/)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Femmes' })).toBeChecked();
  });
});
