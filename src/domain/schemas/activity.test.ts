import {
  activityCreateSchema,
  activityDraft,
  activityFormFieldOf,
  activityFormValues,
  cleanSportLabel,
  clockTime,
  takesElevation,
  typedWodScores,
  type ActivityCreateInput,
  type ActivitySport,
  type ChosenWod,
} from './activity';

const sports: ActivitySport[] = [
  { code: 'run', distance_mode: 'required', elevation_allowed: true },
  { code: 'swim', distance_mode: 'required', elevation_allowed: false },
  { code: 'yoga', distance_mode: 'none', elevation_allowed: false },
  { code: 'other', distance_mode: 'optional', elevation_allowed: true },
];

// Friday 20 November 2026, noon in Montréal.
const now = new Date('2026-11-20T17:00:00Z');
// 7:30 in Montréal.
const STARTED_AT = '2026-11-20T12:30:00.000Z';
const schema = activityCreateSchema(() => now, sports, 'America/Toronto');

// A recorded run, as `valid` gives it to the form.
const RUN_RECORDED = {
  sport_code: 'run',
  sport_label: null,
  started_at: STARTED_AT,
  duration_seconds: 3723,
  distance_meters: 12_500,
  elevation_gain_meters: null,
};

const valid: ActivityCreateInput = {
  sport_code: 'run',
  sport_label: '',
  start_date: '2026-11-20',
  start_hour: '07',
  start_minute: '30',
  hours: '1',
  minutes: '02',
  seconds: '3',
  distance_km: '12,5',
  elevation_m: '',
};

function errorsOf(input: Partial<ActivityCreateInput>): Record<string, string> {
  const result = schema.safeParse({ ...valid, ...input });
  if (result.success) return {};
  return Object.fromEntries(
    result.error.issues.map((issue) => [String(issue.path[0]), issue.message]),
  );
}

