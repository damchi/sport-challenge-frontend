import type { QueryClient } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18n from 'i18next';
import { http, HttpResponse } from 'msw';
import { useState } from 'react';
import type { Leaderboard, LeaderboardEntry, WodDivision } from '../../api/hooks/useChallenges';
import { mockMe } from '../../mocks/handlers';
import { server } from '../../mocks/server';
import { AppProviders } from '../../test/AppProviders';
import { createFakeAuth } from '../../test/fakeAuth';
import { failure, refreshAll } from '../../test/refresh';
import { createTestQueryClient } from '../../test/render';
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

const partUrl = '*/api/v1/challenges/:challengeId/wods/:wodId/parts/:partId/leaderboard';

const line = (
  pseudo: string,
  rank: number,
  given: Score | null,
  id: string = crypto.randomUUID(),
) => ({
  rank,
  user: { id, pseudo, first_name: null, last_name: null, avatar: null },
  value: rank === 1 ? 25 : rank <= 3 ? 15 : 10,
  abandoned: false,
  elimination: null,
  provisional_points: null,
  score: given,
});

/**
 * The part's rankings; `mine`, the user's ranking of the WOD, scored on the
 * part or not; `unscored`, those without a score yet, in every ranking.
 */
function answer(
  lines: Partial<Record<WodDivision, LeaderboardEntry[]>>,
  {
    mine,
    status = 200,
    unscored = [],
  }: { mine?: WodDivision; status?: number; unscored?: LeaderboardEntry['user'][] } = {},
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
  server.use(
    http.get('*/api/v1/challenges/:challengeId/leaderboard', () =>
      HttpResponse.json<Leaderboard>({
        computed_at: '2026-12-02T12:00:00Z',
        week: null,
        overall: null,
        categories: overall,
      }),
    ),
    http.get(partUrl, ({ request }) => {
      const query = new URL(request.url).searchParams;
      const division = query.get('division') as WodDivision;
      const all = lines[division] ?? [];
      // The podium, then `limit` lines from the cursor (the offset here).
      const podium = all.filter(({ rank }) => (rank ?? 0) <= 3);
      const after = all.slice(podium.length);
      const offset = Number(query.get('cursor') ?? 0);
      const end = offset + Number(query.get('limit'));
      const ranking = {
        type: 'wod' as const,
        division,
        ranked_count: all.length,
        podium,
        entries: after.slice(offset, end),
        next_cursor: end < after.length ? String(end) : null,
        me: all.find(({ user }) => user.id === mockMe.id) ?? null,
        unscored,
      };
      return HttpResponse.json<Leaderboard>(
        { computed_at: '2026-12-02T12:00:00Z', week: null, categories: [ranking], overall: null },
        { status },
      );
    }),
  );
}

type Lock = Parameters<typeof WodPartRanking>[0]['lock'];

function Ranking({ part, lock }: { part: Part; lock: Lock }) {
  const [division, setDivision] = useState<WodDivision | null>(null);
  return (
    <WodPartRanking
      challengeId="c1"
      wodId="w1"
      part={part}
      division={division}
      onDivision={setDivision}
      lock={lock}
    />
  );
}

function open(
  part: Part = { id: 'p1', score_type: 'time', load_unit: null },
  lock?: Lock,
  queryClient?: QueryClient,
) {
  render(
    <AppProviders
      auth={createFakeAuth({ isAuthenticated: true, user: { id: 'auth0|1' } })}
      queryClient={queryClient}
    >
      <Ranking part={part} lock={lock} />
    </AppProviders>,
  );
}

// The week locks on Monday 7 December at 7:00 in Montréal, after the computation.
const lock = { at: '2026-12-07T12:00:00Z', timeZone: 'America/Montreal' };
const person = (pseudo: string, id: string = crypto.randomUUID()) => line(pseudo, 1, null, id).user;

/** The time zone of the device. */
const device = (timeZone: string) => {
  const resolved = Intl.DateTimeFormat.prototype.resolvedOptions;
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(function (
    this: Intl.DateTimeFormat,
  ) {
    return { ...resolved.call(this), timeZone };
  });
};

/** The lines under a heading: the podium, or the rest of the ranking. */
const rows = async (heading = 'Podium') =>
  (
    await within(await screen.findByRole('region', { name: heading })).findAllByRole('listitem')
  ).map(({ textContent }) => textContent);

