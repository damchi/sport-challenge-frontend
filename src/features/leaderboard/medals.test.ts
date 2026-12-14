import { describe, expect, it } from 'vitest';
import type { ChallengeDetail, OverallEntry } from '../../api/hooks/useChallenges';
import { isProvisional, medalsByWeek } from './medals';

type Medal = OverallEntry['medals'][number];

describe('medalsByWeek', () => {
  it('groups the medals by week, the most recent first and the final ones last', () => {
    // The server's order: by place, then week, the final last, then category.
    const medals: Medal[] = [
      { category: 'cumulative_time', week: 1, place: 'gold' },
      { category: 'cumulative_time', week: 3, place: 'gold' },
      { category: 'cumulative_time', week: null, place: 'gold' },
      { category: 'cumulative_distance', week: 1, place: 'silver' },
      { category: 'cumulative_distance', week: null, place: 'bronze' },
      { category: 'elimination', week: 1, place: 'bronze' },
    ];
    expect(medalsByWeek(medals)).toEqual([
      { week: 3, medals: [medals[1]] },
      // Inside a week, the server's order: from gold to bronze.
      { week: 1, medals: [medals[0], medals[3], medals[5]] },
      { week: null, medals: [medals[2], medals[4]] },
    ]);
  });

  it("keeps the server's order inside a week, even a bronze before a gold", () => {
    const medals: Medal[] = [
      { category: 'elimination', week: 2, place: 'bronze' },
      { category: 'cumulative_time', week: 2, place: 'gold' },
    ];
    expect(medalsByWeek(medals)).toEqual([{ week: 2, medals }]);
  });

  it('keeps the weeks without a medal out, and gives nothing without a medal', () => {
    const medals: Medal[] = [
      { category: 'points', week: 2, place: 'silver' },
      { category: 'points', week: 12, place: 'gold' },
    ];
    expect(medalsByWeek(medals).map((run) => run.week)).toEqual([12, 2]);
    expect(medalsByWeek([])).toEqual([]);
  });
});

describe('isProvisional', () => {
  // Two weeks, each locked at 7 am the first day of the next one; the last
  // one's lock freezes the results.
  const weeks: ChallengeDetail['weeks'] = [
    {
      number: 1,
      starts_at: '2026-11-02T05:00:00Z',
      ends_at: '2026-11-09T05:00:00Z',
      locks_at: '2026-11-09T12:00:00Z',
    },
    {
      number: 2,
      starts_at: '2026-11-09T05:00:00Z',
      ends_at: '2026-11-16T05:00:00Z',
      locks_at: '2026-11-16T12:00:00Z',
    },
  ];

  it('says a week over but not locked yet provisional, not once locked', () => {
    // Monday, between midnight and 7 am: the week is over, not locked.
    expect(isProvisional(1, '2026-11-09T08:00:00Z', weeks)).toBe(true);
    expect(isProvisional(1, '2026-11-09T12:00:00Z', weeks)).toBe(false);
    expect(isProvisional(1, '2026-11-12T08:00:00Z', weeks)).toBe(false);
  });

  it('says the final medals provisional until the last week locks', () => {
    expect(isProvisional(null, '2026-11-16T08:00:00Z', weeks)).toBe(true);
    expect(isProvisional(null, '2026-11-16T12:00:00Z', weeks)).toBe(false);
  });

  it('says nothing of a week the challenge does not have', () => {
    expect(isProvisional(3, '2026-11-09T08:00:00Z', weeks)).toBe(false);
    expect(isProvisional(null, '2026-11-09T08:00:00Z', [])).toBe(false);
  });
});
