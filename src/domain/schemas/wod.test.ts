import {
  NO_MEASURES,
  NO_SCALED_VALUES,
  maxUnits,
  newWodInput,
  refusedPartField,
  ONE_SET,
  type WodExerciseEntry,
  type WodScaledEntry,
  shownFormat,
  wodCreateSchema,
  wodInput,
} from './wod';

// A part of 21 Thrusters, as typed.
const thrusters = {
  ...ONE_SET,
  exercises: [
    { code: 'thruster', unit: 'reps' as const, ...NO_MEASURES, quantity: { men: '21', women: '' } },
  ],
};
// As sent.
const sentThrusters = [
  { exercises: [{ code: 'thruster', unit: 'reps' as const, quantity: { men: 21 } }] },
];

const schema = wodCreateSchema(() => ['2026-12-02', '2026-12-03']);
const valid = {
  format: 'for_time',
  day: '2026-12-03',
  title: '',
  coach_note: '',
  tabata_variant: 'total',
  duration_minutes: '',
  duration_seconds: '',
  cap_minutes: '',
  cap_seconds: '',
  parts: [thrusters],
};
// The settings sent for a WOD of `format`, from those typed.
const request = (format: string, typed: Record<string, unknown> = {}) => {
  const parsed = schema.parse({ ...valid, format, ...typed });
  const { variant, duration_seconds, time_cap_seconds } = parsed;
  const settings = { variant, duration_seconds, time_cap_seconds };
  return Object.fromEntries(Object.entries(settings).filter(([, value]) => value !== undefined));
};

// The errors of an entry, as "path: message".
function errors(input: Record<string, unknown>): string[] {
  const result = schema.safeParse({ ...valid, ...input });
  return (result.error?.issues ?? []).map(({ path, message }) => `${path.join('.')}: ${message}`);
}

describe('wodCreateSchema', () => {
  it('gives the request of its exercises alone, trimmed, without an empty title (Q-AB)', () => {
    const wod = { format: 'for_time', day: '2026-12-03', parts: sentThrusters };
    expect(schema.parse(valid)).toEqual(wod);
    expect(schema.parse({ ...valid, title: '  ' })).toEqual(wod);
    expect(schema.parse({ ...valid, title: ' Fran ' })).toEqual({ ...wod, title: 'Fran' });
  });

  it('asks for an exercise, whatever the title, a part left empty not counting (Q-AB)', () => {
    const empty = { ...ONE_SET, exercises: [] };
    for (const parts of [[], [empty], [empty, empty]]) {
      expect(errors({ title: 'Fran', parts })).toEqual(['parts: wodForm.exercises.required']);
    }
    // Several parts, one with an exercise: the empty one not sent.
    expect(schema.parse({ ...valid, parts: [empty, thrusters] })).toMatchObject({
      parts: sentThrusters,
    });
  });

  it('takes 20 exercises a part and 30 in all, at most', () => {
    const partsOf = (...counts: number[]) =>
      counts.map((count) => ({
        ...ONE_SET,
        exercises: Array.from({ length: count }, () => thrusters.exercises[0]),
      }));
    expect(errors({ parts: partsOf(20, 10) })).toEqual([]);
    expect(errors({ parts: partsOf(21) })).toEqual(['parts: wodForm.exercises.maxInPart']);
    expect(errors({ parts: partsOf(20, 11) })).toEqual(['parts: wodForm.exercises.maxInAll']);
    // The parts another type hides are not sent, so not counted.
    expect(errors({ format: 'tabata', parts: partsOf(20, 11) })).toEqual([]);
  });

  it('checks the day against the days of the moment', () => {
    let days = ['2026-12-02'];
    const moving = wodCreateSchema(() => days);
    expect(moving.safeParse({ ...valid, day: '2026-12-02' }).success).toBe(true);
    days = [];
    expect(moving.safeParse({ ...valid, day: '2026-12-02' }).success).toBe(false);
    expect(errors({ day: '' })).toEqual(['day: wodForm.day.required']);
  });

  it('bounds the texts as the server does', () => {
    expect(errors({ title: '🏋'.repeat(80) })).toEqual([]);
    expect(errors({ title: '\u200d' })).toEqual(['title: wodForm.title.length']);
    expect(errors({ title: 'a'.repeat(81) })).toEqual(['title: wodForm.title.length']);
    expect(errors({ title: 'a\nb' })).toEqual(['title: wodForm.title.characters']);
  });

  it('bounds the coach note of the WOD as the server does, optional', () => {
    expect(errors({ coach_note: 'é\n\té'.repeat(125) })).toEqual([]);
    expect(errors({ coach_note: 'a'.repeat(501) })).toEqual([
      'coach_note: wodForm.coachNote.length',
    ]);
    expect(errors({ coach_note: '\u200d' })).toEqual(['coach_note: wodForm.coachNote.length']);
    expect(errors({ coach_note: 'a\u0000b' })).toEqual([
      'coach_note: wodForm.coachNote.characters',
    ]);
  });

  it('sends the coach note of the WOD once given, trimmed, and never a kind', () => {
    expect(schema.parse({ ...valid, coach_note: ' Rythme\nrégulier ' })).toMatchObject({
      coach_note: 'Rythme\nrégulier',
    });
    for (const given of [{ coach_note: '' }, { coach_note: ' \n\t ' }]) {
      expect(schema.parse({ ...valid, ...given })).not.toHaveProperty('coach_note');
    }
    // A WOD has no nature any more (Q-X): an old entry's is not sent.
    expect(schema.parse({ ...valid, kind: 'metcon' })).not.toHaveProperty('kind');
  });

  it('asks for a format of the contract', () => {
    for (const format of ['for_time', 'emom', 'tabata']) {
      expect(errors({ format, emom_variant: 'max_reps', duration_minutes: '20' })).toEqual([]);
    }
    expect(errors({ format: undefined })).toEqual(['format: wodForm.format.required']);
    expect(errors({ format: 'chipper' })).toEqual(['format: wodForm.format.required']);
  });

  it('asks an AMRAP for its time given, 1 min to 4 h, to the second', () => {
    const amrap = (duration_minutes: string, duration_seconds = '') =>
      errors({ format: 'amrap', duration_minutes, duration_seconds });
    expect(amrap('')).toEqual(['duration_minutes: wodForm.duration.required']);
    for (const [minutes, seconds] of [
      ['0', '59'],
      ['240', '1'],
      ['1,5', ''],
      ['', '60'],
    ]) {
      expect(amrap(minutes ?? '', seconds)).toEqual([
        'duration_minutes: wodForm.duration.amrapRange',
      ]);
    }
    const typed = { duration_minutes: '20', duration_seconds: '30' };
    expect(request('amrap', typed)).toEqual({ duration_seconds: 1230 });
    expect(request('amrap', { duration_minutes: '240' })).toEqual({ duration_seconds: 14400 });
    expect(request('amrap', { duration_minutes: '1' })).toEqual({ duration_seconds: 60 });
  });

  it('asks an EMOM for one of its variants', () => {
    const emom = { format: 'emom', duration_minutes: '20' };
    const required = ['emom_variant: wodForm.variant.required'];
    expect(errors(emom)).toEqual(required);
    expect(errors({ ...emom, emom_variant: null })).toEqual(required);
    expect(errors({ ...emom, emom_variant: 'total' })).toEqual(required);
    for (const variant of ['max_reps', 'death_by', 'cumulative_time']) {
      expect(request('emom', { ...emom, emom_variant: variant })).toEqual({
        variant,
        duration_seconds: 1200,
      });
    }
  });

  it('asks an EMOM for its duration, 1 to 240 whole minutes', () => {
    const emom = (duration_minutes: string, duration_seconds = '') =>
      errors({ format: 'emom', emom_variant: 'max_reps', duration_minutes, duration_seconds });
    expect(emom(' ')).toEqual(['duration_minutes: wodForm.duration.emomRequired']);
    for (const minutes of ['0', '241', '1,5', '1.5', '-1', '1e2', '20 min']) {
      expect(emom(minutes)).toEqual(['duration_minutes: wodForm.duration.emomRange']);
    }
    // An AMRAP's seconds left there are neither checked nor sent.
    const typed = { emom_variant: 'max_reps', duration_minutes: '240', duration_seconds: '99' };
    expect(request('emom', typed)).toEqual({ variant: 'max_reps', duration_seconds: 14400 });
    expect(emom('1', '30')).toEqual([]);
    const lowest = request('emom', { ...typed, duration_minutes: '1' });
    expect(lowest).toMatchObject({ duration_seconds: 60 });
  });

  it('sends the optional time cap of a For Time, 1 s to 4 h', () => {
    expect(request('for_time')).toEqual({});
    expect(request('for_time', { cap_seconds: '1' })).toEqual({ time_cap_seconds: 1 });
    expect(request('for_time', { cap_minutes: '240' })).toEqual({ time_cap_seconds: 14400 });
    for (const [minutes, seconds] of [
      ['0', '0'],
      ['240', '1'],
      ['', '60'],
      ['1,5', ''],
    ]) {
      expect(errors({ cap_minutes: minutes, cap_seconds: seconds })).toEqual([
        'cap_minutes: wodForm.timeCap.range',
      ]);
    }
  });

  it('sends the variant of a Tabata, Total at first', () => {
    expect(request('tabata')).toEqual({ variant: 'total' });
    expect(request('tabata', { tabata_variant: 'lowest_interval' })).toEqual({
      variant: 'lowest_interval',
    });
    expect(request('tabata', { tabata_variant: 'max_reps' })).toEqual({ variant: 'total' });
  });

  it('keeps the variant of an EMOM and of a Tabata apart', () => {
    const emom = { format: 'emom', duration_minutes: '20', emom_variant: 'death_by' };
    expect(request('emom', { ...emom, tabata_variant: 'lowest_interval' })).toMatchObject({
      variant: 'death_by',
    });
    expect(errors({ ...emom, emom_variant: 'lowest_interval' })).toEqual([
      'emom_variant: wodForm.variant.required',
    ]);
  });

  it('neither checks nor sends the settings of another format', () => {
    const leftover = {
      emom_variant: 'death_by',
      tabata_variant: 'lowest_interval',
      duration_minutes: 'x',
      duration_seconds: '99',
      cap_minutes: 'x',
    };
    expect(errors({ format: 'for_time', duration_minutes: 'x' })).toEqual([]);
    expect(request('for_time', { ...leftover, cap_minutes: '5' })).toEqual({
      time_cap_seconds: 300,
    });
    expect(request('tabata', leftover)).toEqual({ variant: 'lowest_interval' });
    const amrap = { ...leftover, duration_minutes: '20', duration_seconds: '' };
    expect(request('amrap', amrap)).toEqual({
      duration_seconds: 1200,
    });
  });

  it('gives the error of the time given with those of the other fields', () => {
    expect(errors({ format: 'amrap', parts: [] })).toEqual([
      'parts: wodForm.exercises.required',
      'duration_minutes: wodForm.duration.required',
    ]);
  });
});

