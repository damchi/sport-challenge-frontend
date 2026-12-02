import { wodScoreSchema } from './score';

const reps = { id: 'part-1', score_type: 'reps', load_unit: null } as const;
const calories = { ...reps, score_type: 'calories' } as const;
const kilos = { ...reps, score_type: 'load', load_unit: 'kg' } as const;
const pounds = { ...reps, score_type: 'load', load_unit: 'lbs' } as const;
const heightDistance = { ...reps, score_type: 'height_distance' } as const;

describe('wodScoreSchema', () => {
  it.each([
    [reps, '1', { reps: 1 }],
    [reps, ' 10000 ', { reps: 10_000 }],
    [calories, '85', { calories: 85 }],
    [calories, '10000', { calories: 10_000 }],
    [kilos, '60,5', { load: 60.5 }],
    [kilos, '0.001', { load: 0.001 }],
    [kilos, '500', { load: 500 }],
    [pounds, '0,01', { load: 0.01 }],
    [pounds, '135', { load: 135 }],
    [pounds, '1102.31', { load: 1102.31 }],
    [heightDistance, '0,01', { height_distance_meters: 0.01 }],
    [heightDistance, '1,52', { height_distance_meters: 1.52 }],
    [heightDistance, '10000', { height_distance_meters: 10_000 }],
  ])('reads %o %j as %o', (part, value, request) => {
    expect(wodScoreSchema(part).parse({ value, rx: true })).toEqual({
      part_id: 'part-1',
      rx: true,
      ...request,
    });
  });

  it.each([
    [reps, ['0', '10001', '1,5', '-1', 'dix'], 'wodScore.reps'],
    [calories, ['0', '10001', '1.5'], 'wodScore.calories'],
    [kilos, ['0', '500,001', '0,0001', '-1', '1e2', '.5', '5.', '1,5,5'], 'wodScore.load.kg'],
    // "1,000" is no pound, and the API gives a load back to 0.01 lbs.
    [pounds, ['0', '1102,32', '135,125', '1,000'], 'wodScore.load.lbs'],
    [heightDistance, ['0', '0,00', '0,004', '10000,01', '1,525'], 'wodScore.heightDistance'],
  ])('refuses %o %j', (part, values, message) => {
    for (const value of values) {
      const result = wodScoreSchema(part).safeParse({ value, rx: false });
      expect(result.error?.issues.map((issue) => [issue.path, issue.message])).toEqual([
        [['value'], message],
      ]);
    }
  });

  it('is Scaled without a choice', () => {
    expect(wodScoreSchema(reps).parse({ value: '12' })).toEqual({
      part_id: 'part-1',
      rx: false,
      reps: 12,
    });
  });

  it('gives no score for a part left empty, Rx or not', () => {
    expect(wodScoreSchema(reps).parse({ value: ' ', rx: true })).toBeUndefined();
  });
});