describe('activityCreateSchema', () => {
  it('gives the request: start in UTC, duration in seconds, distance in meters', () => {
    expect(schema.parse(valid)).toEqual({
      sport_code: 'run',
      started_at: STARTED_AT,
      duration_seconds: 3723,
      distance_meters: 12_500,
    });
  });

  it('wants a sport of the catalogue', () => {
    expect(errorsOf({ sport_code: '' })).toEqual({
      sport_code: 'activityForm.fields.sport.required',
    });
    expect(errorsOf({ sport_code: 'darts' }).sport_code).toBe('activityForm.fields.sport.required');
  });

  describe('the "other" sport', () => {
    const other = { sport_code: 'other', distance_km: '' };

    it('sends its label, spaces cleaned, and no distance when none is given', () => {
      expect(schema.parse({ ...valid, ...other, sport_label: '  Pétanque   en  duo ' })).toEqual({
        sport_code: 'other',
        sport_label: 'Pétanque en duo',
        started_at: STARTED_AT,
        duration_seconds: 3723,
      });
    });

    it('takes a distance when one is given', () => {
      expect(schema.parse({ ...valid, ...other, sport_label: 'Kayak', distance_km: '3' })).toEqual(
        expect.objectContaining({ distance_meters: 3000 }),
      );
    });

    it.each([
      ['', 'activityForm.fields.sportLabel.length'],
      ['a', 'activityForm.fields.sportLabel.length'],
      ['x'.repeat(41), 'activityForm.fields.sportLabel.length'],
      ['ab​', 'activityForm.fields.sportLabel.characters'],
    ])('refuses the label %j', (label, message) => {
      expect(errorsOf({ ...other, sport_label: label }).sport_label).toBe(message);
    });

    it('accepts 2 and 40 characters', () => {
      expect(errorsOf({ ...other, sport_label: 'ab' })).toEqual({});
      expect(errorsOf({ ...other, sport_label: 'x'.repeat(40) })).toEqual({});
      // Counted in characters, as the server does, not UTF-16 units.
      expect(errorsOf({ ...other, sport_label: '🏄'.repeat(40) })).toEqual({});
      expect(errorsOf({ ...other, sport_label: '🏄'.repeat(41) }).sport_label).toBe(
        'activityForm.fields.sportLabel.length',
      );
    });
  });

  it('ignores the label of another sport', () => {
    expect(schema.parse({ ...valid, sport_label: 'Kayak' })).not.toHaveProperty('sport_label');
  });

  describe('start', () => {
    it('is read in the given time zone', () => {
      const paris = activityCreateSchema(() => now, sports, 'Europe/Paris');
      expect(paris.parse(valid).started_at).toBe('2026-11-20T06:30:00.000Z');
    });

    it.each([
      ['', '7', '30'],
      ['2026-11-20', '', ''],
      ['2026-11-20', ' ', '30'],
      ['yesterday', '7', '30'],
    ])('wants a date and an hour, not %j at %j h %j', (date, hour, minute) => {
      // The one error goes on the day.
      expect(errorsOf({ start_date: date, start_hour: hour, start_minute: minute })).toEqual({
        start_date: 'activityForm.fields.startedAt.required',
      });
    });

    it.each([
      ['24', ''],
      ['7', '60'],
      ['7h', ''],
      ['', 'ab'],
      ['123', ''],
      ['7', '300'],
    ])('wants an hour and minutes on 24 hours, not %j h %j', (hour, minute) => {
      expect(errorsOf({ start_hour: hour, start_minute: minute })).toEqual({
        start_date: 'activityForm.fields.startedAt.timeFormat',
      });
    });

    it('takes the hour alone, with or without its zero', () => {
      const at8 = '2026-11-20T13:00:00.000Z';
      expect(schema.parse({ ...valid, start_hour: '8', start_minute: '' }).started_at).toBe(at8);
      expect(schema.parse({ ...valid, start_hour: '08', start_minute: '' }).started_at).toBe(at8);
      expect(schema.parse({ ...valid, start_hour: ' 7 ', start_minute: '30' }).started_at).toBe(
        STARTED_AT,
      );
    });

    it('is never in the future nor before 2000', () => {
      expect(errorsOf({ start_hour: '12', start_minute: '01' }).start_date).toBe(
        'activityForm.fields.startedAt.range',
      );
      // 2000-01-01 is in UTC: a day earlier is before it in any time zone.
      expect(
        errorsOf({ start_date: '1999-12-30', start_hour: '23', start_minute: '59' }).start_date,
      ).toBe('activityForm.fields.startedAt.range');
    });

    it('reads the current instant at each check', () => {
      let current = new Date('2026-11-20T12:00:00Z');
      const live = activityCreateSchema(() => current, sports, 'America/Toronto');
      expect(live.safeParse(valid).success).toBe(false);
      current = new Date('2026-11-20T14:00:00Z');
      expect(live.safeParse(valid).success).toBe(true);
    });
  });

  describe('duration', () => {
    it('counts an empty part as 0', () => {
      expect(schema.parse({ ...valid, hours: '', seconds: '' }).duration_seconds).toBe(120);
    });

    it.each([[{ hours: '1.5' }], [{ minutes: '60' }], [{ seconds: '-1' }], [{ hours: '25' }]])(
      'wants whole hours, minutes and seconds under 60 (%j)',
      (parts) => {
        expect(errorsOf(parts).hours).toBe('activityForm.fields.duration.invalid');
      },
    );

    it('is always required, 24 hours at most', () => {
      expect(errorsOf({ hours: '', minutes: '', seconds: '' }).hours).toBe(
        'activityForm.fields.duration.range',
      );
      expect(errorsOf({ hours: '24', minutes: '0', seconds: '1' }).hours).toBe(
        'activityForm.fields.duration.range',
      );
    });

    it('ends by now, give or take 5 minutes', () => {
      // 11:00 plus 1 h 5 min ends at 12:05: still accepted.
      expect(
        errorsOf({ start_hour: '11', start_minute: '', hours: '1', minutes: '5', seconds: '' }),
      ).toEqual({});
      expect(
        errorsOf({ start_hour: '11', start_minute: '', hours: '1', minutes: '5', seconds: '1' })
          .hours,
      ).toBe('activityForm.fields.duration.future');
    });
  });

  describe('distance', () => {
    it.each(['', '  '])('is required for a sport with km (%j)', (distance) => {
      expect(errorsOf({ distance_km: distance }).distance_km).toBe(
        'activityForm.fields.distance.required',
      );
    });

    it.each(['0', '12.3456', 'abc', '1000.001', '-3'])('refuses %j km', (distance) => {
      expect(errorsOf({ distance_km: distance }).distance_km).toBe(
        'activityForm.fields.distance.range',
      );
    });

    it('takes a point or a comma, to the meter', () => {
      expect(schema.parse({ ...valid, distance_km: '8.215' }).distance_meters).toBe(8215);
      expect(schema.parse({ ...valid, distance_km: '1000' }).distance_meters).toBe(1_000_000);
    });

    it('is never sent for a sport without km', () => {
      expect(schema.parse({ ...valid, sport_code: 'yoga', distance_km: '5' })).not.toHaveProperty(
        'distance_meters',
      );
    });
  });
});