describe('wodInput', () => {
  const published = {
    day: '2026-12-03',
    title: 'Fran',
    format: 'for_time',
    parts: sentThrusters,
  } as const;

  it('gives back the request of a published WOD', () => {
    const { day, title, format } = published;
    expect(schema.parse(wodInput(published))).toEqual({ day, title, format, parts: sentThrusters });
  });

  it('opens the coach note of the WOD, none when null', () => {
    expect(wodInput({ ...published, coach_note: 'Vite' }).coach_note).toBe('Vite');
    expect(wodInput({ ...published, coach_note: null }).coach_note).toBe('');
  });

  it('gives back the coach note of a published WOD when sent again', () => {
    const given = { coach_note: 'Vite\nbien' };
    expect(schema.parse(wodInput({ ...published, ...given }))).toMatchObject(given);
  });

  it('opens a Max with its unit, and sends it back; asks for one without', () => {
    const max = wodInput({ ...published, format: 'max', max_unit: 'lbs' });
    expect(max).toMatchObject({ format: 'max', max_unit: 'lbs' });
    expect(schema.parse(max)).toMatchObject({ format: 'max', max_unit: 'lbs' });
    expect(errors({ ...max, max_unit: null })).toEqual(['max_unit: wodForm.maxUnit.required']);
    // Of a Max only: another format sends none.
    expect(schema.parse({ ...max, format: 'for_time' })).not.toHaveProperty('max_unit');
  });

  it('gives a Max an optional time given, 1 min to 4 h, to the second (Q-Y)', () => {
    const max = { max_unit: 'cm' };
    expect(request('max', max)).toEqual({});
    expect(request('max', { ...max, duration_minutes: '10' })).toEqual({ duration_seconds: 600 });
    expect(request('max', { ...max, duration_minutes: '1' })).toEqual({ duration_seconds: 60 });
    expect(request('max', { ...max, duration_minutes: '240' })).toEqual({
      duration_seconds: 14400,
    });
    for (const [minutes, seconds] of [
      ['0', '59'],
      ['', '59'],
      ['240', '1'],
      ['1', '60'],
      ['dix', ''],
    ]) {
      expect(
        errors({ format: 'max', ...max, duration_minutes: minutes, duration_seconds: seconds }),
      ).toEqual(['duration_minutes: wodForm.duration.maxRange']);
    }
    // Opened and sent back, as when changed or duplicated.
    const published = wodInput({
      ...max,
      ...valid,
      parts: sentThrusters,
      title: 'Max',
      format: 'max',
      duration_seconds: 630,
    });
    expect(published).toMatchObject({ duration_minutes: '10', duration_seconds: '30' });
    expect(schema.parse(published)).toMatchObject({ max_unit: 'cm', duration_seconds: 630 });
  });

  it('keeps the time typed for an AMRAP when switched to Max, none for another format (Q-Y)', () => {
    const typed = { duration_minutes: '20', max_unit: 'cm' };
    expect(request('max', typed)).toEqual({ duration_seconds: 1200 });
    expect(request('for_time', typed)).toEqual({});
    expect(request('tabata', typed)).toEqual({ variant: 'total' });
  });

  it('opens the time given of an AMRAP, and sends it back', () => {
    const amrap = wodInput({ ...published, format: 'amrap', duration_seconds: 1230 });
    expect(amrap).toMatchObject({ duration_minutes: '20', duration_seconds: '30' });
    expect(schema.parse(amrap)).toMatchObject({ format: 'amrap', duration_seconds: 1230 });
    const whole = wodInput({ ...published, format: 'amrap', duration_seconds: 600 });
    expect(whole).toMatchObject({ duration_minutes: '10', duration_seconds: '' });
  });

  it('opens the time cap of a For Time, and sends it back', () => {
    const capped = wodInput({ ...published, time_cap_seconds: 45 });
    expect(capped).toMatchObject({ cap_minutes: '', cap_seconds: '45' });
    expect(schema.parse(capped)).toMatchObject({ time_cap_seconds: 45 });
  });

  it('opens the variant and duration of an EMOM, the variant of an EMOM only, and sends them back', () => {
    const emom = wodInput({
      ...published,
      format: 'emom',
      variant: 'death_by',
      duration_seconds: 1200,
    });
    expect(emom).toMatchObject({ emom_variant: 'death_by', duration_minutes: '20' });
    expect(emom.tabata_variant).toBe('total');
    const sent = { format: 'emom', variant: 'death_by', duration_seconds: 1200 };
    expect(schema.parse(emom)).toMatchObject(sent);
    expect(wodInput({ ...published, variant: 'total' }).emom_variant).toBeUndefined();
  });

  it('opens the variant of a Tabata, Total without one, and sends it back', () => {
    const tabata = { ...published, format: 'tabata' } as const;
    const lowest = wodInput({ ...tabata, variant: 'lowest_interval' });
    expect(lowest.tabata_variant).toBe('lowest_interval');
    expect(schema.parse(lowest)).toMatchObject({ format: 'tabata', variant: 'lowest_interval' });
    expect(wodInput({ ...tabata, variant: null }).tabata_variant).toBe('total');
    expect(wodInput({ ...published, variant: 'max_reps' }).tabata_variant).toBe('total');
  });

  it('opens a WOD without an exercise refused until one is added (Q-AB)', () => {
    expect(errors(wodInput({ ...published, parts: [] }))).toEqual([
      'parts: wodForm.exercises.required',
    ]);
  });

  it('gives back the entry of a request sent, to go back to it', () => {
    const sent = schema.parse({ ...valid, title: 'Fran', coach_note: 'Vite' });
    expect(schema.parse(wodInput(sent))).toEqual(sent);
    const untitled = schema.parse({ ...valid, parts: [thrusters] });
    expect(untitled).not.toHaveProperty('title');
    expect(schema.parse(wodInput(untitled))).toEqual(untitled);
  });
});