/** `count` lines after a podium of three, ranked 4 and on; the user's at `mine`. */
const longRanking = (count: number, mine?: number) => [
  ...['ana', 'ben', 'cleo'].map((pseudo, index) => line(pseudo, index + 1, null)),
  ...Array.from({ length: count }, (_, index) =>
    line(`p${index + 4}`, index + 4, null, index + 4 === mine ? mockMe.id : undefined),
  ),
];
const ranks = async () =>
  (await rows('Suite du classement')).map((text) => Number(/^\d+/.exec(text ?? '')?.[0]));

describe('WodPartRanking', () => {
  beforeEach(() => i18n.changeLanguage('fr'));
  afterEach(() => vi.restoreAllMocks());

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

    // The podium, ties included, with the score and Rx or Scaled.
    expect(await rows()).toEqual([
      '1erex æquoJUjulieScore : 11:4211 minutes 42 secondesRx25 pts',
      '1erex æquoMAToiScore : 11:4211 minutes 42 secondesRx25 pts',
      '3eSOsofiaScore : 9:519 minutes 51 secondesScaled15 pts',
    ]);
    // A time read out as a duration, as on an activity card, its written form hidden.
    expect(screen.getAllByText('11:42')[0]).toHaveAttribute('aria-hidden', 'true');
    const divisions = screen.getByRole('group', { name: 'Division du classement' });
    expect(within(divisions).getByRole('radio', { name: 'Femmes' })).toBeChecked();
    // Not a member: the server gives the rank and the points alone.
    fireEvent.click(screen.getByRole('radio', { name: 'Hommes' }));
    expect(await rows()).toEqual(['1erMAmarc25 pts']);
    // Everyone has a score, or the week is locked: the server lists no one.
    expect(screen.queryByText('Pas encore de score')).not.toBeInTheDocument();
  });

  it('lists who has no score yet in the server order, until the lock in its time zone', async () => {
    device('Europe/Paris');
    answer(
      { scratch: [line('marc', 1, null)] },
      { unscored: [person('zoe'), person('marie_92', mockMe.id)] },
    );
    open(undefined, lock);

    // Under the ranking, the user named as everywhere, for any reader.
    expect(await rows('Pas encore de score')).toEqual([
      "ZOzoejusqu'au 7 déc., 7:00",
      "MAToijusqu'au 7 déc., 7:00",
    ]);
    // The time zone named once, by the note on the provisional points.
    expect(screen.getByText(/^Les points deviennent définitifs/)).toBeInTheDocument();
    expect(screen.getAllByText(/heure .*de l’Est/)).toHaveLength(1);
  });

  it('lists who has no score yet when no one has one, naming the time zone', async () => {
    device('Europe/Paris');
    answer({ scratch: [] }, { unscored: [person('leo')] });
    open(undefined, lock);

    expect(await screen.findByText(/Personne n'a encore de score/)).toBeInTheDocument();
    expect(await rows('Pas encore de score')).toEqual(["LEleojusqu'au 7 déc., 7:00"]);
    const section = screen.getByRole('region', { name: 'Pas encore de score' });
    expect(within(section).getByText(/heure .*de l’Est/)).toBeInTheDocument();
  });

  it('gives no deadline without the lock of the week', async () => {
    answer({ scratch: [] }, { unscored: [person('leo')] });
    open();

    expect(await rows('Pas encore de score')).toEqual(['LEleo']);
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

    expect(await rows()).toEqual(['1erMAmarcScore : 52,5\u202fkgRx25 pts']);
    expect(screen.getByRole('radio', { name: 'Scratch' })).toBeChecked();
    await i18n.changeLanguage('en');
    expect(await screen.findByText('52.5 kg')).toBeInTheDocument();
  });

  it('reads out a time not finished at the cap without its middle dot', async () => {
    answer({ scratch: [line('marc', 1, score(true, { reps: 92 }))] });
    open();

    expect(await rows()).toEqual([
      '1erMAmarcScore : Cap · 92\u00a0repsCap atteint, 92\u00a0repsRx25 pts',
    ]);
    expect(screen.getByText('Cap · 92 reps')).toHaveAttribute('aria-hidden', 'true');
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

  it("keeps the ranking when the WOD's leaderboard fails to reload", async () => {
    answer({ men: [], women: [line('lea', 1, null)], scratch: [] }, { mine: 'women' });
    const queryClient = createTestQueryClient();
    open(undefined, undefined, queryClient);
    expect(await rows()).toHaveLength(1);

    server.use(http.get('*/api/v1/challenges/:challengeId/leaderboard', () => failure(500)));
    await refreshAll(queryClient);

    expect(await rows()).toHaveLength(1);
    expect(screen.getByRole('radio', { name: 'Femmes' })).toBeChecked();
    expect(screen.queryByRole('button', { name: 'Réessayer' })).not.toBeInTheDocument();
  });

  it('shows 10 lines after the podium, then the next page, and keeps the size chosen', async () => {
    answer({ scratch: longRanking(25) });
    open();

    expect(await ranks()).toEqual([4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    fireEvent.click(screen.getByRole('button', { name: 'Charger plus' }));
    await waitFor(async () => expect(await ranks()).toHaveLength(20));
    expect(await rows()).toHaveLength(3);

    fireEvent.click(screen.getByRole('radio', { name: 'Tout' }));
    await waitFor(async () => expect(await ranks()).toHaveLength(25));
    expect(screen.queryByRole('button', { name: 'Charger plus' })).not.toBeInTheDocument();
    expect(await rows()).toHaveLength(3);
    expect(localStorage.getItem('sport-challenge:page-size:wodPartRanking')).toBe('all');
  });

  it('keeps every tie at the third rank in the podium', async () => {
    answer({
      scratch: [
        line('ana', 1, null),
        line('ben', 2, null),
        line('cleo', 3, null),
        line('dan', 3, null),
        line('eve', 5, null),
      ],
    });
    open();

    expect((await rows()).map((text) => text?.slice(0, 2))).toEqual(['1e', '2e', '3e', '3e']);
    expect(await rows('Suite du classement')).toEqual(['5EVeve10 pts']);
  });

  it('keeps the lines loaded with a retry when the next page fails', async () => {
    answer({ scratch: longRanking(25) });
    server.use(
      http.get(partUrl, ({ request }) =>
        new URL(request.url).searchParams.has('cursor')
          ? HttpResponse.json(
              { error: { code: 'validation_failed', message: 'Invalid' } },
              { status: 400 },
            )
          : undefined,
      ),
    );
    open();

    expect(await ranks()).toHaveLength(10);
    fireEvent.click(screen.getByRole('button', { name: 'Charger plus' }));
    expect(await screen.findByText("La suite n'a pas pu être chargée.")).toBeInTheDocument();
    expect(await ranks()).toHaveLength(10);
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
  });

  it("shows the user's line before its page is loaded, never twice", async () => {
    answer({ scratch: longRanking(25, 20) });
    open();

    expect((await ranks()).at(-1)).toBe(20);
    expect(await rows('Suite du classement')).toContain('20P2Toi10 pts');
    // It stays on screen, the other rows left to the browser off screen.
    const mine = screen.getByText('Toi').closest('li');
    expect(mine).toHaveClass('sticky');
    expect(screen.getByText('p4').closest('li')).not.toHaveClass('sticky');
    fireEvent.click(screen.getByRole('button', { name: 'Charger plus' }));
    await waitFor(async () =>
      expect(await ranks()).toEqual(Array.from({ length: 20 }, (_, index) => index + 4)),
    );
  });

  it('starts again from the first page when the cursor is stale', async () => {
    answer({ scratch: longRanking(25) });
    const cursors: (string | null)[] = [];
    let stale = true;
    server.use(
      http.get(partUrl, ({ request }) => {
        const cursor = new URL(request.url).searchParams.get('cursor');
        cursors.push(cursor);
        if (!stale || cursor === null) return undefined;
        stale = false;
        return HttpResponse.json(
          { error: { code: 'cursor_invalid', message: 'Cursor invalid' } },
          { status: 400 },
        );
      }),
    );
    open();

    expect(await ranks()).toHaveLength(10);
    fireEvent.click(screen.getByRole('button', { name: 'Charger plus' }));
    await waitFor(() => expect(cursors).toEqual([null, '10', null]));
    expect(await ranks()).toHaveLength(10);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('reads in English', async () => {
    device('America/Montreal');
    answer({ scratch: longRanking(1) }, { unscored: [person('leo')] });
    await i18n.changeLanguage('en');
    open(undefined, lock);

    // The space before AM depends on the ICU data.
    expect(await rows('No score yet')).toEqual([
      expect.stringMatching(/^LEleountil Dec 7, 7:00\sAM$/),
    ]);
    expect(screen.getByRole('region', { name: 'No score yet' }).querySelector('p')).toBeNull();

    expect(await rows('Rest of the ranking')).toEqual(['4P4p410 pts']);
    expect(screen.getByRole('radio', { name: 'All' })).toBeInTheDocument();
    expect((await rows('Podium'))[0]).toBe('1stANana25 pts');
  });
});