describe('elevation gain', () => {
  it('is sent in meters when typed, and left out when empty', () => {
    expect(schema.parse({ ...valid, elevation_m: ' 85 ' }).elevation_gain_meters).toBe(85);
    expect(schema.parse({ ...valid, elevation_m: '0' }).elevation_gain_meters).toBe(0);
    expect(schema.parse({ ...valid, elevation_m: '20000' }).elevation_gain_meters).toBe(20_000);
    expect(schema.parse(valid)).not.toHaveProperty('elevation_gain_meters');
  });

  it.each(['-1', '12.5', '12,5', 'abc', '20001'])('refuses %j m', (elevation) => {
    expect(errorsOf({ elevation_m: elevation })).toEqual({
      elevation_m: 'activityForm.fields.elevation.range',
    });
  });

  it.each([
    ['a sport that takes none', { sport_code: 'swim' }],
    [
      'an activity without distance',
      { sport_code: 'other', sport_label: 'Kayak', distance_km: '' },
    ],
  ])('is neither checked nor sent for %s', (_, input) => {
    expect(errorsOf({ ...input, elevation_m: 'abc' })).toEqual({});
    expect(schema.parse({ ...valid, ...input, elevation_m: '85' })).not.toHaveProperty(
      'elevation_gain_meters',
    );
  });

  it('goes with the distance of the "other" sport', () => {
    const kayak = {
      sport_code: 'other',
      sport_label: 'Kayak',
      distance_km: '3',
      elevation_m: '12',
    };
    expect(schema.parse({ ...valid, ...kayak }).elevation_gain_meters).toBe(12);
  });
});

