import { shownRanking } from './shownCategory';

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
