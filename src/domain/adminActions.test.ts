import {
  adminTargetPath,
  changedFields,
  journalValue,
  journalParts,
  journalWodResults,
  readAdminActionFilters,
} from './adminActions';

const ID = '10000000-0000-4000-8000-000000000001';

describe('readAdminActionFilters', () => {
  it('keeps the filters the API takes', () => {
    expect(
      readAdminActionFilters(
        new URLSearchParams({ target_type: 'activity', target_id: ID, challenge_id: ID }),
      ),
    ).toEqual({ target_type: 'activity', target_id: ID, challenge_id: ID });
  });

  it('leaves out an unknown kind and an id that is no uuid', () => {
    expect(
      readAdminActionFilters(
        new URLSearchParams({ target_type: 'invitation', target_id: '42', challenge_id: 'x' }),
      ),
    ).toEqual({});
  });
});

describe('adminTargetPath', () => {
  it('opens the sheet of a challenge or an account, a participant being its account', () => {
    expect(adminTargetPath('challenge', ID)).toBe(`/admin/challenges/${ID}`);
    expect(adminTargetPath('user', ID)).toBe(`/admin/users/${ID}`);
    expect(adminTargetPath('participant', ID)).toBe(`/admin/users/${ID}`);
  });

  it('has none for an activity or a WOD', () => {
    expect(adminTargetPath('activity', ID)).toBeUndefined();
    expect(adminTargetPath('wod', ID)).toBeUndefined();
  });
});

describe('changedFields', () => {
  it('pairs the old and new value of each field, the old ones first', () => {
    expect(changedFields({ title: 'A', deadline: null }, { title: 'B', ends: 3 })).toEqual([
      { field: 'title', before: 'A', after: 'B' },
      { field: 'deadline', before: null },
      { field: 'ends', after: 3 },
    ]);
  });

  it('has only new values for a creation, only old ones for a removal', () => {
    expect(changedFields(null, { status: 'active' })).toEqual([
      { field: 'status', after: 'active' },
    ]);
    expect(changedFields({ status: 'active' }, null)).toEqual([
      { field: 'status', before: 'active' },
    ]);
    expect(changedFields(null, null)).toEqual([]);
  });
});

describe('journalWodResults', () => {
  const result = { wod_id: 'cindy', scoring: 'rounds_reps', variant: null, rx: true };
  const values = { time_seconds: null, rounds: 5, reps: 25, max_value: null, max_unit: null };

  it('reads each result with how its WOD counted', () => {
    expect(journalWodResults([{ ...result, ...values }])).toEqual([
      { scoring: 'rounds_reps', variant: null, rx: true, ...values },
    ]);
    expect(
      journalWodResults([{ ...result, scoring: 'reps', variant: 'lowest_interval', reps: 7 }]),
    ).toEqual([
      {
        scoring: 'reps',
        variant: 'lowest_interval',
        rx: true,
        time_seconds: null,
        rounds: null,
        reps: 7,
        max_value: null,
        max_unit: null,
      },
    ]);
    expect(journalWodResults([])).toEqual([]);
  });

  it('reads a Max with its unit and without Rx, and nothing of a Max without its unit', () => {
    const max = { ...result, ...values, scoring: 'max', rx: null, rounds: null, reps: null };
    expect(journalWodResults([{ ...max, max_value: 112.5, max_unit: 'kg' }])).toEqual([
      { ...max, max_value: 112.5, max_unit: 'kg', wod_id: undefined },
    ]);
    expect(journalWodResults([{ ...max, max_value: 112.5 }])).toBeUndefined();
    expect(journalWodResults([{ ...max, max_unit: 'kg' }])).toBeUndefined();
  });

  it('reads nothing of a line written before the scoring was kept, or of another value', () => {
    expect(journalWodResults([{ wod_id: 'fran', rx: true, time_seconds: 300 }])).toBeUndefined();
    expect(
      journalWodResults([
        { ...result, ...values },
        { ...result, scoring: 'load' },
      ]),
    ).toBeUndefined();
    expect(journalWodResults([{ ...result, rx: 'yes' }])).toBeUndefined();
    expect(journalWodResults({ wod_results: [] })).toBeUndefined();
    expect(journalWodResults(null)).toBeUndefined();
    // A deleted account's line has both values `{}`.
    expect(journalWodResults({})).toBeUndefined();
    expect(journalWodResults([null])).toBeUndefined();
    expect(journalWodResults(['fran'])).toBeUndefined();
  });

  it('reads the time of each set of a result in sets, and nothing of one without them', () => {
    const sets = { ...result, ...values, scoring: 'set_times', rounds: null, reps: null };
    expect(journalWodResults([{ ...sets, set_times: [122, null] }])).toEqual([
      { ...sets, set_times: [122, null], wod_id: undefined },
    ]);
    expect(journalWodResults([{ ...sets, set_times: [] }])).toBeUndefined();
    expect(journalWodResults([{ ...sets, set_times: ['122'] }])).toBeUndefined();
    expect(journalWodResults([sets])).toBeUndefined();
  });

  it('needs Rx on a result in sets, and leaves the sets out of a result that does not count them', () => {
    const sets = { ...result, ...values, scoring: 'set_times', rounds: null, reps: null };
    expect(journalWodResults([{ ...sets, rx: null, set_times: [122] }])).toBeUndefined();
    expect(journalWodResults([{ ...sets, set_times: [122, 'x', null] }])).toBeUndefined();
    const [timed] = journalWodResults([{ ...result, ...values, set_times: [122] }]) ?? [];
    expect(timed).toBeDefined();
    expect(timed).not.toHaveProperty('set_times');
  });

  it('reads nothing it would have to guess: an unknown variant or scoring, a value not a number', () => {
    expect(journalWodResults([{ ...result, ...values, variant: 'amrap_x' }])).toBeUndefined();
    expect(journalWodResults([{ ...result, ...values, scoring: 'unknown' }])).toBeUndefined();
    expect(journalWodResults([{ ...result, ...values, time_seconds: '300' }])).toBeUndefined();
    expect(journalWodResults([{ ...result, rx: true, reps: 7 }])).toEqual([
      {
        scoring: 'rounds_reps',
        variant: null,
        rx: true,
        time_seconds: null,
        rounds: null,
        reps: 7,
        max_value: null,
        max_unit: null,
      },
    ]);
  });
});

