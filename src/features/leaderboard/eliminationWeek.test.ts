import { eliminationLine, type Progress } from './eliminationWeek';

const progress = (overrides: Partial<Progress>): Progress => ({
  status: null,
  eliminated_week: null,
  minimum_meters: null,
  distance_meters: 0,
  week_ends_at: '2026-11-28T05:00:00Z',
  progress_meters: null,
  double_or_nothing: false,
  ...overrides,
});

describe('eliminationLine', () => {
  it('says the week of the elimination once eliminated', () => {
    expect(
      eliminationLine(progress({ status: 'eliminated', eliminated_week: 3, week_ends_at: null })),
    ).toEqual({ kind: 'eliminated', week: 3 });
  });

  it('gives a survivor its week against the minimum, the bar capped at 1', () => {
    expect(
      eliminationLine(
        progress({ status: 'at_risk', minimum_meters: 25_000, distance_meters: 18_000 }),
      ),
    ).toMatchObject({ kind: 'live', done: 18_000, minimum: 25_000, share: 0.72 });
    expect(
      eliminationLine(
        progress({ status: 'reached', minimum_meters: 10_000, distance_meters: 12_000 }),
      ),
    ).toMatchObject({ kind: 'live', share: 1, double: false });
  });

  it.each([0, 3_000])('fills the bar for a minimum of 0, with %d m done', (done) => {
    expect(
      eliminationLine(progress({ status: 'reached', minimum_meters: 0, distance_meters: done })),
    ).toMatchObject({ kind: 'live', done, minimum: 0, share: 1 });
  });

  it('flags a double-or-nothing week, against the doubled minimum the server gives', () => {
    expect(
      eliminationLine(
        progress({
          status: 'in_progress',
          minimum_meters: 20_000,
          distance_meters: 5_000,
          double_or_nothing: true,
        }),
      ),
    ).toEqual({
      kind: 'live',
      status: 'in_progress',
      done: 5_000,
      minimum: 20_000,
      share: 0.25,
      double: true,
    });
  });

  it('gives the distance of the week alone without a minimum (not judged in week 1)', () => {
    expect(eliminationLine(progress({ distance_meters: 12_000 }))).toEqual({
      kind: 'distance',
      done: 12_000,
    });
  });
});