describe('WOD scores', () => {
  const fran: ChosenWod = {
    id: 'fran',
    day: '2026-11-16',
    title: 'Fran',
    format: null,
    variant: null,
    scoring: null,
    duration_seconds: null,
    time_cap_seconds: null,
    parts: (
      [
        { id: 'a', score_type: 'reps', load_unit: null, time_cap_seconds: null },
        { id: 'b', score_type: 'calories', load_unit: null, time_cap_seconds: null },
        { id: 'c', score_type: 'load', load_unit: 'lbs', time_cap_seconds: null },
        { id: 'd', score_type: 'time', load_unit: null, time_cap_seconds: null },
        { id: 'e', score_type: 'time', load_unit: null, time_cap_seconds: 480 },
        { id: 'f', score_type: 'rounds_reps', load_unit: null, time_cap_seconds: null },
      ] as const
    ).map((part, index) => ({ ...part, position: index + 1, description: part.id })),
  };
  const typed = (scores: NonNullable<ActivityCreateInput['wod_scores']>[string]) => ({
    ...valid,
    wod_choices: { box: fran, other: null },
    wod_scores: { fran: scores },
  });

  it('sends those typed, each by its rules, an empty part left out', () => {
    const scores = { a: { value: '100', rx: false }, b: { value: ' ', rx: false } };
    expect(schema.parse(typed({ ...scores, c: { value: '61,25', rx: true } })).scores).toEqual([
      { part_id: 'a', rx: false, reps: 100 },
      { part_id: 'c', rx: true, load: 61.25 },
    ]);
    expect(schema.parse({ ...valid, wod_choices: { box: null } })).not.toHaveProperty('scores');
  });

  it('finds the form field of a refused score, by the part sent at its index', () => {
    const sent = {
      scores: [
        ...['a', 'c'].map((part_id) => ({ part_id })),
        { part_id: 'e', time_seconds: 300 },
        { part_id: 'f' },
      ],
      wods: [null, fran],
    };
    const fieldOf = (serverField: string) => activityFormFieldOf(serverField, sent);
    expect(fieldOf('scores.0.reps')).toBe('wod_scores.fran.a.value');
    expect(fieldOf('scores.1.load')).toBe('wod_scores.fran.c.value');
    // A time shows its minutes; not finished at its cap, sent without a time,
    // the reps done, its only field shown.
    expect(fieldOf('scores.2.time_seconds')).toBe('wod_scores.fran.e.minutes');
    expect(fieldOf('scores.2')).toBe('wod_scores.fran.e.minutes');
    // Finished, even at 0 s: the minutes, whichever field the server names.
    const finishedAtZero = { ...sent, scores: [{ part_id: 'e', time_seconds: 0 }] };
    expect(activityFormFieldOf('scores.0.reps', finishedAtZero)).toBe('wod_scores.fran.e.minutes');
    expect(activityFormFieldOf('scores.0', finishedAtZero)).toBe('wod_scores.fran.e.minutes');
    const unfinished = { ...sent, scores: [{ part_id: 'e' }] };
    expect(activityFormFieldOf('scores.0', unfinished)).toBe('wod_scores.fran.e.reps');
    expect(activityFormFieldOf('scores.0.reps', unfinished)).toBe('wod_scores.fran.e.reps');
    expect(activityFormFieldOf('scores.0.time_seconds', unfinished)).toBe('wod_scores.fran.e.reps');
    expect(fieldOf('scores.3.rounds')).toBe('wod_scores.fran.f.rounds');
    expect(fieldOf('scores.3.reps')).toBe('wod_scores.fran.f.reps');
    // The score itself: its first field.
    expect(fieldOf('scores.3')).toBe('wod_scores.fran.f.rounds');
    expect(fieldOf('scores.4.reps')).toBeUndefined();
    expect(fieldOf('scores')).toBeUndefined();
    expect(activityFormFieldOf('scores.0.reps')).toBeUndefined();
  });

  it('ignores a refused score that no chosen WOD owns, or a malformed field', () => {
    const sent = { scores: [{ part_id: 'zzz' }, { part_id: 'a' }], wods: [fran] };
    expect(activityFormFieldOf('scores.0.reps', sent)).toBeUndefined();
    expect(activityFormFieldOf('scores.x.reps', sent)).toBeUndefined();
    expect(activityFormFieldOf('scores.1.reps.extra', sent)).toBeUndefined();
    expect(activityFormFieldOf('scores.1.', sent)).toBeUndefined();
    expect(activityFormFieldOf('scores.1.reps', { wods: [fran] })).toBeUndefined();
  });

  it('reads a time, the reps done at the cap and rounds + reps', () => {
    const scores = {
      d: { minutes: '11', seconds: '42', rx: true },
      e: { not_finished: true, reps: '92', rx: true },
      f: { rounds: '6', reps: '14', rx: false },
    };
    expect(schema.parse(typed(scores)).scores).toEqual([
      { part_id: 'd', rx: true, time_seconds: 702 },
      { part_id: 'e', rx: true, reps: 92 },
      { part_id: 'f', rx: false, rounds: 6, reps: 14 },
    ]);
  });

  it('says a refused score on its field, and asks for one once a WOD is chosen', () => {
    const issues = (value: string) =>
      schema
        .safeParse(typed({ b: { value, rx: false } }))
        .error?.issues.map(({ path, message }) => [path.join('.'), message]);
    expect(issues('0')).toEqual([['wod_scores.fran.b.value', 'wodScore.calories']]);
    expect(issues('')).toEqual([['wod_choices.box', 'sessionWods.noScore']]);
    const overCap = schema.safeParse(typed({ e: { minutes: '9', seconds: '', rx: false } }));
    expect(overCap.error?.issues[0]?.path.join('.')).toBe('wod_scores.fran.e.minutes');
    const noReps = schema.safeParse(typed({ e: { not_finished: true, reps: '', rx: false } }));
    expect(noReps.error?.issues[0]?.path.join('.')).toBe('wod_scores.fran.e.reps');
    const timeOnly = { ...fran, id: 'run', parts: fran.parts.slice(3, 4) };
    expect(schema.safeParse({ ...valid, wod_choices: { box: timeOnly } }).success).toBe(true);
  });
  it('typedWodScores keeps the valid parts, in order, and leaves out empty, wrong or untyped ones', () => {
    const result = typedWodScores(fran, {
      a: { value: ' ', rx: false },
      b: { value: '0', rx: false },
      e: { not_finished: true, reps: '92', rx: true },
      f: { rounds: '6', reps: '14', rx: false },
    });
    expect(result.map(({ part, score }) => [part.id, score.rx])).toEqual([
      ['e', true],
      ['f', false],
    ]);
    expect(typedWodScores(fran, undefined)).toEqual([]);
  });
  it('ignores a part without a score type, typed or not', () => {
    const [partA] = fran.parts;
    if (!partA) throw new Error('No part');
    const typedWod: ChosenWod = {
      ...fran,
      parts: [{ ...partA, id: 'x', score_type: null }, partA],
    };
    const scores = { x: { value: '5', rx: false }, a: { value: '7', rx: false } };
    expect(typedWodScores(typedWod, scores).map(({ part }) => part.id)).toEqual(['a']);
    expect(
      schema.parse({ ...valid, wod_choices: { box: typedWod }, wod_scores: { fran: scores } })
        .scores,
    ).toEqual([{ part_id: 'a', rx: false, reps: 7 }]);
  });
});

