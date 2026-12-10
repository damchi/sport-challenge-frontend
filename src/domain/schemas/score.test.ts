import { roundsScoreSchema, timeScoreSchema, wodResultSchema, wodScoreSchema } from './score';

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

// The path and the message of each error.
const issuesOf = (result: { error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
  result.error?.issues.map((issue) => [issue.path.join('.'), issue.message]);

describe('timeScoreSchema', () => {
  const uncapped = timeScoreSchema({ id: 'part-1', time_cap_seconds: null });
  const capped = timeScoreSchema({ id: 'part-1', time_cap_seconds: 750 });

  it.each([
    [uncapped, '', '1', 1],
    [uncapped, '240', '', 14_400],
    [uncapped, ' 3 ', '07', 187],
    [capped, '12', '29', 749],
    // Equal to the cap: finished.
    [capped, '12', '30', 750],
  ])('reads a time (%#)', (schema, minutes, seconds, time_seconds) => {
    expect(schema.parse({ minutes, seconds, reps: '40', rx: true })).toEqual({
      part_id: 'part-1',
      rx: true,
      time_seconds,
    });
  });

  it.each([
    [
      uncapped,
      [
        ['0', '0'],
        ['240', '1'],
        ['3', '60'],
        ['1,5', ''],
        ['-1', ''],
      ],
      'wodScore.time.range',
    ],
    [
      capped,
      [
        ['0', '0'],
        ['12', '31'],
        ['3', '60'],
      ],
      'wodScore.time.cap',
    ],
  ] as const)('refuses a time out of bounds (%#)', (schema, times, message) => {
    for (const [minutes, seconds] of times) {
      expect(issuesOf(schema.safeParse({ minutes, seconds }))).toEqual([['minutes', message]]);
    }
  });

  it.each(['1', '10000'])('sends the %s reps done at the cap instead of the time', (reps) => {
    const entry = { minutes: '99', seconds: '', not_finished: true, reps, rx: true };
    expect(capped.parse(entry)).toEqual({ part_id: 'part-1', rx: true, reps: Number(reps) });
  });

  it.each(['', '0', '10001', '1,5'])('refuses %j reps at the cap', (reps) => {
    const entry = { minutes: '', seconds: '', not_finished: true, reps };
    expect(issuesOf(capped.safeParse(entry))).toEqual([['reps', 'wodScore.reps']]);
  });

  it('keeps the time without a cap, whatever the box and the reps', () => {
    const entry = { minutes: '5', seconds: '', not_finished: true, reps: '40' };
    expect(uncapped.parse(entry)).toEqual({ part_id: 'part-1', rx: false, time_seconds: 300 });
  });

  it('gives no score for a part left empty', () => {
    expect(capped.parse({ minutes: ' ', seconds: '', rx: true })).toBeUndefined();
  });
});

describe('roundsScoreSchema', () => {
  const schema = roundsScoreSchema({ id: 'part-1' });

  it.each([
    ['5', '12', 5, 12],
    ['5', '', 5, 0],
    ['1', '0', 1, 0],
    ['', '1', 0, 1],
    ['10000', '10000', 10_000, 10_000],
  ])('reads %j rounds and %j reps', (typedRounds, typedReps, rounds, reps) => {
    expect(schema.parse({ rounds: typedRounds, reps: typedReps })).toEqual({
      part_id: 'part-1',
      rx: false,
      rounds,
      reps,
    });
  });

  it.each([
    ['0', '0', 'rounds'],
    ['0', '', 'rounds'],
    ['10001', '1', 'rounds'],
    ['1,5', 'dix', 'rounds'],
    ['1', '10001', 'reps'],
    ['', '10001', 'reps'],
    ['5', '2,5', 'reps'],
  ])('refuses %j rounds and %j reps on the %s', (rounds, reps, field) => {
    expect(issuesOf(schema.safeParse({ rounds, reps }))).toEqual([[field, 'wodScore.roundsReps']]);
  });

  it('gives no score for a part left empty, Rx or not', () => {
    expect(schema.parse({ rounds: '', reps: ' ', rx: true })).toBeUndefined();
  });
});

describe('wodResultSchema', () => {
  const wod = { id: 'wod-1', variant: null, duration_seconds: null, time_cap_seconds: null };
  const forTime = { ...wod, scoring: 'time', time_cap_seconds: 600 } as const;
  const uncapped = { ...forTime, time_cap_seconds: null } as const;
  const cumulative = { ...wod, scoring: 'time', duration_seconds: 720 } as const;
  const amrap = { ...wod, scoring: 'rounds_reps', duration_seconds: 1200 } as const;
  const deathBy = { ...amrap, variant: 'death_by', duration_seconds: 600 } as const;
  const tabata = { ...wod, scoring: 'reps', variant: 'total' } as const;

  it.each([
    [forTime, { minutes: '9', seconds: '59' }, { time_seconds: 599 }],
    // Equal to the cap, the WOD is finished.
    [forTime, { minutes: '10', seconds: '' }, { time_seconds: 600 }],
    // Not finished: the reps done replace a time typed before.
    [forTime, { minutes: '9', not_finished: true, reps: '143' }, { reps: 143 }],
    [cumulative, { minutes: '3', seconds: '12', not_finished: true }, { time_seconds: 192 }],
    [forTime, { minutes: '9', seconds: '0', rounds: '5' }, { time_seconds: 540 }],
    [forTime, { not_finished: true, reps: '0' }, { reps: 0 }],
    [uncapped, { minutes: '240', seconds: '0' }, { time_seconds: 14_400 }],
    [uncapped, { minutes: '', seconds: '1', not_finished: true }, { time_seconds: 1 }],
    [cumulative, { minutes: '12', seconds: '0' }, { time_seconds: 720 }],
    [amrap, { rounds: '5', reps: '25' }, { rounds: 5, reps: 25 }],
    [amrap, { rounds: '6', reps: '' }, { rounds: 6, reps: 0 }],
    [amrap, { rounds: '0', reps: '0' }, { rounds: 0, reps: 0 }],
    [amrap, { rounds: '10000', reps: '10000' }, { rounds: 10_000, reps: 10_000 }],
    [deathBy, { rounds: '10', reps: '4' }, { rounds: 10, reps: 4 }],
    [tabata, { reps: ' 86 ' }, { reps: 86 }],
    [tabata, { reps: '0' }, { reps: 0 }],
    [tabata, { reps: '10000' }, { reps: 10_000 }],
    [forTime, { not_finished: true, reps: '10000' }, { reps: 10_000 }],
    [amrap, { rounds: '', reps: '3' }, { rounds: 0, reps: 3 }],
    [deathBy, { rounds: '0', reps: '' }, { rounds: 0, reps: 0 }],
  ])('reads %o %j as %o', (scored, typed, values) => {
    expect(wodResultSchema(scored).parse({ ...typed, rx: true })).toEqual({
      wod_id: 'wod-1',
      rx: true,
      ...values,
    });
  });

  it.each([
    [forTime, { minutes: '10', seconds: '1' }, 'minutes', 'wodResult.time.cap'],
    [forTime, { minutes: 'dix', seconds: '' }, 'minutes', 'wodResult.time.cap'],
    [forTime, { not_finished: true, reps: '' }, 'reps', 'wodResult.reps'],
    [forTime, { not_finished: true, reps: '10001' }, 'reps', 'wodResult.reps'],
    [uncapped, { minutes: '240', seconds: '1' }, 'minutes', 'wodResult.time.range'],
    [uncapped, { minutes: '0', seconds: '0' }, 'minutes', 'wodResult.time.range'],
    [uncapped, { minutes: '1', seconds: '60' }, 'minutes', 'wodResult.time.range'],
    [cumulative, { minutes: '12', seconds: '1' }, 'minutes', 'wodResult.time.duration'],
    [amrap, { rounds: '10001', reps: '' }, 'rounds', 'wodResult.rounds'],
    [amrap, { rounds: '-1', reps: 'x' }, 'rounds', 'wodResult.rounds'],
    [amrap, { rounds: '5', reps: '2,5' }, 'reps', 'wodResult.reps'],
    [deathBy, { rounds: '11', reps: '0' }, 'rounds', 'wodResult.minutes'],
    [deathBy, { rounds: '1,5', reps: '' }, 'rounds', 'wodResult.minutes'],
    [forTime, { minutes: '0', seconds: '0' }, 'minutes', 'wodResult.time.cap'],
    [cumulative, { minutes: '0', seconds: '0' }, 'minutes', 'wodResult.time.duration'],
    [forTime, { not_finished: true, reps: '1,5' }, 'reps', 'wodResult.reps'],
    [tabata, { reps: '10001' }, 'reps', 'wodResult.reps'],
    [tabata, { reps: '1.5' }, 'reps', 'wodResult.reps'],
    [tabata, { reps: '-1' }, 'reps', 'wodResult.reps'],
    [deathBy, { rounds: '5', reps: '10001' }, 'reps', 'wodResult.reps'],
  ])('refuses %o %j on %s', (scored, typed, field, message) => {
    const result = wodResultSchema(scored).safeParse(typed);
    expect(result.error?.issues.map((issue) => [issue.path, issue.message])).toEqual([
      [[field], message],
    ]);
  });

  it.each([
    [forTime, { minutes: ' ', seconds: '' }],
    [amrap, { rounds: '', reps: ' ' }],
    [tabata, { reps: '' }],
    // The fields of another scoring are not read.
    [tabata, { minutes: '12', rounds: '5' }],
  ])('gives no result for %o left empty: %j', (scored, typed) => {
    expect(wodResultSchema(scored).parse({ ...typed, rx: true })).toBeUndefined();
  });

  it('is Scaled without a choice', () => {
    expect(wodResultSchema(tabata).parse({ reps: '12' })).toEqual({
      wod_id: 'wod-1',
      rx: false,
      reps: 12,
    });
  });
});