describe('journalParts', () => {
  const thrusters = {
    code: 'thruster',
    unit: 'reps',
    quantity: { men: 21, women: 15 },
    load: { men: 43, women: 29, unit: 'kg' },
    scaled: { load: { men: 30, unit: 'kg' } },
  };

  it('reads the parts of a WOD, created exercises and scaled versions included', () => {
    const parts = [
      { exercises: [thrusters, { name: 'Wall walk', unit: 'meters' }], reps_scheme: [21, 15, 9] },
      {
        exercises: [{ code: 'box_jump', unit: 'reps', height: { men: 60, unit: 'cm' } }],
        rounds: 3,
      },
    ];
    expect(journalParts(parts)).toEqual(parts);
    expect(journalParts([])).toEqual([]);
  });

  it('reads nothing of another value or of a shape it does not know', () => {
    expect(journalParts(null)).toBeUndefined();
    expect(journalParts('Fran')).toBeUndefined();
    expect(journalParts([{ exercises: [{ ...thrusters, unit: 'kilos' }] }])).toBeUndefined();
    expect(journalParts([{ exercises: [{ unit: 'reps' }] }])).toBeUndefined();
    expect(journalParts([{ exercises: [{ ...thrusters, quantity: 21 }] }])).toBeUndefined();
    expect(
      journalParts([{ exercises: [{ ...thrusters, load: { men: 43, unit: 'cm' } }] }]),
    ).toBeUndefined();
    expect(journalParts([{ exercises: [{ ...thrusters, scaled: 'easier' }] }])).toBeUndefined();
    expect(journalParts([{ exercises: [thrusters], rounds: '5' }])).toBeUndefined();
    expect(journalParts([{ exercises: [thrusters], reps_scheme: [21, '15'] }])).toBeUndefined();
    expect(journalParts([{ exercises: 'thruster' }])).toBeUndefined();
  });

  it('reads nothing of a part, an exercise or a value that is null, a list, or has a bad scaled unit', () => {
    expect(journalParts([null])).toBeUndefined();
    expect(journalParts([[]])).toBeUndefined();
    expect(journalParts([{ exercises: [null] }])).toBeUndefined();
    expect(journalParts([{ exercises: [{ ...thrusters, quantity: null }] }])).toBeUndefined();
    expect(
      journalParts([{ exercises: [{ ...thrusters, quantity: { men: 21, women: '15' } }] }]),
    ).toBeUndefined();
    expect(
      journalParts([{ exercises: [{ ...thrusters, scaled: { load: { men: 30, unit: 'cm' } } }] }]),
    ).toBeUndefined();
    // A part without exercises is a shape the backend writes as is: it stays readable.
    expect(journalParts([{ exercises: [] }])).toEqual([{ exercises: [] }]);
  });
});

describe('journalValue', () => {
  it('writes a string as is and anything else in JSON', () => {
    expect(journalValue('Après')).toBe('Après');
    expect(journalValue(null)).toBe('null');
    expect(journalValue(3600)).toBe('3600');
    expect(journalValue({ run: 1 })).toBe('{"run":1}');
    // The repetitions of an activity, before and after a correction.
    expect(journalValue([{ exercise: 'burpee', repetitions: 120 }])).toBe(
      '[{"exercise":"burpee","repetitions":120}]',
    );
  });
});