describe('WOD results', () => {
  const untyped = { format: null, variant: null, duration_seconds: null, time_cap_seconds: null };
  const wodOf = (id: string, typed: Partial<ChosenWod>): ChosenWod => ({
    id,
    day: '2026-11-16',
    title: null,
    scoring: null,
    parts: [],
    ...untyped,
    ...typed,
  });
  const forTime = wodOf('grace', { format: 'for_time', scoring: 'time', time_cap_seconds: 600 });
  const amrap = wodOf('cindy', { format: 'amrap', scoring: 'rounds_reps', duration_seconds: 1200 });
  const tabata = wodOf('tabata', { format: 'tabata', variant: 'total', scoring: 'reps' });
  const parted = wodOf('fran', {
    parts: [
      {
        id: 'a',
        position: 1,
        description: 'a',
        score_type: 'reps',
        load_unit: null,
        time_cap_seconds: null,
      },
    ],
  });
  const entry = (
    wod_choices: Record<string, ChosenWod | null>,
    wod_results: NonNullable<ActivityCreateInput['wod_results']>,
  ) => ({ ...valid, wod_choices, wod_results });
  const issues = (input: ActivityCreateInput) =>
    schema.safeParse(input).error?.issues.map(({ path, message }) => [path.join('.'), message]);

  it('sends the result of each scoring, one per typed WOD chosen', () => {
    const sent = (wod: ChosenWod, typed: NonNullable<ActivityCreateInput['wod_results']>[string]) =>
      schema.parse(entry({ box: wod }, { [wod.id]: typed }));
    expect(sent(forTime, { minutes: '7', seconds: '5', rx: true }).wod_results).toEqual([
      { wod_id: 'grace', rx: true, time_seconds: 425 },
    ]);
    expect(sent(forTime, { not_finished: true, reps: '28', rx: false }).wod_results).toEqual([
      { wod_id: 'grace', rx: false, reps: 28 },
    ]);
    expect(sent(amrap, { rounds: '12', reps: '3', rx: true }).wod_results).toEqual([
      { wod_id: 'cindy', rx: true, rounds: 12, reps: 3 },
    ]);
    expect(sent(tabata, { reps: '0', rx: false })).toMatchObject({
      wod_results: [{ wod_id: 'tabata', rx: false, reps: 0 }],
    });
    expect(sent(tabata, { reps: '0', rx: false })).not.toHaveProperty('scores');
  });

  it('sends a result for each challenge, and the part scores of a WOD of the model before', () => {
    const values = schema.parse({
      ...entry(
        { box: forTime, gym: amrap, club: parted, none: null },
        {
          grace: { minutes: '9', rx: true },
          cindy: { rounds: '20', rx: false },
          fran: { reps: '5', rx: false },
        },
      ),
      wod_scores: { fran: { a: { value: '30', rx: true } } },
    });
    expect(values.wod_results).toEqual([
      { wod_id: 'grace', rx: true, time_seconds: 540 },
      { wod_id: 'cindy', rx: false, rounds: 20, reps: 0 },
    ]);
    expect(values.scores).toEqual([{ part_id: 'a', rx: true, reps: 30 }]);
  });

  it('sends no part score for a typed WOD', () => {
    const typedParts = { ...parted, id: 'grace', format: 'for_time', scoring: 'time' } as const;
    const values = schema.parse({
      ...entry({ box: typedParts }, { grace: { minutes: '9', rx: true } }),
      wod_scores: { grace: { a: { value: '30', rx: true } } },
    });
    expect(values).not.toHaveProperty('scores');
    expect(values.wod_results).toEqual([{ wod_id: 'grace', rx: true, time_seconds: 540 }]);
  });

  it('asks for a result once a typed WOD is chosen', () => {
    expect(issues(entry({ box: forTime }, { grace: { minutes: ' ', rx: false } }))).toEqual([
      ['wod_choices.box', 'sessionWods.noScore'],
    ]);
    expect(issues(entry({ box: tabata }, { tabata: { reps: '', rx: false } }))).toEqual([
      ['wod_choices.box', 'sessionWods.noScore'],
    ]);
    // Not for a WOD gone, its fields with it.
    expect(schema.parse(entry({ box: forTime }, {}))).not.toHaveProperty('wod_results');
  });

  it('says a refused result on its field, for each scoring', () => {
    expect(issues(entry({ box: forTime }, { grace: { minutes: '11', rx: false } }))).toEqual([
      ['wod_results.grace.minutes', 'wodResult.time.cap'],
    ]);
    const unfinished = { not_finished: true, reps: '', rx: false };
    expect(issues(entry({ box: forTime }, { grace: unfinished }))).toEqual([
      ['wod_results.grace.reps', 'wodResult.reps'],
    ]);
    expect(issues(entry({ box: amrap }, { cindy: { rounds: 'x', rx: false } }))).toEqual([
      ['wod_results.cindy.rounds', 'wodResult.rounds'],
    ]);
    expect(issues(entry({ box: tabata }, { tabata: { reps: '-1', rx: false } }))).toEqual([
      ['wod_results.tabata.reps', 'wodResult.reps'],
    ]);
  });

  it('fills in a recorded result in the fields of its scoring, and sends it back the same', () => {
    const noValue = { time_seconds: null, rounds: null, reps: null };
    const recorded = [
      { wod_id: 'grace', scoring: 'time', rx: true, ...noValue, time_seconds: 425 },
      { wod_id: 'cindy', scoring: 'rounds_reps', rx: false, ...noValue, rounds: 12, reps: 0 },
      { wod_id: 'tabata', scoring: 'reps', rx: false, ...noValue, reps: 0 },
    ] as const;
    const values = activityFormValues(
      { ...RUN_RECORDED, wod_results: recorded },
      'America/Toronto',
      'fr',
    );
    expect(values.wod_results).toEqual({
      grace: { rx: true, minutes: '7', seconds: '5' },
      cindy: { rx: false, rounds: '12', reps: '0' },
      tabata: { rx: false, reps: '0' },
    });
    const sent = schema.parse({
      ...values,
      wod_choices: { box: forTime, gym: amrap, club: tabata },
    });
    expect(sent.wod_results).toEqual([
      { wod_id: 'grace', rx: true, time_seconds: 425 },
      { wod_id: 'cindy', rx: false, rounds: 12, reps: 0 },
      { wod_id: 'tabata', rx: false, reps: 0 },
    ]);
  });

  it('fills in a time not finished at the cap as the reps done', () => {
    const notFinished = { wod_id: 'grace', scoring: 'time', rx: false, rounds: null } as const;
    const values = activityFormValues(
      { ...RUN_RECORDED, wod_results: [{ ...notFinished, time_seconds: null, reps: 28 }] },
      'America/Toronto',
      'en',
    );
    expect(values.wod_results).toEqual({ grace: { rx: false, not_finished: true, reps: '28' } });
  });

  it('fills in a time of whole minutes with seconds 0', () => {
    const tenMinutes = { wod_id: 'grace', scoring: 'time', rx: true, time_seconds: 600 } as const;
    const values = activityFormValues(
      { ...RUN_RECORDED, wod_results: [{ ...tenMinutes, rounds: null, reps: null }] },
      'America/Toronto',
      'en',
    );
    expect(values.wod_results).toEqual({ grace: { rx: true, minutes: '10', seconds: '0' } });
  });

  it('finds the form field of a refused result, by the WOD sent at its index', () => {
    const sent = {
      wod_results: [
        { wod_id: 'grace', time_seconds: 425 },
        { wod_id: 'cindy' },
        { wod_id: 'tabata' },
        { wod_id: 'grace' },
      ],
      wods: [null, forTime, amrap, tabata],
    };
    const fieldOf = (serverField: string) => activityFormFieldOf(serverField, sent);
    // A time shows its minutes; not finished at its cap, sent without a time,
    // the reps done.
    expect(fieldOf('wod_results.0.time_seconds')).toBe('wod_results.grace.minutes');
    expect(fieldOf('wod_results.0.reps')).toBe('wod_results.grace.minutes');
    expect(fieldOf('wod_results.0')).toBe('wod_results.grace.minutes');
    expect(fieldOf('wod_results.3.time_seconds')).toBe('wod_results.grace.reps');
    expect(fieldOf('wod_results.3')).toBe('wod_results.grace.reps');
    // Rounds and reps: the rounds unless the reps are named.
    expect(fieldOf('wod_results.1.rounds')).toBe('wod_results.cindy.rounds');
    expect(fieldOf('wod_results.1')).toBe('wod_results.cindy.rounds');
    expect(fieldOf('wod_results.1.reps')).toBe('wod_results.cindy.reps');
    expect(fieldOf('wod_results.2.reps')).toBe('wod_results.tabata.reps');
    expect(fieldOf('wod_results.2')).toBe('wod_results.tabata.reps');
  });

  it('ignores a refused result of an unknown index, a malformed field or a WOD not typed or not chosen', () => {
    const sent = {
      wod_results: [{ wod_id: 'grace' }, { wod_id: 'fran' }, { wod_id: 'cindy' }],
      wods: [forTime, parted],
    };
    expect(activityFormFieldOf('wod_results.3.reps', sent)).toBeUndefined();
    expect(activityFormFieldOf('wod_results.x.reps', sent)).toBeUndefined();
    expect(activityFormFieldOf('wod_results.0.reps.extra', sent)).toBeUndefined();
    expect(activityFormFieldOf('wod_results.0.', sent)).toBeUndefined();
    expect(activityFormFieldOf('wod_results', sent)).toBeUndefined();
    expect(activityFormFieldOf('wod_results.1.reps', sent)).toBeUndefined();
    expect(activityFormFieldOf('wod_results.2.rounds', sent)).toBeUndefined();
    expect(activityFormFieldOf('wod_results.0.reps', { wods: [forTime] })).toBeUndefined();
    expect(activityFormFieldOf('wod_results.0.reps')).toBeUndefined();
  });

  it('ignores a refused result of a negative or decimal index, or an index sent while no WOD is chosen', () => {
    const sent = { wod_results: [{ wod_id: 'grace' }], wods: [forTime] };
    expect(activityFormFieldOf('wod_results.-1.reps', sent)).toBeUndefined();
    expect(activityFormFieldOf('wod_results.0.5.reps', sent)).toBeUndefined();
    expect(activityFormFieldOf('wod_results.0.reps', { ...sent, wods: [null] })).toBeUndefined();
    expect(activityFormFieldOf('wod_results.0.reps', { ...sent, wods: [] })).toBeUndefined();
  });
});