describe('parts (Q-AB, SC-WEB-479)', () => {
  const parts = [
    {
      rounds: 5,
      exercises: [
        { code: 'row', unit: 'meters' as const, quantity: { men: 500, women: 400 } },
        { name: 'Sled push', unit: 'meters' as const },
      ],
    },
  ];
  // As the form holds them: each quantity as text.
  const entries = [
    {
      ...ONE_SET,
      sets: '5',
      exercises: [
        {
          code: 'row',
          unit: 'meters' as const,
          ...NO_MEASURES,
          quantity: { men: '500', women: '400' },
        },
        {
          name: 'Sled push',
          unit: 'meters' as const,
          ...NO_MEASURES,
        },
      ],
    },
  ];

  // A Max's: its one exercise, a start every 3:30.
  const maxParts = parts.map((part) => ({ ...part, exercises: part.exercises.slice(0, 1) }));
  const maxEntries = entries.map((part) => ({ ...part, exercises: part.exercises.slice(0, 1) }));
  const interval = { interval_minutes: '3', interval_seconds: '30' };

  it('sends the parts held, a Max its start interval, none without an exercise', () => {
    // Its quantities optional.
    const tabata = { ...valid, format: 'tabata', ...interval };
    expect(schema.parse({ ...tabata, parts: entries })).toEqual(
      expect.not.objectContaining({ start_interval_seconds: 210 }),
    );
    const max = { ...valid, format: 'max', max_unit: 'kg', parts: maxEntries, ...interval };
    expect(schema.parse(max)).toMatchObject({ parts: maxParts, start_interval_seconds: 210 });
    // Without an exercise, refused (Q-AB).
    expect(errors({ ...max, parts: [] })).toEqual(['parts: wodForm.exercises.required']);
  });

  it('keeps them whole to change or copy a WOD, none for a new one', () => {
    const published = {
      day: '2026-12-03',
      title: 'Fran',
      format: 'max' as const,
      max_unit: 'kg',
      parts: maxParts,
      start_interval_seconds: 210,
    };
    expect(wodInput(published)).toMatchObject({ parts: maxEntries, ...interval });
    expect(schema.parse(wodInput(published))).toMatchObject({
      parts: maxParts,
      start_interval_seconds: 210,
    });
    expect(wodInput({ day: '2026-12-03', format: 'amrap' }).parts).toEqual([]);
    expect(newWodInput('2026-12-02').parts).toEqual([]);
  });
});

describe('refusedPartField', () => {
  const empty = { ...ONE_SET, exercises: [] };
  const asked = {
    ...thrusters,
    exercises: thrusters.exercises.map((exercise) => ({
      ...exercise,
      asks: { load: true, height: true },
    })),
  };
  // Sent: the parts 0 and 2 of the form, the empty one not sent.
  const parts = [asked, empty, asked];

  it('names the value refused of an exercise, its part counted among those sent', () => {
    expect(refusedPartField('parts.1.exercises.0.load', parts, 'for_time')).toBe(
      'parts.2.exercises.0.load.men',
    );
    expect(refusedPartField('parts.0.exercises.0.scaled.height', parts, 'for_time')).toBe(
      'parts.0.exercises.0.scaled.height.men',
    );
    expect(refusedPartField('parts.1.rounds', parts, 'for_time')).toBe('parts.2.sets');
    expect(refusedPartField('parts.0.reps_scheme', parts, 'for_time')).toBe('parts.0.sets');
  });

  it('names nothing for the rest, said under the exercises', () => {
    for (const field of [
      'parts',
      'parts.0.exercises',
      'parts.0.exercises.0.unit',
      'parts.0.exercises.0.scaled',
      'parts.2.exercises.0.load',
      'parts.0.exercises.1.load',
      'parts.0.exercises.x.load',
      'cap.0.rounds',
    ]) {
      expect(refusedPartField(field, parts, 'for_time')).toBeUndefined();
    }
    // A Max shows its first part only.
    expect(refusedPartField('parts.1.exercises.0.quantity', parts, 'max')).toBeUndefined();
  });
});

