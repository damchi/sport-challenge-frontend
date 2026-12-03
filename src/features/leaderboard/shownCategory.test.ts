import type { CategoryRanking, LeaderboardEntry } from '../../api/hooks/useChallenges';
import { shownDivision } from './shownCategory';

// Of someone who abandoned: still in their division.
const line: LeaderboardEntry = {
  rank: null,
  user: { id: 'me', pseudo: 'me', first_name: null, last_name: null, avatar: null },
  value: null,
  abandoned: true,
  elimination: null,
  provisional_points: null,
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
