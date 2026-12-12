import { creatorWod, newWodInput, shownFormat, wodCreateSchema, wodInput } from './wod';

const schema = wodCreateSchema(() => ['2026-12-02', '2026-12-03']);
const part = { description: 'Pull-ups' };
const valid = {
  format: 'for_time',
  day: '2026-12-03',
  title: '',
  description: '21-15-9',
  parts: [part],
  tabata_variant: 'total',
  duration_minutes: '',
  duration_seconds: '',
  cap_minutes: '',
  cap_seconds: '',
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
const partErrors = (input: Record<string, unknown>) => errors({ parts: [{ ...part, ...input }] });

describe('wodCreateSchema', () => {
  it('gives the request, trimmed, without an empty title', () => {
    const wod = { format: 'for_time', day: '2026-12-03', description: '21-15-9', parts: [part] };
    expect(schema.parse(valid)).toEqual(wod);
    expect(schema.parse({ ...valid, title: '  ' })).toEqual(wod);
    expect(schema.parse({ ...valid, title: ' Fran ', description: ' 21-15-9\n' })).toEqual({
      ...wod,
      title: 'Fran',
    });
  });

  it('sends no description when it is left empty or blank', () => {
    const wod = { format: 'for_time', day: '2026-12-03', parts: [part] };
    for (const blank of ['', ' ', '\n', '\t', ' \t\n ']) {
      expect(schema.parse({ ...valid, description: blank })).toEqual(wod);
    }
  });

  it('accepts a description of 2000 characters, refuses 2001 and a forbidden character', () => {
    expect(schema.parse({ ...valid, description: 'a'.repeat(2000) }).description).toHaveLength(
      2000,
    );
    expect(errors({ description: 'a'.repeat(2001) })).toEqual([
      'description: challengeCreate.fields.description.length',
    ]);
    for (const refused of ['a\u0000b', '\u200d']) {
      expect(errors({ description: refused })).toEqual([
        'description: challengeCreate.fields.description.characters',
      ]);
    }
  });

  it('still requires the description of a part, whatever its blanks', () => {
    for (const blank of ['', ' ', '\t', ' \t\n ']) {
      expect(partErrors({ description: blank })).toEqual([
        'parts.0.description: wodForm.description.required',
      ]);
    }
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
    expect(partErrors({ description: 'a'.repeat(2001) })).toEqual([
      'parts.0.description: challengeCreate.fields.description.length',
    ]);
  });

  it('bounds the name and coach note of a part as the server does, both optional', () => {
    expect(partErrors({ name: '🏋'.repeat(60), coach_note: 'é\n\té'.repeat(125) })).toEqual([]);
    expect(partErrors({ name: 'a'.repeat(61), coach_note: 'a'.repeat(501) })).toEqual([
      'parts.0.name: wodForm.part.name.length',
      'parts.0.coach_note: wodForm.part.coachNote.length',
    ]);
    expect(partErrors({ name: 'a\nb', coach_note: '\u200d' })).toEqual([
      'parts.0.name: wodForm.part.name.characters',
      'parts.0.coach_note: wodForm.part.coachNote.length',
    ]);
    expect(partErrors({ kind: 'chipper' })).toHaveLength(1);
  });

  it('sends the name, kind and coach note of a part once given, trimmed', () => {
    const sent = (given: object) =>
      schema.parse({ ...valid, parts: [{ ...part, ...given }] }).parts;
    expect(
      sent({ name: ' Puis 5 tours ', kind: 'metcon', coach_note: ' Rythme\nrégulier ' }),
    ).toEqual([
      {
        description: 'Pull-ups',
        name: 'Puis 5 tours',
        kind: 'metcon',
        coach_note: 'Rythme\nrégulier',
      },
    ]);
    expect(sent({ name: ' ', kind: null, coach_note: '' })).toEqual([{ description: 'Pull-ups' }]);
  });

  it('refuses a name of invisible characters or with a tab, and a coach note only blank', () => {
    expect(partErrors({ name: '\u200d' })).toEqual(['parts.0.name: wodForm.part.name.length']);
    expect(partErrors({ name: 'a\tb' })).toEqual(['parts.0.name: wodForm.part.name.characters']);
    expect(partErrors({ coach_note: ' \n\t ' })).toEqual([]);
    const sent = schema.parse({ ...valid, parts: [{ ...part, coach_note: ' \n\t ' }] }).parts;
    expect(sent).toEqual([{ description: 'Pull-ups' }]);
  });

  it('points a refusal at the part that has it, not the first', () => {
    const refused = { ...part, description: '' };
    expect(errors({ parts: [part, refused] })).toEqual([
      'parts.1.description: wodForm.description.required',
    ]);
  });

  it('takes 1 to 10 parts', () => {
    expect(errors({ parts: Array(10).fill(part) })).toEqual([]);
    expect(errors({ parts: Array(11).fill(part) })).toEqual(['parts: wodForm.parts.count']);
    expect(errors({ parts: [] })).toEqual(['parts: wodForm.parts.count']);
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
    expect(errors({ format: 'amrap', parts: [{ description: '' }] })).toEqual([
      'parts.0.description: wodForm.description.required',
      'duration_minutes: wodForm.duration.required',
    ]);
  });

  it('sends a part with its description only, whatever is left on it', () => {
    const leftovers = { cap_minutes: '10', duration_minutes: '5' };
    expect(schema.parse({ ...valid, parts: [{ ...part, ...leftovers }] }).parts).toEqual([part]);
  });
});

describe('wodInput', () => {
  const published = {
    day: '2026-12-03',
    title: null,
    description: 'Pour le temps',
    format: 'for_time',
    parts: [
      { id: 'part-1', description: 'Fran' },
      { id: 'part-2', description: 'Squats' },
    ],
  } as const;

  it('gives back the request of a published WOD, each part known by its id', () => {
    const { day, description, format, parts } = published;
    expect(schema.parse(wodInput(published))).toEqual({ day, description, format, parts });
    expect(wodInput({ ...published, title: 'Fran' }).title).toBe('Fran');
  });

  it('opens the name, kind and coach note of a part, none when null or unknown', () => {
    const [full, empty, unknown] = wodInput({
      ...published,
      parts: [
        { id: 'a', description: 'A', name: 'Puis', kind: 'metcon', coach_note: 'Vite' },
        { id: 'b', description: 'B', name: null, kind: null, coach_note: null },
        { id: 'c', description: 'C', kind: 'chipper' },
      ],
    }).parts;
    expect(full).toMatchObject({ name: 'Puis', kind: 'metcon', coach_note: 'Vite' });
    expect(empty).toMatchObject({ name: '', kind: null, coach_note: '' });
    expect(unknown).toMatchObject({ name: '', kind: null, coach_note: '' });
  });

  it('gives back the name, kind and coach note of a published part when sent again', () => {
    const parts = [
      { id: 'a', description: 'A', name: 'Puis', kind: 'strength_skill', coach_note: 'Vite\nbien' },
      { id: 'b', description: 'B' },
    ] as const;
    expect(schema.parse(wodInput({ ...published, parts })).parts).toEqual(parts);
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

  it('opens a WOD without a description, absent or null, and sends it back without', () => {
    const withoutDescription = { ...published, description: undefined };
    for (const wod of [withoutDescription, { ...published, description: null }]) {
      const input = wodInput(wod);
      expect(input.description).toBe('');
      expect(schema.parse(input)).not.toHaveProperty('description');
    }
  });

  it('gives back the entry of a request sent, to go back to it', () => {
    const sent = schema.parse({ ...valid, title: 'Fran', parts: [{ ...part, id: 'part-1' }] });
    expect(schema.parse(wodInput(sent))).toEqual(sent);
    const untitled = schema.parse({ ...valid, description: '' });
    expect(untitled).not.toHaveProperty('title');
    expect(untitled).not.toHaveProperty('description');
    expect(schema.parse(wodInput(untitled))).toEqual(untitled);
  });
});

describe('creatorWod', () => {
  it('leaves the ids to a change, a part added without one, and sends a creation without', () => {
    const wod = schema.parse({
      ...valid,
      // A published part moved after a new one.
      parts: [part, { id: 'part-1', description: 'Squats' }],
    });
    expect(wod.parts).toEqual([part, { id: 'part-1', description: 'Squats' }]);
    expect(creatorWod(wod)).toEqual({ ...wod, parts: [part, { description: 'Squats' }] });
    // The WOD given is not changed.
    expect(wod.parts[1]).toHaveProperty('id', 'part-1');
  });
});

describe('newWodInput', () => {
  it('starts on the day given with one empty part and no format, refused until chosen', () => {
    const entry = newWodInput('2026-12-02');
    expect(entry).toMatchObject({
      format: undefined,
      day: '2026-12-02',
      title: '',
      description: '',
    });
    expect(entry.parts).toHaveLength(1);
    expect(wodCreateSchema(() => ['2026-12-02']).safeParse(entry).success).toBe(false);
  });
});

it('shownFormat (Q-B): none before it is chosen, no invalid duration', () => {
  expect(shownFormat(newWodInput('2026-12-02'))).toBeNull();
  expect(shownFormat({ ...valid, format: 'amrap', duration_minutes: '0' })).toEqual({
    format: 'amrap',
  });
});
