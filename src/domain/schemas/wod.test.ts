import { creatorWod, newWodInput, wodCreateSchema, wodInput } from './wod';

const schema = wodCreateSchema(() => ['2026-12-02', '2026-12-03']);
const part = { description: 'Pull-ups' };
const valid = {
  format: 'for_time',
  day: '2026-12-03',
  title: '',
  description: '21-15-9',
  parts: [part],
  duration_minutes: '',
  duration_seconds: '',
};
// The settings sent for a WOD of `format`, from those typed.
const request = (format: string, typed: Record<string, unknown> = {}) => {
  const { duration_seconds } = schema.parse({ ...valid, format, ...typed });
  return duration_seconds === undefined ? {} : { duration_seconds };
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
    const required = 'description: wodForm.description.required';
    expect(errors({ description: ' \n' })).toEqual([required]);
    expect(partErrors({ description: '' })).toEqual([`parts.0.${required}`]);
    expect(partErrors({ description: 'a'.repeat(2001) })).toEqual([
      'parts.0.description: challengeCreate.fields.description.length',
    ]);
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
    for (const format of ['for_time', 'emom', 'tabata']) expect(errors({ format })).toEqual([]);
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

  it('neither checks nor sends the time given of another format', () => {
    const leftover = { duration_minutes: 'x', duration_seconds: '99' };
    expect(errors({ format: 'for_time', ...leftover })).toEqual([]);
    expect(request('for_time', leftover)).toEqual({});
  });

  it('gives the error of the time given with those of the other fields', () => {
    expect(errors({ format: 'amrap', description: '' })).toEqual([
      'description: wodForm.description.required',
      'duration_minutes: wodForm.duration.required',
    ]);
  });

  it('sends a part with its description only, whatever is left on it', () => {
    const leftovers = { score_type: 'time', cap_minutes: '10', load_unit: 'kg' };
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

  it('opens the time given of an AMRAP, and sends it back', () => {
    const amrap = wodInput({ ...published, format: 'amrap', duration_seconds: 1230 });
    expect(amrap).toMatchObject({ duration_minutes: '20', duration_seconds: '30' });
    expect(schema.parse(amrap)).toMatchObject({ format: 'amrap', duration_seconds: 1230 });
    const whole = wodInput({ ...published, format: 'amrap', duration_seconds: 600 });
    expect(whole).toMatchObject({ duration_minutes: '10', duration_seconds: '' });
  });

  it('opens a WOD without a format or a description with neither', () => {
    const input = wodInput({ ...published, format: null, description: null });
    expect(input.format).toBeUndefined();
    expect(input.description).toBe('');
  });

  it('gives back the entry of a request sent, to go back to it', () => {
    const sent = schema.parse({ ...valid, title: 'Fran', parts: [{ ...part, id: 'part-1' }] });
    expect(schema.parse(wodInput(sent))).toEqual(sent);
    const untitled = schema.parse(valid);
    expect(untitled).not.toHaveProperty('title');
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
