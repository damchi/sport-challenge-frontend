import { NO_MEASURES, newWodInput, shownFormat, wodCreateSchema, wodInput } from './wod';

const schema = wodCreateSchema(() => ['2026-12-02', '2026-12-03']);
const valid = {
  format: 'for_time',
  day: '2026-12-03',
  title: '',
  description: '21-15-9',
  coach_note: '',
  tabata_variant: 'total',
  duration_minutes: '',
  duration_seconds: '',
  cap_minutes: '',
  cap_seconds: '',
  parts: [],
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
  it('gives the request, trimmed, without an empty title', () => {
    const wod = { format: 'for_time', day: '2026-12-03', description: '21-15-9' };
    expect(schema.parse(valid)).toEqual(wod);
    expect(schema.parse({ ...valid, title: '  ' })).toEqual(wod);
    expect(schema.parse({ ...valid, title: ' Fran ', description: ' 21-15-9\n' })).toEqual({
      ...wod,
      title: 'Fran',
    });
  });

  it('asks for a title or a description, at least one, refused on the title (Q-Z)', () => {
    // A title alone or both; a description alone, as in the request above.
    expect(schema.parse({ ...valid, title: 'Fran', description: '' })).toEqual({
      format: 'for_time',
      day: '2026-12-03',
      title: 'Fran',
    });
    expect(schema.parse({ ...valid, title: 'Fran' })).toMatchObject({
      title: 'Fran',
      description: '21-15-9',
    });
    // Neither, whatever their blanks, nor a description only invisible.
    for (const blank of ['', ' ', '\n', '\t', ' \t\n ', '\u200d']) {
      expect(errors({ title: ' ', description: blank })).toEqual(['title: wodForm.title.required']);
    }
  });

  it('accepts a description of 2000 characters, refuses 2001 and a forbidden character', () => {
    expect(schema.parse({ ...valid, description: 'a'.repeat(2000) }).description).toHaveLength(
      2000,
    );
    expect(errors({ description: 'a'.repeat(2001) })).toEqual([
      'description: challengeCreate.fields.description.length',
    ]);
    expect(errors({ description: 'a\u0000b' })).toEqual([
      'description: challengeCreate.fields.description.characters',
    ]);
    // Only invisible: none sent, as with a title.
    expect(schema.parse({ ...valid, title: 'Fran', description: '\u200d' })).not.toHaveProperty(
      'description',
    );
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
    expect(errors({ title: '🏋'.repeat(80), description: 'é\n\té'.repeat(500) })).toEqual([]);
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
    expect(errors({ format: 'amrap', description: '' })).toEqual([
      'title: wodForm.title.required',
      'duration_minutes: wodForm.duration.required',
    ]);
  });
});

describe('wodInput', () => {
  const published = {
    day: '2026-12-03',
    title: null,
    description: 'Pour le temps',
    format: 'for_time',
  } as const;

  it('gives back the request of a published WOD', () => {
    const { day, description, format } = published;
    expect(schema.parse(wodInput(published))).toEqual({ day, description, format });
    expect(wodInput({ ...published, title: 'Fran' }).title).toBe('Fran');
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
    const published = wodInput({ ...max, ...valid, format: 'max', duration_seconds: 630 });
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

  it('opens a WOD without a description, absent or null, sent back without one', () => {
    const withoutDescription = { ...published, title: 'Fran', description: undefined };
    for (const wod of [withoutDescription, { ...withoutDescription, description: null }]) {
      const input = wodInput(wod);
      expect(input.description).toBe('');
      expect(schema.parse(input)).not.toHaveProperty('description');
    }
    // Without a title either: refused on the title.
    expect(errors(wodInput({ ...published, description: null }))).toEqual([
      'title: wodForm.title.required',
    ]);
  });

  it('gives back the entry of a request sent, to go back to it', () => {
    const sent = schema.parse({ ...valid, title: 'Fran', coach_note: 'Vite' });
    expect(schema.parse(wodInput(sent))).toEqual(sent);
    const untitled = schema.parse(valid);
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
        { name: 'Sled push', unit: 'meters' as const, scaled: { quantity: { men: 10 } } },
      ],
    },
  ];
  // As the form holds them: each quantity as text.
  const entries = [
    {
      rounds: 5,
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
          scaled: { quantity: { men: 10 } },
        },
      ],
    },
  ];

  it('sends the parts held, a Max its start interval, none without an exercise', () => {
    // Its quantities optional.
    const tabata = { ...valid, format: 'tabata' };
    expect(schema.parse({ ...tabata, parts: entries, start_interval_seconds: 210 })).toEqual(
      expect.not.objectContaining({ start_interval_seconds: 210 }),
    );
    const max = {
      ...valid,
      format: 'max',
      max_unit: 'kg',
      parts: entries,
      start_interval_seconds: 210,
    };
    expect(schema.parse(max)).toMatchObject({ parts, start_interval_seconds: 210 });
    const none = schema.parse({ ...valid, start_interval_seconds: null });
    expect(none).not.toHaveProperty('parts');
    expect(none).not.toHaveProperty('start_interval_seconds');
  });

  it('keeps them whole to change or copy a WOD, none for a new one', () => {
    const published = {
      day: '2026-12-03',
      title: 'Fran',
      format: 'max' as const,
      max_unit: 'kg',
      parts,
      start_interval_seconds: 210,
    };
    expect(wodInput(published)).toMatchObject({ parts: entries, start_interval_seconds: 210 });
    expect(schema.parse(wodInput(published))).toMatchObject({ parts, start_interval_seconds: 210 });
    expect(wodInput({ day: '2026-12-03', format: 'amrap' }).parts).toEqual([]);
    expect(newWodInput('2026-12-02').parts).toEqual([]);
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
      parts: [{ reps_scheme: [21, 15, 9], ...entry('for_time', [men, women]).parts[0] }],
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
      description: '',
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