describe('scaled version (Q-AE, SC-WEB-461)', () => {
  // A For Time of 100 Back squats at 135/95 lbs, its scaled version so.
  const entry = (scaled: Partial<WodScaledEntry> | undefined, format = 'for_time') => {
    const exercise: WodExerciseEntry = {
      code: 'back_squat',
      unit: 'reps',
      ...NO_MEASURES,
      quantity: { men: '100', women: '' },
      load: { men: '135', women: '95', unit: 'lbs' },
      asks: { load: true, height: false },
      ...(scaled && { scaled: { ...NO_SCALED_VALUES, ...scaled } }),
    };
    return { ...valid, format, max_unit: 'kg', parts: [{ ...ONE_SET, exercises: [exercise] }] };
  };
  const sentScaled = (scaled: Partial<WodScaledEntry> | undefined, format?: string) =>
    schema.parse(entry(scaled, format)).parts?.[0]?.exercises[0]?.scaled;
  const refusals = (input: Record<string, unknown>) =>
    (schema.safeParse(input).error?.issues ?? []).map(
      ({ path, message }) => `${path.join('.')}: ${message}`,
    );

  it('sends 95/65 lbs, in the unit of the exercise, and reads it back', () => {
    const scaled = { load: { men: '95', women: '65' } };
    expect(sentScaled(scaled)).toEqual({ load: { men: 95, women: 65, unit: 'lbs' } });
    const sent = schema.parse(entry(scaled));
    expect(wodInput(sent).parts[0]?.exercises[0]?.scaled).toEqual({
      ...NO_SCALED_VALUES,
      load: { men: '95', women: '65' },
      asks: { load: true, height: false },
    });
    expect(schema.parse(wodInput(sent))).toEqual(sent);
  });

  it('sends each value alone, and another exercise by its code or its name', () => {
    expect(sentScaled({ quantity: { men: '50', women: '' } })).toEqual({ quantity: { men: 50 } });
    expect(sentScaled({ code: 'box_jump' })).toEqual({ code: 'box_jump' });
    expect(sentScaled({ name: 'Box squat', load: { men: '45', women: '' } })).toEqual({
      name: 'Box squat',
      load: { men: 45, unit: 'lbs' },
    });
  });

  it('sends nothing for a box left empty, nor in a Max', () => {
    expect(sentScaled({})).toBeUndefined();
    expect(sentScaled(undefined)).toBeUndefined();
    expect(sentScaled({ load: { men: '95', women: '65' } }, 'max')).toBeUndefined();
    expect(refusals(entry({ load: { men: '0', women: '' } }, 'max'))).toEqual([]);
  });

  it("bounds its values as the exercise's, none required, the women's needing the men's", () => {
    expect(refusals(entry({ load: { men: '0', women: '' } }))).toEqual([
      'parts.0.exercises.0.scaled.load.men: wodForm.load.range',
    ]);
    expect(refusals(entry({ quantity: { men: '', women: '8' } }))).toEqual([
      'parts.0.exercises.0.scaled.quantity.men: wodForm.quantity.range',
    ]);
    expect(refusals(entry({}))).toEqual([]);
  });

  it('bounds a scaled quantity by the unit of the exercise: meters to 100000, calories to 10000', () => {
    const inUnit = (unit: 'meters' | 'calories' | 'reps', men: string) => {
      const input = entry({ quantity: { men, women: '' } });
      const [exercise] = input.parts[0]?.exercises ?? [];
      if (exercise) exercise.unit = unit;
      return refusals(input);
    };
    const at = 'parts.0.exercises.0.scaled.quantity.men';
    expect(inUnit('meters', '100000')).toEqual([]);
    expect(inUnit('meters', '100001')).toEqual([`${at}: wodForm.quantity.rangeMeters`]);
    expect(inUnit('calories', '10000')).toEqual([]);
    expect(inUnit('calories', '10001')).toEqual([`${at}: wodForm.quantity.range`]);
    expect(inUnit('reps', '0')).toEqual([`${at}: wodForm.quantity.range`]);
    expect(inUnit('reps', '1')).toEqual([]);
  });

  it('sends a scaled height in cm whole, to 500, and refuses a half', () => {
    const inCm = (men: string) => {
      const input = entry({ height: { men, women: '' } });
      const [exercise] = input.parts[0]?.exercises ?? [];
      if (exercise) exercise.height = { ...exercise.height, unit: 'cm' };
      return input;
    };
    expect(sentScaled(undefined)).toBeUndefined();
    expect(schema.parse(inCm('60')).parts?.[0]?.exercises[0]?.scaled).toEqual({
      height: { men: 60, unit: 'cm' },
    });
    expect(refusals(inCm('500'))).toEqual([]);
    expect(refusals(inCm('501'))).toEqual([
      'parts.0.exercises.0.scaled.height.men: wodForm.height.rangeCm',
    ]);
    expect(refusals(inCm('60.5'))).toEqual([
      'parts.0.exercises.0.scaled.height.men: wodForm.height.rangeCm',
    ]);
    expect(refusals(inCm('0'))).toEqual([
      'parts.0.exercises.0.scaled.height.men: wodForm.height.rangeCm',
    ]);
  });

  it("sends a scaled load in the exercise's unit once it changes to kg", () => {
    const input = entry({ load: { men: '60', women: '40.5' } });
    const [exercise] = input.parts[0]?.exercises ?? [];
    if (exercise) exercise.load = { ...exercise.load, unit: 'kg' };
    expect(schema.parse(input).parts?.[0]?.exercises[0]?.scaled).toEqual({
      load: { men: 60, women: 40.5, unit: 'kg' },
    });
  });

  it('sends no scaled quantity in a part whose reps change at each set, and refuses none', () => {
    const input = entry({
      quantity: { men: 'abc', women: '' },
      load: { men: '45', women: '' },
    });
    const part = input.parts[0];
    if (part) Object.assign(part, { sets: '3', repsChange: true, reps: ['21', '15', '9'] });
    expect(refusals(input)).toEqual([]);
    expect(schema.parse(input).parts?.[0]?.exercises[0]?.scaled).toEqual({
      load: { men: 45, unit: 'lbs' },
    });
  });

  it('never sends the code and the name together', () => {
    const sent = sentScaled({ code: 'box_jump', name: 'Box squat' });
    expect(sent === undefined || !('code' in sent && 'name' in sent)).toBe(true);
  });

  it('reads back a scaled version with only a code', () => {
    const sent = schema.parse(entry({ code: 'box_jump' }));
    const back = wodInput(sent).parts[0]?.exercises[0]?.scaled;
    expect(back).toEqual({ ...NO_SCALED_VALUES, code: 'box_jump' });
    expect(back).not.toHaveProperty('name');
    expect(schema.parse(wodInput(sent))).toEqual(sent);
  });
});

describe('quantities (Q-AD, SC-WEB-458)', () => {
  // A WOD of `format` (an AMRAP of 10 min) whose exercises are typed so.
  function entry(format: string, ...typed: [string, string, string?][]) {
    return {
      ...valid,
      format,
      duration_minutes: '10',
      parts: [
        {
          ...ONE_SET,
          exercises: typed.map(([men, women, unit = 'reps']) => ({
            code: 'air_bike',
            unit,
            ...NO_MEASURES,
            quantity: { men, women },
          })),
        },
      ],
    };
  }
  const refusals = (input: Record<string, unknown>) =>
    (schema.safeParse(input).error?.issues ?? []).map(
      ({ path, message }) => `${path.join('.')}: ${message}`,
    );

  it("sends the men's quantity, and the women's only when given", () => {
    expect(schema.parse(entry('for_time', ['12', '10', 'calories'], [' 100 ', '']))).toMatchObject({
      parts: [
        {
          exercises: [
            { unit: 'calories', quantity: { men: 12, women: 10 } },
            { unit: 'reps', quantity: { men: 100 } },
          ],
        },
      ],
    });
  });

  it('asks for one in a For Time and in an AMRAP of two exercises or more, as the server', () => {
    const range = 'wodForm.quantity.range';
    expect(refusals(entry('for_time', ['', '']))).toEqual([
      `parts.0.exercises.0.quantity.men: ${range}`,
    ]);
    expect(refusals(entry('amrap', ['', '']))).toEqual([]);
    expect(refusals(entry('amrap', ['', ''], ['5', '']))).toEqual([
      `parts.0.exercises.0.quantity.men: ${range}`,
    ]);
    for (const format of ['emom', 'tabata']) {
      expect(refusals({ ...entry(format, ['', ''], ['', '']), emom_variant: 'max_reps' })).toEqual(
        [],
      );
    }
  });

  it("bounds each quantity by its unit, a women's one needing the men's", () => {
    const at = (who: string) => `parts.0.exercises.0.quantity.${who}`;
    const range = 'wodForm.quantity.range';
    expect(refusals(entry('amrap', ['10000', '10000']))).toEqual([]);
    expect(refusals(entry('amrap', ['10001', '0']))).toEqual([
      `${at('men')}: ${range}`,
      `${at('women')}: ${range}`,
    ]);
    expect(refusals(entry('amrap', ['1.5', '']))).toEqual([`${at('men')}: ${range}`]);
    expect(refusals(entry('amrap', ['', '8']))).toEqual([`${at('men')}: ${range}`]);
    expect(refusals(entry('amrap', ['100000', '', 'meters']))).toEqual([]);
    expect(refusals(entry('amrap', ['100001', '', 'meters']))).toEqual([
      `${at('men')}: wodForm.quantity.rangeMeters`,
    ]);
  });

  it('bounds calories like reps, and trims spaces around a quantity', () => {
    const range = 'wodForm.quantity.range';
    expect(refusals(entry('for_time', ['1', '1', 'calories']))).toEqual([]);
    expect(refusals(entry('for_time', ['10000', '10000', 'calories']))).toEqual([]);
    expect(refusals(entry('for_time', ['10001', '', 'calories']))).toEqual([
      `parts.0.exercises.0.quantity.men: ${range}`,
    ]);
    expect(refusals(entry('for_time', ['0', '', 'calories']))).toEqual([
      `parts.0.exercises.0.quantity.men: ${range}`,
    ]);
    expect(refusals(entry('for_time', ['  ', '', 'calories']))).toEqual([
      `parts.0.exercises.0.quantity.men: ${range}`,
    ]);
    expect(refusals(entry('for_time', [' 15 ', ' 12 ', 'calories']))).toEqual([]);
    expect(schema.parse(entry('for_time', [' 15 ', ' 12 ', 'calories']))).toMatchObject({
      parts: [{ exercises: [{ quantity: { men: 15, women: 12 } }] }],
    });
  });

  it('counts the exercises of an AMRAP by part, as the server', () => {
    const twoParts = (format: string, first: [string, string], second: [string, string]) => ({
      ...entry(format, first),
      parts: [...entry(format, first).parts, ...entry(format, second).parts],
    });
    // One exercise in each of two parts: optional in each.
    expect(refusals(twoParts('amrap', ['', ''], ['', '']))).toEqual([]);
    expect(refusals(twoParts('amrap', ['3', ''], ['5', '']))).toEqual([]);
    // A For Time asks for it in every part as well.
    expect(refusals(twoParts('for_time', ['3', ''], ['', '']))).toEqual([
      'parts.1.exercises.0.quantity.men: wodForm.quantity.range',
    ]);
  });

  it('neither asks for nor sends one in a part with a reps_scheme', () => {
    const withScheme = (men: string, women = '') => ({
      ...entry('for_time', [men, women]),
      parts: [
        {
          ...entry('for_time', [men, women]).parts[0],
          sets: '3',
          repsChange: true,
          reps: ['21', '15', '9'],
        },
      ],
    });
    expect(refusals(withScheme(''))).toEqual([]);
    expect(refusals(withScheme('10001', '8'))).toEqual([]);
    expect(schema.parse(withScheme('12')).parts?.[0]?.exercises[0]).not.toHaveProperty('quantity');
  });

  it('keeps a quantity optional in a Max and in an AMRAP of one exercise', () => {
    expect(refusals({ ...entry('max', ['', '']), max_unit: 'lbs' })).toEqual([]);
    expect(refusals(entry('amrap', ['', '']))).toEqual([]);
    expect(schema.parse(entry('amrap', ['', '']))).toMatchObject({
      parts: [{ exercises: [{ unit: 'reps' }] }],
    });
    expect(schema.parse(entry('amrap', ['', ''])).parts?.[0]?.exercises[0]).not.toHaveProperty(
      'quantity',
    );
  });
});