describe('takesElevation', () => {
  const run = { code: 'run', distance_mode: 'required', elevation_allowed: true } as const;

  it('wants a sport that allows it and a distance typed', () => {
    expect(takesElevation(run, '5')).toBe(true);
    expect(takesElevation(run, ' ')).toBe(false);
    expect(takesElevation({ ...run, elevation_allowed: false }, '5')).toBe(false);
    expect(takesElevation(undefined, '5')).toBe(false);
    expect(takesElevation({ ...run, distance_mode: 'none' }, '5')).toBe(false);
  });
});

describe('clockTime', () => {
  it.each([
    ['8', '', '08:00'],
    ['08', '', '08:00'],
    ['7', '30', '07:30'],
    ['7', '3', '07:03'],
    [' 23 ', ' 59 ', '23:59'],
    ['0', '0', '00:00'],
  ])('writes %j h %j as %j', (hour, minute, written) => {
    expect(clockTime(hour, minute)).toBe(written);
  });

  it.each([
    ['', ''],
    ['', '30'],
    ['24', ''],
    ['7', '60'],
    ['7h', ''],
    ['-1', ''],
    ['123', ''],
    ['7', '1.5'],
  ])('reads no time in %j h %j', (hour, minute) => {
    expect(clockTime(hour, minute)).toBeUndefined();
  });
});

