import type { CategoryRanking, LeaderboardEntry } from '../../api/hooks/useChallenges';
import { myLines, shownDivision, shownRanking, shownWeek } from './shownCategory';

// Of someone who abandoned: still in their division.
const line: LeaderboardEntry = {
  rank: null,
  user: { id: 'me', pseudo: 'me', first_name: null, last_name: null, avatar: null },
  value: null,
  abandoned: true,
  elimination: null,
  provisional_points: null,
  score: null,
};

/** The rankings of a CrossFit challenge, with the user's line in `mine`. */
function rankings(...mine: (CategoryRanking['division'] | 'attendance')[]) {
  return [
    { type: 'attendance' as const, me: mine.includes('attendance') ? line : null },
    ...(['men', 'women', 'scratch'] as const).map((division) => ({
      type: 'wod' as const,
      division,
      me: mine.includes(division) ? line : null,
    })),
  ];
}

describe('myLines', () => {
  it("gives the server's line of the user in each category that has one, in order", () => {
    const lines = myLines(rankings('attendance', 'scratch'));
    expect(lines.map(({ category }) => category)).toEqual([
      { type: 'attendance', me: line },
      { type: 'wod', division: 'scratch', me: line },
    ]);
    expect(lines.every(({ entry }) => entry === line)).toBe(true);
  });

  it('gives none to someone in no ranking', () => {
    expect(myLines(rankings())).toEqual([]);
  });
});

describe('shownDivision', () => {
  it.each([
    ['the division of a participant', rankings('attendance', 'women', 'scratch'), null, 'women'],
    ['the scratch without a division', rankings('attendance', 'scratch'), null, 'scratch'],
    ['the scratch for a visitor', rankings(), null, 'scratch'],
    ['the one of the address', rankings('men', 'scratch'), 'women', 'women'],
    ['the division when the address is unknown', rankings('men', 'scratch'), 'other', 'men'],
  ])('opens %s', (_, categories, asked, expected) => {
    expect(shownDivision(categories, asked)).toBe(expected);
  });
});

describe('shownWeek', () => {
  it('opens a started week of the address, else the general ranking', () => {
    const started = [{ number: 1 }, { number: 2 }];
    expect([shownWeek(started, '2'), shownWeek(started, '3')]).toEqual([2, undefined]);
    expect([shownWeek(started, '02'), shownWeek(started, null)]).toEqual([undefined, undefined]);
  });
});

const categories = [{ type: 'cumulative_time' }, { type: 'cumulative_distance' }];

describe('shownRanking', () => {
  it('opens the overall ranking by default, or for a category the challenge lacks', () => {
    expect(shownRanking(categories, null, true)).toBe('overall');
    expect(shownRanking(categories, 'elimination', true)).toBe('overall');
    expect(shownRanking(categories, 'overall', true)).toBe('overall');
  });

  it('opens the category of the address', () => {
    expect(shownRanking(categories, 'cumulative_distance', true)).toBe(categories[1]);
  });

  it('opens the first category of a challenge without an overall ranking (CrossFit)', () => {
    expect(shownRanking(categories, null, false)).toBe(categories[0]);
    expect(shownRanking(categories, 'elimination', false)).toBe(categories[0]);
    expect(shownRanking(categories, 'overall', false)).toBe(categories[0]);
  });
});