describe('sets (Q-AF, SC-WEB-463)', () => {
  // A WOD of `format` of one part of Thrusters, 21 reps, its sets typed so.
  const entry = (format: string, sets: Partial<typeof ONE_SET> | Record<string, unknown>) => ({
    ...valid,
    format,
    duration_minutes: '10',
    max_unit: 'lbs',
    parts: [
      {
        ...ONE_SET,
        ...sets,
        exercises: [
          { code: 'thruster', unit: 'reps', ...NO_MEASURES, quantity: { men: '21', women: '' } },
        ],
      },
    ],
  });
  const refusals = (input: Record<string, unknown>) =>
    (schema.safeParse(input).error?.issues ?? []).map(
      ({ path, message }) => `${path.join('.')}: ${message}`,
    );

  it('sends the sets above 1 where the format takes them, the reps of each in a For Time only', () => {
    const ladder = { sets: '3', repsChange: true, reps: ['21', '15', '9', '6'] };
    expect(schema.parse(entry('for_time', ladder)).parts).toEqual([
      { rounds: 3, reps_scheme: [21, 15, 9], exercises: [{ code: 'thruster', unit: 'reps' }] },
    ]);
    expect(schema.parse(entry('for_time', { sets: '1' })).parts?.[0]).not.toHaveProperty('rounds');
    // A Max sends those typed, not those read back, never a For Time's reps.
    expect(schema.parse(entry('max', { ...ladder, rounds: 4 })).parts?.[0]).toEqual({
      rounds: 3,
      exercises: [{ code: 'thruster', unit: 'reps', quantity: { men: 21 } }],
    });
    expect(schema.parse(entry('max', { sets: '1' })).parts?.[0]).not.toHaveProperty('rounds');
    // Never for an EMOM or a Tabata, nor in an AMRAP's last part.
    for (const format of ['emom', 'tabata', 'amrap']) {
      const sent = schema.safeParse({ ...entry(format, ladder), emom_variant: 'max_reps' });
      expect(sent.data?.parts?.[0], format).not.toHaveProperty('rounds');
      expect(sent.data?.parts?.[0], format).not.toHaveProperty('reps_scheme');
    }
  });

  it('reads them back to change the WOD', () => {
    const sent = schema.parse(
      entry('for_time', { sets: '6', repsChange: true, reps: ['2', '4', '6', '8', '10', '12'] }),
    );
    expect(wodInput(sent).parts[0]).toMatchObject({
      sets: '6',
      repsChange: true,
      reps: ['2', '4', '6', '8', '10', '12'],
    });
    expect(schema.parse(wodInput(sent))).toEqual(sent);
    expect(wodInput({ ...sent, parts: [{ exercises: [] }] }).parts[0]).toMatchObject(ONE_SET);
  });

  it('refuses sets out of 1 to 50 of a For Time or a Max, each missing rep of a For Time', () => {
    for (const format of ['for_time', 'max']) {
      for (const sets of ['0', '51', '2.5', 'abc']) {
        expect(refusals(entry(format, { sets })), format).toEqual([
          'parts.0.sets: wodForm.sets.range',
        ]);
      }
      expect(refusals(entry(format, { sets: '50' }))).toEqual([]);
    }
    // Required in a For Time; optional in a Max, one set left empty (Q-AF).
    expect(refusals(entry('for_time', { sets: '' }))).toEqual(['parts.0.sets: wodForm.sets.range']);
    expect(refusals(entry('max', { sets: '' }))).toEqual([]);
    expect(schema.parse(entry('max', { sets: '' })).parts?.[0]).not.toHaveProperty('rounds');
    expect(refusals(entry('amrap', { sets: '0' }))).toEqual([]);
    expect(
      refusals(entry('for_time', { sets: '4', repsChange: true, reps: ['21', '', '0', '9'] })),
    ).toEqual(['parts.0.reps.1: wodForm.sets.repsRange', 'parts.0.reps.2: wodForm.sets.repsRange']);
    expect(
      refusals(entry('for_time', { sets: '2', repsChange: true, reps: ['10000', '1'] })),
    ).toEqual([]);
  });

  it("max: the women's reps, never shown, never refused, sent back only when valid", () => {
    const max = entry('max', {});
    const [thruster] = max.parts[0]?.exercises ?? [];
    const women = { ...thruster, quantity: { men: '8', women: 'abc' } };
    const input = { ...max, parts: [{ ...max.parts[0], exercises: [women] }] };
    expect(refusals(input)).toEqual([]);
    expect(schema.parse(input).parts?.[0]?.exercises).toEqual([
      { code: 'thruster', unit: 'reps', quantity: { men: 8 } },
    ]);
    // Read back valid, kept: never erased by a change.
    const kept = { ...thruster, quantity: { men: '8', women: '6' } };
    expect(
      schema.parse({ ...max, parts: [{ ...max.parts[0], exercises: [kept] }] }).parts?.[0]
        ?.exercises,
    ).toEqual([{ code: 'thruster', unit: 'reps', quantity: { men: 8, women: 6 } }]);
  });

  it('max: a single exercise, its reps optional (Q-AF)', () => {
    const max = entry('max', { sets: '4' });
    const exercises = max.parts[0]?.exercises ?? [];
    expect(
      refusals({ ...max, parts: [{ ...max.parts[0], exercises: [...exercises, ...exercises] }] }),
    ).toEqual(['parts: wodForm.exercises.maxOne']);
    const noReps = [{ ...exercises[0], quantity: { men: '', women: '' } }];
    expect(schema.parse({ ...max, parts: [{ ...max.parts[0], exercises: noReps }] }).parts).toEqual(
      [{ rounds: 4, exercises: [{ code: 'thruster', unit: 'reps' }] }],
    );
  });

  it('max: a start interval from 2 sets, 10 s to 1 h, the sets times it 4 h at most', () => {
    const max = (sets: string, minutes: string, seconds = '') => ({
      ...entry('max', { sets }),
      interval_minutes: minutes,
      interval_seconds: seconds,
    });
    expect(schema.parse(max('5', '2')).start_interval_seconds).toBe(120);
    expect(schema.parse(max('2', '', '10')).start_interval_seconds).toBe(10);
    expect(schema.parse(max('4', '60')).start_interval_seconds).toBe(3600);
    expect(schema.parse(max('48', '5')).start_interval_seconds).toBe(300);
    expect(schema.parse(max('5', '')).start_interval_seconds).toBeUndefined();
    // Under 2 sets, not shown: neither checked nor sent.
    expect(schema.parse(max('1', 'abc')).start_interval_seconds).toBeUndefined();
    for (const [sets, minutes, seconds] of [
      ['5', '', '9'],
      ['5', '60', '1'],
      ['49', '5', ''],
      ['5', 'abc', ''],
    ] as const) {
      expect(refusals(max(sets, minutes, seconds)), `${sets} × ${minutes}:${seconds}`).toEqual([
        'interval_minutes: wodForm.interval.range',
      ]);
    }
    // Exact bounds: 10 s and 1 h accepted, 3601 s refused, sets × interval = 4 h accepted.
    expect(schema.parse(max('2', '60', '0')).start_interval_seconds).toBe(3600);
    // Seconds go to 59 only: 3601 s is typed 60:01.
    expect(refusals(max('2', '', '60'))).toEqual(['interval_minutes: wodForm.interval.range']);
    expect(refusals(max('2', '60', '1'))).toEqual(['interval_minutes: wodForm.interval.range']);
    expect(refusals(max('2', '', '9'))).toEqual(['interval_minutes: wodForm.interval.range']);
    expect(refusals(max('2', '', '10'))).toEqual([]);
    // 1 set sends no interval even typed.
    expect(schema.parse(max('1', '3')).start_interval_seconds).toBeUndefined();
    // Another format sends none.
    expect(schema.parse({ ...max('5', '2'), format: 'amrap' })).not.toHaveProperty(
      'start_interval_seconds',
    );
  });

  describe('for time: a start interval (Q-AG, SC-WEB-465)', () => {
    const forTime = (sets: string, minutes: string, seconds = '', cap = '12') => ({
      ...entry('for_time', { sets }),
      cap_minutes: cap,
      interval_minutes: minutes,
      interval_seconds: seconds,
    });
    const intervalRefusal = ['interval_minutes: wodForm.interval.range'];

    it('takes the place of the time cap from 2 sets, never with several parts', () => {
      // The bloc of Monday: 5 sets, one every 3 min 30, its typed cap not sent.
      const monday = schema.parse(forTime('5', '3', '30'));
      expect(monday).toMatchObject({ start_interval_seconds: 210, parts: [{ rounds: 5 }] });
      expect(monday).not.toHaveProperty('time_cap_seconds');
      // Back to a single set: the interval left, the cap back.
      const single = schema.parse(forTime('1', '3', '30'));
      expect(single).toMatchObject({ time_cap_seconds: 720 });
      expect(single).not.toHaveProperty('start_interval_seconds');
      // Several parts (Q-AH): neither checked nor sent.
      const outOfBounds = forTime('5', '60', '1');
      const twoParts = { ...outOfBounds, parts: [...outOfBounds.parts, ...outOfBounds.parts] };
      expect(refusals(twoParts)).toEqual([]);
      expect(schema.parse(twoParts)).not.toHaveProperty('start_interval_seconds');
    });

    it.each([
      ['exactly 10 s (lower bound)', '2', '', '10', 10],
      ['seconds only, 45 s', '2', '', '45', 45],
      ['seconds only, 59 s', '2', '', '59', 59],
      ['exactly 60 min (upper bound)', '2', '60', '', 3600],
      ['exactly 60 min with 0 s typed', '2', '60', '0', 3600],
      ['sets x interval exactly 4 h (4 x 60 min)', '4', '60', '', 3600],
      ['sets x interval exactly 4 h (48 x 5 min)', '48', '5', '', 300],
      ['sets x interval exactly 4 h (24 x 10 min)', '24', '10', '', 600],
    ])('accepts %s', (_name, sets, minutes, seconds, expected) => {
      expect(refusals(forTime(sets, minutes, seconds))).toEqual([]);
      expect(schema.parse(forTime(sets, minutes, seconds)).start_interval_seconds).toBe(expected);
    });

    it.each([
      ['9 s, just under the lower bound', '2', '', '9'],
      ['3601 s typed 60 min 1 s, just over the upper bound', '2', '60', '1'],
      ['60 s typed in the seconds only', '2', '', '60'],
      ['61 min', '2', '61', ''],
      ['5 sets x 60 min 1 s', '5', '60', '1'],
      ['5 sets x 60 min, 5 h, over 4 h', '5', '60', ''],
      ['4 sets x 60 min 1 s, one second over 4 h', '4', '60', '1'],
      ['49 sets x 5 min, over 4 h', '49', '5', ''],
      ['not a number', '2', 'abc', ''],
    ])('refuses %s under the interval field', (_name, sets, minutes, seconds) => {
      expect(refusals(forTime(sets, minutes, seconds))).toEqual(intervalRefusal);
    });

    it('is not shown, neither checked nor sent, below 2 sets or with an empty interval', () => {
      for (const sets of ['1', '0', '']) {
        const single = schema.safeParse(forTime(sets, '60', '1'));
        expect(single.error?.issues.map(({ path }) => path.join('.')) ?? []).not.toContain(
          'interval_minutes',
        );
        if (single.success) expect(single.data).not.toHaveProperty('start_interval_seconds');
      }
      expect(schema.parse(forTime('5', '', '')).start_interval_seconds).toBeUndefined();
    });

    it('brings the cap refusal back once the interval is cleared', () => {
      const wrongCap = 'abc';
      // With an interval, a wrong cap is not read.
      expect(refusals(forTime('5', '3', '30', wrongCap))).toEqual([]);
      // Interval cleared, the cap is checked again, on its field.
      expect(refusals(forTime('5', '', '', wrongCap))).toEqual([
        'cap_minutes: wodForm.timeCap.range',
      ]);
      // A refused interval still hides the cap's refusal, only its own is said.
      expect(refusals(forTime('5', '', '9', wrongCap))).toEqual(intervalRefusal);
      // Back to one set, the cap is checked again.
      expect(refusals(forTime('1', '3', '30', wrongCap))).toEqual([
        'cap_minutes: wodForm.timeCap.range',
      ]);
      // Interval cleared with a valid cap: the cap is sent, the interval not.
      const cleared = schema.parse(forTime('5', '', '', '12'));
      expect(cleared.time_cap_seconds).toBe(720);
      expect(cleared).not.toHaveProperty('start_interval_seconds');
    });

    it('reads a WOD with both values back, sends the interval only, and keeps it on a copy', () => {
      const published = {
        day: '2026-12-03',
        title: 'Monday bloc',
        format: 'for_time' as const,
        time_cap_seconds: 720,
        start_interval_seconds: 210,
        parts: [
          {
            rounds: 5,
            exercises: [{ code: 'thruster', unit: 'reps' as const, quantity: { men: 21 } }],
          },
        ],
      };
      const read = wodInput(published);
      expect(read).toMatchObject({ interval_minutes: '3', interval_seconds: '30' });
      const copy = schema.parse(read);
      expect(copy).toMatchObject({ start_interval_seconds: 210, parts: [{ rounds: 5 }] });
      expect(copy).not.toHaveProperty('time_cap_seconds');
      // Reading the copy back again gives the same entry (idempotent).
      expect(schema.parse(wodInput(copy))).toEqual(copy);
    });
  });

  it('max: reads a Max back into its interval fields and sets (Q-AF)', () => {
    const published = {
      day: '2026-12-03',
      title: 'Fran',
      format: 'max' as const,
      max_unit: 'in' as const,
      parts: [{ rounds: 3, exercises: [{ code: 'thruster', unit: 'reps' as const }] }],
      start_interval_seconds: 3600,
    };
    const read = wodInput(published);
    expect(read).toMatchObject({ interval_minutes: '60', interval_seconds: '', max_unit: 'in' });
    expect(read.parts[0]?.sets).toBe('3');
    expect(schema.parse(read)).toMatchObject({ start_interval_seconds: 3600, max_unit: 'in' });
  });

  it('max: the units of its exercise (Q-AD)', () => {
    expect(maxUnits({ load: true, height: false })).toEqual(['lbs', 'kg']);
    expect(maxUnits({ load: false, height: true })).toEqual(['in', 'cm']);
    expect(maxUnits({ load: false, height: false })).toEqual(['lbs', 'kg', 'in', 'cm']);
    expect(schema.parse({ ...entry('max', {}), max_unit: 'in' }).max_unit).toBe('in');
  });

  const thruster = (quantity = '') => ({
    code: 'thruster',
    unit: 'reps',
    ...NO_MEASURES,
    quantity: { men: quantity, women: '' },
  });

  it('for time: the box starts at 2 sets, the scheme as long as the sets, never the typed reps beyond', () => {
    const box = { repsChange: true, reps: ['5', '4', '3', '2'] };
    expect(schema.parse(entry('for_time', { ...box, sets: '2' })).parts?.[0]).toMatchObject({
      rounds: 2,
      reps_scheme: [5, 4],
    });
    for (const sets of ['2', '3', '4', '50']) {
      const reps = Array.from({ length: 50 }, (_, index) => String(index + 1));
      const sent = schema.parse(entry('for_time', { sets, repsChange: true, reps })).parts?.[0];
      expect(sent?.reps_scheme).toHaveLength(Number(sets));
      expect(sent?.rounds).toBe(Number(sets));
    }
  });

  it('for time: sets back to 1 ignores the box, the quantity is required again and sent', () => {
    const box = { sets: '1', repsChange: true, reps: ['5', '4'] };
    const sent = schema.parse(entry('for_time', box)).parts?.[0];
    expect(sent).not.toHaveProperty('rounds');
    expect(sent).not.toHaveProperty('reps_scheme');
    expect(sent?.exercises[0]).toHaveProperty('quantity');
    const empty = {
      ...entry('for_time', box),
      parts: [{ ...ONE_SET, ...box, exercises: [thruster()] }],
    };
    expect(refusals(empty)).toEqual(['parts.0.exercises.0.quantity.men: wodForm.quantity.range']);
  });

  it('for time: a scheme gives the reps, so no quantity is required nor sent', () => {
    const scheme = (quantity: string) => ({
      ...entry('for_time', {}),
      parts: [
        {
          ...ONE_SET,
          sets: '2',
          repsChange: true,
          reps: ['5', '4'],
          exercises: [thruster(quantity)],
        },
      ],
    });
    const sent = schema.parse(scheme('21')).parts?.[0];
    expect(sent?.exercises[0]).not.toHaveProperty('quantity');
    expect(refusals(scheme(''))).toEqual([]);
  });

  it('for time: a scheme with a rep missing is not sent and is refused', () => {
    const half = entry('for_time', { sets: '2', repsChange: true, reps: ['5', ''] });
    expect(refusals(half)).toEqual(['parts.0.reps.1: wodForm.sets.repsRange']);
  });

  it('amrap: the first part sends its sets typed, the last one repeats and sends none', () => {
    const two = entry('amrap', {});
    two.parts = [
      { ...ONE_SET, sets: '3', exercises: [thruster('5')] },
      { ...ONE_SET, sets: '3', exercises: [thruster('5')] },
    ];
    const sent = schema.parse(two).parts;
    expect(sent?.[0]).toMatchObject({ rounds: 3 });
    expect(sent?.[1]).not.toHaveProperty('rounds');
    expect(sent?.[0]).not.toHaveProperty('reps_scheme');
    // Refused but in the last part, which shows none.
    two.parts = [
      { ...ONE_SET, sets: '', exercises: [thruster('5')] },
      { ...ONE_SET, sets: '', exercises: [thruster('5')] },
    ];
    expect(refusals(two)).toEqual(['parts.0.sets: wodForm.sets.range']);
  });

  it('several parts (Q-AH): each for time part refused on its own, only the first of an emom sent', () => {
    const two = entry('for_time', {});
    two.parts = [
      { ...ONE_SET, exercises: [thruster('5')] },
      { ...ONE_SET, sets: '0', exercises: [thruster('')] },
    ];
    expect(refusals(two)).toEqual([
      'parts.1.sets: wodForm.sets.range',
      'parts.1.exercises.0.quantity.men: wodForm.quantity.range',
    ]);
    // Another type keeps the first part only, the others not checked.
    const emom = { ...two, format: 'emom', emom_variant: 'max_reps', duration_minutes: '10' };
    expect(refusals(emom)).toEqual([]);
    expect(schema.parse(emom).parts).toEqual([
      { exercises: [{ code: 'thruster', unit: 'reps', quantity: { men: 5 } }] },
    ]);
  });

  it('several parts (Q-AH): a max keeps its first part only, sent, checked and spaced from its sets', () => {
    const max = entry('max', { sets: '3' });
    max.parts = [...max.parts, { ...ONE_SET, sets: '0', exercises: [thruster(''), thruster('')] }];
    const spaced = { ...max, interval_minutes: '2', interval_seconds: '' };
    expect(refusals(spaced)).toEqual([]);
    const parsed = schema.parse(spaced);
    expect(parsed.parts).toHaveLength(1);
    expect(parsed.parts?.[0]).toMatchObject({ rounds: 3 });
    expect(parsed.start_interval_seconds).toBe(120);
    // A second exercise in the first part is still refused.
    max.parts = [{ ...ONE_SET, sets: '3', exercises: [thruster('5'), thruster('5')] }];
    expect(refusals(max)).toEqual(['parts: wodForm.exercises.maxOne']);
  });

  it('several parts (Q-AH): an amrap last part with invalid sets is no refusal, a middle one is', () => {
    const three = entry('amrap', {});
    three.parts = [
      { ...ONE_SET, sets: '2', exercises: [thruster('5')] },
      { ...ONE_SET, sets: '2', exercises: [thruster('5')] },
      { ...ONE_SET, sets: '99', exercises: [thruster('5')] },
    ];
    expect(refusals(three)).toEqual([]);
    expect(schema.parse(three).parts?.map((part) => part.rounds)).toEqual([2, 2, undefined]);
    three.parts = three.parts.map((part, index) => (index === 1 ? { ...part, sets: '51' } : part));
    expect(refusals(three)).toEqual(['parts.1.sets: wodForm.sets.range']);
  });

  it('several parts (Q-AH): three for time parts each refused on their own path', () => {
    const three = entry('for_time', {});
    three.parts = [
      { ...ONE_SET, sets: '', exercises: [thruster('5')] },
      { ...ONE_SET, sets: '50', exercises: [thruster('5')] },
      { ...ONE_SET, sets: '51', exercises: [thruster('')] },
    ];
    expect(refusals(three)).toEqual([
      'parts.0.sets: wodForm.sets.range',
      'parts.2.sets: wodForm.sets.range',
      'parts.2.exercises.0.quantity.men: wodForm.quantity.range',
    ]);
  });

  it('several parts (Q-AH): an empty middle part is not sent, the last amrap part still sends no rounds', () => {
    const three = entry('amrap', {});
    three.parts = [
      { ...ONE_SET, sets: '2', exercises: [thruster('5')] },
      { ...ONE_SET, sets: '4', exercises: [] },
      { ...ONE_SET, sets: '3', exercises: [thruster('5')] },
    ];
    const sent = schema.parse(three).parts;
    expect(sent).toHaveLength(2);
    expect(sent?.[0]).toMatchObject({ rounds: 2 });
    expect(sent?.[1]).not.toHaveProperty('rounds');
  });

  it('several parts (Q-AH): an amrap whose last part is empty is refused, a for time is not', () => {
    const two = entry('amrap', {});
    two.parts = [
      { ...ONE_SET, sets: '2', exercises: [thruster('5')] },
      { ...ONE_SET, exercises: [] },
    ];
    expect(refusals(two)).toEqual(['parts: wodForm.parts.lastEmpty']);
    expect(
      refusals({ ...two, parts: two.parts.map((part) => ({ ...part, exercises: [] })) }),
    ).toEqual(['parts: wodForm.exercises.required']);
    const forTime = { ...entry('for_time', {}), parts: two.parts };
    expect(schema.parse(forTime).parts).toHaveLength(1);
  });

  it('spaces around a set count are not a refusal', () => {
    for (const sets of [' 3 ', '3 ', ' 3']) {
      expect(refusals(entry('for_time', { sets }))).toEqual([]);
      expect(schema.parse(entry('for_time', { sets })).parts?.[0]).toMatchObject({ rounds: 3 });
    }
  });

  it('for time switched to an EMOM drops its sets and scheme and keeps the quantity rules of the format', () => {
    const ladder = { sets: '3', repsChange: true, reps: ['21', '15', '9'] };
    const emom = { ...entry('emom', ladder), emom_variant: 'max_reps' };
    const sent = schema.parse(emom).parts?.[0];
    expect(sent).not.toHaveProperty('rounds');
    expect(sent).not.toHaveProperty('reps_scheme');
    // No reps scheme any more, the quantity typed is the one sent.
    expect(sent?.exercises[0]).toHaveProperty('quantity');
    // Sets typed out of bounds are no refusal outside a For Time.
    expect(refusals({ ...emom, parts: [{ ...emom.parts[0], sets: '99' }] })).toEqual([]);
  });
});