describe('cleanSportLabel', () => {
  it('collapses and trims the spaces', () => {
    expect(cleanSportLabel(' a   b\t')).toBe('a b');
  });
});

describe('activityFormFieldOf', () => {
  it('gives the form field of a refused request field', () => {
    expect(activityFormFieldOf('duration_seconds')).toBe('hours');
    expect(activityFormFieldOf('distance_meters')).toBe('distance_km');
    expect(activityFormFieldOf('started_at')).toBe('start_date');
    expect(activityFormFieldOf('elevation_gain_meters')).toBe('elevation_m');
    expect(activityFormFieldOf('constructor')).toBeUndefined();
  });
});

describe('activityFormValues', () => {
  it('gives the form an activity as entered, in the time zone and the language', () => {
    const values = activityFormValues(
      {
        sport_code: 'run',
        sport_label: null,
        started_at: STARTED_AT,
        duration_seconds: 3723,
        distance_meters: 12_500,
        elevation_gain_meters: 85,
      },
      'America/Toronto',
      'fr',
    );

    expect(values).toEqual({ ...valid, minutes: '2', elevation_m: '85' });
    // Sent again, it gives the same activity.
    expect(schema.parse(values)).toEqual({
      sport_code: 'run',
      started_at: STARTED_AT,
      duration_seconds: 3723,
      distance_meters: 12_500,
      elevation_gain_meters: 85,
    });
  });

  it('leaves empty what the activity lacks', () => {
    expect(
      activityFormValues(
        {
          sport_code: 'other',
          sport_label: 'Padel',
          started_at: STARTED_AT,
          duration_seconds: 3600,
          distance_meters: null,
          elevation_gain_meters: null,
        },
        'America/Toronto',
        'en',
      ),
    ).toEqual({
      sport_code: 'other',
      sport_label: 'Padel',
      start_date: '2026-11-20',
      start_hour: '07',
      start_minute: '30',
      hours: '1',
      minutes: '',
      seconds: '',
      distance_km: '',
      elevation_m: '',
    });
  });

  it('writes the distance with the decimal point of the language', () => {
    const run = {
      sport_code: 'run',
      sport_label: null,
      started_at: STARTED_AT,
      duration_seconds: 60,
      distance_meters: 1_234_567,
      elevation_gain_meters: null,
    };
    expect(activityFormValues(run, 'America/Toronto', 'en').distance_km).toBe('1234.567');
    expect(activityFormValues(run, 'America/Toronto', 'fr').distance_km).toBe('1234,567');
  });
});

describe('activityDraft', () => {
  it('reads the start, the duration and the distance entered', () => {
    expect(activityDraft(valid, 'America/Toronto')).toEqual({
      start: new Date(STARTED_AT),
      durationSeconds: 3723,
      distanceMeters: 12_500,
    });
  });

  it('leaves out what does not read as a value yet', () => {
    expect(
      activityDraft(
        {
          ...valid,
          start_hour: '',
          start_minute: '',
          hours: '',
          minutes: '0',
          seconds: '',
          distance_km: '12,',
        },
        'America/Toronto',
      ),
    ).toEqual({});
    expect(activityDraft({ ...valid, hours: '25', distance_km: '0' }, 'America/Toronto')).toEqual({
      start: new Date(STARTED_AT),
    });
  });
});
