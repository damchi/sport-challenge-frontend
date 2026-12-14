import {
  adminTargetPath,
  changedFields,
  journalValue,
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