describe('load and height (Q-AD, SC-WEB-459)', () => {
  // An AMRAP of 10 min of one exercise whose load and height are typed so.
  function entry(
    load: [string, string, string?],
    height: [string, string, string?] = ['', ''],
    quantity = '',
  ) {
    const [loadMen, loadWomen, loadUnit = 'lbs'] = load;
    const [heightMen, heightWomen, heightUnit = 'in'] = height;
    return {
      ...valid,
      format: 'amrap',
      duration_minutes: '10',
      parts: [
        {
          ...ONE_SET,
          exercises: [
            {
              code: 'thruster',
              unit: 'reps',
              ...NO_MEASURES,
              quantity: { men: quantity, women: '' },
              load: { men: loadMen, women: loadWomen, unit: loadUnit },
              height: { men: heightMen, women: heightWomen, unit: heightUnit },
            },
          ],
        },
      ],
    };
  }
  const refusals = (input: Record<string, unknown>) =>
    (schema.safeParse(input).error?.issues ?? []).map(
      ({ path, message }) => `${path.join('.')}: ${message}`,
    );
  const at = (path: string) => `parts.0.exercises.0.${path}`;

  it('sends 135/95 lbs and 30/24 in, and reads them back to change the WOD', () => {
    const sent = schema.parse(entry(['135', '95'], ['30', '24']));
    const exercise = {
      code: 'thruster',
      unit: 'reps',
      load: { men: 135, women: 95, unit: 'lbs' },
      height: { men: 30, women: 24, unit: 'in' },
    };
    expect(sent.parts).toEqual([{ exercises: [exercise] }]);
    expect(schema.parse(wodInput(sent)).parts).toEqual([{ exercises: [exercise] }]);
    // Optional: nothing typed, nothing sent.
    expect(schema.parse(entry(['', ''])).parts).toEqual([
      { exercises: [{ code: 'thruster', unit: 'reps' }] },
    ]);
  });

  it('takes a point or a comma, to the 0.5, a height in cm whole', () => {
    expect(
      schema.parse(entry(['22,5', '22.5'], ['60', '', 'cm'])).parts?.[0]?.exercises[0],
    ).toMatchObject({
      load: { men: 22.5, women: 22.5, unit: 'lbs' },
      height: { men: 60, unit: 'cm' },
    });
    expect(refusals(entry(['22,3', '1000.5'], ['60,5', '', 'cm']))).toEqual([
      `${at('load.men')}: wodForm.load.range`,
      `${at('load.women')}: wodForm.load.range`,
      `${at('height.men')}: wodForm.height.rangeCm`,
    ]);
    expect(refusals(entry(['1000', '0.5', 'kg'], ['200', '0,5']))).toEqual([]);
    expect(refusals(entry(['0', ''], ['200.5', '']))).toEqual([
      `${at('load.men')}: wodForm.load.range`,
      `${at('height.men')}: wodForm.height.rangeIn`,
    ]);
  });

  it('bounds a load in kg and a height in cm or in at and around their limits', () => {
    const load = `${at('load.men')}: wodForm.load.range`;
    expect(refusals(entry(['0.5', '1000', 'kg']))).toEqual([]);
    expect(refusals(entry(['0.4', ''], ['', '']))).toEqual([load]);
    expect(refusals(entry(['1000.5', '', 'kg']))).toEqual([load]);
    expect(refusals(entry(['', ''], ['1', '500', 'cm']))).toEqual([]);
    expect(refusals(entry(['', ''], ['0.5', '', 'cm']))).toEqual([
      `${at('height.men')}: wodForm.height.rangeCm`,
    ]);
    expect(refusals(entry(['', ''], ['501', '', 'cm']))).toEqual([
      `${at('height.men')}: wodForm.height.rangeCm`,
    ]);
    expect(refusals(entry(['', ''], ['0.5', '200']))).toEqual([]);
    expect(refusals(entry(['', ''], ['200.5', '']))).toEqual([
      `${at('height.men')}: wodForm.height.rangeIn`,
    ]);
  });

  it('refuses a value that is not a plain number', () => {
    const load = (men: string) => refusals(entry([men, '']));
    const refused = [`${at('load.men')}: wodForm.load.range`];
    for (const typed of ['-5', '22,', '22.', '1,2,3', '1.2.3', '1e3', '2 2', 'abc', '+5', '0x10']) {
      expect(load(typed), typed).toEqual(refused);
    }
    // Spaces around the number are ignored.
    expect(load(' 22,5 ')).toEqual([]);
    expect(schema.parse(entry([' 22,5 ', ''])).parts?.[0]?.exercises[0]?.load).toEqual({
      men: 22.5,
      unit: 'lbs',
    });
  });

  it('keeps the numbers when the unit changes, and sends women only for a given value', () => {
    const exercise = schema.parse(entry(['100', '', 'kg'], ['60', '40', 'cm'])).parts?.[0]
      ?.exercises[0];
    expect(exercise?.load).toEqual({ men: 100, unit: 'kg' });
    expect(exercise?.height).toEqual({ men: 60, women: 40, unit: 'cm' });
    // 0.5 in is fine, but the same text in cm is refused: no conversion.
    expect(refusals(entry(['', ''], ['0.5', '', 'in']))).toEqual([]);
    expect(refusals(entry(['', ''], ['0.5', '', 'cm']))).not.toEqual([]);
    // The women's value alone, in kg, is refused for want of the men's.
    expect(refusals(entry(['', '50', 'kg']))).toEqual([`${at('load.men')}: wodForm.load.range`]);
  });

  it('neither asks for nor sends one in a Max, whose result is one', () => {
    const max = { ...entry(['0', '95'], ['300', '']), format: 'max', max_unit: 'lbs' };
    expect(refusals(max)).toEqual([]);
    expect(schema.parse(max).parts).toEqual([{ exercises: [{ code: 'thruster', unit: 'reps' }] }]);
  });

  it('refuses « 1,000 » rather than read a thousand as 1, a quantity taking no decimal', () => {
    expect(refusals(entry(['1,000', '22,50'], ['1.000', '', 'cm']))).toEqual([
      `${at('load.men')}: wodForm.load.range`,
      `${at('load.women')}: wodForm.load.range`,
      `${at('height.men')}: wodForm.height.rangeCm`,
    ]);
    const quantity = (men: string) => refusals(entry(['', ''], ['', ''], men));
    expect(quantity('10,000')).toEqual([`${at('quantity.men')}: wodForm.quantity.range`]);
    expect(quantity('12,0')).toEqual([`${at('quantity.men')}: wodForm.quantity.range`]);
    expect(quantity('12')).toEqual([]);
  });

  it("needs the men's value for the women's", () => {
    expect(refusals(entry(['', '95'], ['', '24']))).toEqual([
      `${at('load.men')}: wodForm.load.range`,
      `${at('height.men')}: wodForm.height.rangeIn`,
    ]);
  });
});

describe('newWodInput', () => {
  it('starts on the day given, empty, with no format, refused until chosen', () => {
    const entry = newWodInput('2026-12-02');
    expect(entry).toMatchObject({
      format: undefined,
      day: '2026-12-02',
      title: '',
      coach_note: '',
    });
    expect(wodCreateSchema(() => ['2026-12-02']).safeParse(entry).success).toBe(false);
  });
});

it('shownFormat (Q-B): none before it is chosen, no invalid duration', () => {
  expect(shownFormat(newWodInput('2026-12-02'))).toBeNull();
  expect(shownFormat({ ...valid, format: 'amrap', duration_minutes: '0' })).toEqual({
    format: 'amrap',
  });
});
