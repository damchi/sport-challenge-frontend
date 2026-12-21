import { setTimesTotal, wodResultSchema } from './score';

describe('wodResultSchema', () => {
  const wod = {
    id: 'wod-1',
    variant: null,
    duration_seconds: null,
    time_cap_seconds: null,
    max_unit: null,
    start_interval_seconds: null,
    parts: [],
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
    // An AMRAP at the max of reps: its one field, reps, sent with 0 round (SC-WEB-472).
    [amrap, { reps: '37' }, { rounds: 0, reps: 37 }],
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

  describe('a time per set', () => {
    // 5 sets starting every 3 minutes.
    const spaced = {
      ...wod,
      scoring: 'set_times',
      start_interval_seconds: 180,
      parts: [{ rounds: 5 }],
    } as const;
    const setsOf = (...times: string[]) =>
      times.map((time) => {
        const [minutes = '', seconds = ''] = time.split(':');
        return { minutes, seconds };
      });
    const typed = setsOf('2:18', '2:24', '2:31', '2:40', '2:55');

    it('sends each set in seconds, in order, and adds them up', () => {
      expect(wodResultSchema(spaced).parse({ sets: typed, rx: true })).toEqual({
        wod_id: 'wod-1',
        rx: true,
        set_times: [138, 144, 151, 160, 175],
      });
      expect(setTimesTotal(spaced, typed)).toEqual({ seconds: 768, done: 5, count: 5 });
      expect(setTimesTotal(spaced, typed.slice(0, 4))).toEqual({ seconds: 593, done: 4, count: 5 });
    });

    it('refuses an empty set, unless some were not finished: it is then null', () => {
      const missing = setsOf('2:18', ':', '2:31', '', '2:55');
      expect(
        wodResultSchema(spaced)
          .safeParse({ sets: missing })
          .error?.issues.map((issue) => [issue.path, issue.message]),
      ).toEqual([
        [['sets', 1, 'minutes'], 'wodResult.setTime.required'],
        [['sets', 3, 'minutes'], 'wodResult.setTime.required'],
      ]);
      expect(wodResultSchema(spaced).parse({ sets: missing, not_finished: true })).toEqual({
        wod_id: 'wod-1',
        rx: false,
        set_times: [138, null, 151, null, 175],
      });
      // Every set filled in, the box checked: finished all the same.
      expect(wodResultSchema(spaced).parse({ sets: typed, not_finished: true })).toEqual({
        wod_id: 'wod-1',
        rx: false,
        set_times: [138, 144, 151, 160, 175],
      });
    });

    it('takes a set equal to the interval, and refuses one over it on its set', () => {
      const full = setsOf('3:00', '2:24', '3:01', '0:00', '2:55');
      expect(
        wodResultSchema(spaced)
          .safeParse({ sets: full })
          .error?.issues.map((issue) => [issue.path, issue.message]),
      ).toEqual([
        [['sets', 2, 'minutes'], 'wodResult.setTime.range'],
        [['sets', 3, 'minutes'], 'wodResult.setTime.range'],
      ]);
      expect(
        wodResultSchema(spaced).parse({ sets: setsOf('3:00', '3', '3:0', '0:59', '0:1') }),
      ).toBeDefined();
    });

    it('refuses a set that is not a time, and counts only the sets that read as one', () => {
      const unreadable = setsOf('ab:10', '1:60', '2:18', '-1:30', '1:5.5');
      expect(
        wodResultSchema(spaced)
          .safeParse({ sets: unreadable, not_finished: true })
          .error?.issues.map((issue) => [issue.path, issue.message]),
      ).toEqual([
        [['sets', 0, 'minutes'], 'wodResult.setTime.range'],
        [['sets', 1, 'minutes'], 'wodResult.setTime.range'],
        [['sets', 3, 'minutes'], 'wodResult.setTime.range'],
        [['sets', 4, 'minutes'], 'wodResult.setTime.range'],
      ]);
      expect(setTimesTotal(spaced, unreadable)).toEqual({ seconds: 138, done: 1, count: 5 });
    });

    it('expects every set: fewer typed sets than the WOD has are empty ones', () => {
      const firstTwo = setsOf('2:18', '2:24');
      expect(
        wodResultSchema(spaced)
          .safeParse({ sets: firstTwo })
          .error?.issues.map((issue) => issue.path),
      ).toEqual([
        ['sets', 2, 'minutes'],
        ['sets', 3, 'minutes'],
        ['sets', 4, 'minutes'],
      ]);
      expect(wodResultSchema(spaced).parse({ sets: firstTwo, not_finished: true })).toEqual({
        wod_id: 'wod-1',
        rx: false,
        set_times: [138, 144, null, null, null],
      });
    });

    it('gives no result with no set typed, unless the box says none was finished', () => {
      expect(wodResultSchema(spaced).parse({ minutes: '9', seconds: '59' })).toBeUndefined();
      expect(wodResultSchema(spaced).parse({ not_finished: true })).toEqual({
        wod_id: 'wod-1',
        rx: false,
        set_times: [null, null, null, null, null],
      });
    });
  });

  it('is Scaled without a choice', () => {
    expect(wodResultSchema(tabata).parse({ reps: '12' })).toEqual({
      wod_id: 'wod-1',
      rx: false,
      reps: 12,
    });
  });
});
