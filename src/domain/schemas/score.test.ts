import { wodResultSchema } from './score';

describe('wodResultSchema', () => {
  const wod = {
    id: 'wod-1',
    variant: null,
    duration_seconds: null,
    time_cap_seconds: null,
    max_unit: null,
  };
  const forTime = { ...wod, scoring: 'time', time_cap_seconds: 600 } as const;
  const uncapped = { ...forTime, time_cap_seconds: null } as const;
  const cumulative = { ...wod, scoring: 'time', duration_seconds: 720 } as const;
  const amrap = { ...wod, scoring: 'rounds_reps', duration_seconds: 1200 } as const;
  const deathBy = { ...amrap, variant: 'death_by', duration_seconds: 600 } as const;
  const tabata = { ...wod, scoring: 'reps', variant: 'total' } as const;
  const load = { ...wod, scoring: 'max', max_unit: 'lbs' } as const;
  const height = { ...wod, scoring: 'max', max_unit: 'cm' } as const;
  const inches = { ...wod, scoring: 'max', max_unit: 'in' } as const;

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
    [load, { value: '0' }, 'value', 'wodResult.max.load'],
    [load, { value: '112,3' }, 'value', 'wodResult.max.load'],
    [load, { value: '1000,5' }, 'value', 'wodResult.max.load'],
    [height, { value: '75,5' }, 'value', 'wodResult.max.height'],
    [height, { value: '501' }, 'value', 'wodResult.max.height'],
    [height, { value: '0' }, 'value', 'wodResult.max.height'],
    [load, { value: '0,4' }, 'value', 'wodResult.max.load'],
    [load, { value: '-5' }, 'value', 'wodResult.max.load'],
    [load, { value: '1,000' }, 'value', 'wodResult.max.load'],
    [height, { value: '1.0e2' }, 'value', 'wodResult.max.height'],
    [inches, { value: '36,3' }, 'value', 'wodResult.max.inches'],
    [inches, { value: '200,5' }, 'value', 'wodResult.max.inches'],
    [inches, { value: '0' }, 'value', 'wodResult.max.inches'],
    [inches, { value: '200.5' }, 'value', 'wodResult.max.inches'],
    [inches, { value: '0.3' }, 'value', 'wodResult.max.inches'],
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

  it.each([
    [load, '0,5', 0.5],
    [load, ' 112.5 ', 112.5],
    [load, '1000', 1000],
    [height, '1', 1],
    [height, '500', 500],
    [inches, '36,5', 36.5],
    [inches, '0.5', 0.5],
    [inches, '200', 200],
  ])('reads the Max %o %j, without Rx', (scored, typed, value) => {
    expect(wodResultSchema(scored).parse({ value: typed, rx: true })).toEqual({
      wod_id: 'wod-1',
      max_value: value,
    });
    expect(wodResultSchema(scored).parse({ value: '' })).toBeUndefined();
  });

  it('gives no result for a WOD timed set by set, not entered yet (SC-WEB-471)', () => {
    const spaced = { ...wod, scoring: 'set_times' } as const;
    expect(wodResultSchema(spaced).parse({ minutes: '9', seconds: '59' })).toBeUndefined();
  });

  it('is Scaled without a choice', () => {
    expect(wodResultSchema(tabata).parse({ reps: '12' })).toEqual({
      wod_id: 'wod-1',
      rx: false,
      reps: 12,
    });
  });
});
