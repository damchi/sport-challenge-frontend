import { creatorWod, newWodInput, wodCreateSchema, wodInput } from './wod';

const schema = wodCreateSchema(() => ['2026-12-02', '2026-12-03']);
const request = { description: 'Pull-ups', score_type: 'reps' };
const part = { ...request, cap_minutes: '', cap_seconds: '' };
const valid = { day: '2026-12-03', title: '', description: '21-15-9', parts: [part] };

// The errors of an entry, as "path: message".
function errors(input: Record<string, unknown>): string[] {
  const result = schema.safeParse({ ...valid, ...input });
  return (result.error?.issues ?? []).map(({ path, message }) => `${path.join('.')}: ${message}`);
}
const partErrors = (input: Record<string, unknown>) => errors({ parts: [{ ...part, ...input }] });
// The request of a part.
const partRequest = (input: Record<string, unknown>) =>
  schema.parse({ ...valid, parts: [{ ...part, ...input }] }).parts[0];

describe('wodCreateSchema', () => {
  it('gives the request, trimmed, without an empty title', () => {
    const wod = { day: '2026-12-03', description: '21-15-9', parts: [request] };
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

  it('asks for a score type of the contract', () => {
    expect(partErrors({ score_type: null })).toEqual([
      'parts.0.score_type: wodForm.scoreType.required',
    ]);
  });

  it.each(['rounds_reps', 'reps', 'calories', 'height_distance'])(
    'sends neither a cap nor a unit for %s',
    (score_type) => {
      const leftovers = { cap_minutes: 'x', cap_seconds: '99', load_unit: 'kg' };
      expect(partRequest({ score_type, ...leftovers })).toEqual({ ...request, score_type });
    },
  );

  it.each([
    ['', ' ', {}],
    ['20', '', { time_cap_seconds: 1200 }],
    ['', '1', { time_cap_seconds: 1 }],
    ['240', '0', { time_cap_seconds: 14400 }],
  ])('reads the time cap %j min %j s as %o, without a unit', (cap_minutes, cap_seconds, cap) => {
    const time = { score_type: 'time', cap_minutes, cap_seconds, load_unit: 'kg' };
    expect(partRequest(time)).toEqual({ ...request, score_type: 'time', ...cap });
  });

  it.each([
    ['0', '0'],
    ['240', '1'],
    ['241', ''],
    ['1', '60'],
    ['1,5', ''],
    ['-1', ''],
  ])('refuses the time cap %j min %j s', (cap_minutes, cap_seconds) => {
    expect(partErrors({ score_type: 'time', cap_minutes, cap_seconds })).toEqual([
      'parts.0.cap_minutes: wodForm.timeCap.range',
    ]);
  });

  it('asks for the unit of a load, sent without a cap', () => {
    const unit = 'parts.0.load_unit: wodForm.loadUnit.required';
    expect(partErrors({ score_type: 'load' })).toEqual([unit]);
    expect(partErrors({ score_type: 'load', load_unit: null })).toEqual([unit]);
    for (const load_unit of ['kg', 'lbs']) {
      const load = { score_type: 'load', load_unit };
      expect(partRequest({ ...load, cap_minutes: 'x' })).toEqual({ ...request, ...load });
    }
  });

  it('does not check a unit left from another score type', () => {
    expect(partErrors({ score_type: 'reps', load_unit: 'stone' })).toEqual([]);
    expect(partErrors({ score_type: 'load', load_unit: 'stone' })).not.toEqual([]);
  });

  it('gives the error of the cap or of the unit with that of the description', () => {
    const description = 'parts.0.description: wodForm.description.required';
    expect(partErrors({ description: '', score_type: 'load' })).toEqual([
      description,
      'parts.0.load_unit: wodForm.loadUnit.required',
    ]);
    expect(partErrors({ description: '', score_type: 'time', cap_seconds: '60' })).toEqual([
      description,
      'parts.0.cap_minutes: wodForm.timeCap.range',
    ]);
  });

  it('reads a time cap of seconds only', () => {
    expect(partRequest({ score_type: 'time', cap_seconds: '59' })).toMatchObject({
      time_cap_seconds: 59,
    });
  });
});

describe('wodInput', () => {
  it('gives back the request of a published WOD', () => {
    const request = {
      day: '2026-12-03',
      description: 'Pour le temps',
      parts: [
        { description: 'Fran', score_type: 'time', time_cap_seconds: 600 },
        { description: 'Cap 30 s', score_type: 'time', time_cap_seconds: 30 },
        { description: 'Max', score_type: 'load', load_unit: 'kg' },
        { description: 'AMRAP', score_type: 'reps' },
      ],
    } as const;
    const published = {
      ...request,
      title: null,
      parts: request.parts.map((part, index) => ({
        id: `part-${index + 1}`,
        time_cap_seconds: null,
        load_unit: null,
        ...part,
      })),
    };
    const input = wodInput(published);
    expect(input.parts.map((part) => [part.cap_minutes, part.cap_seconds])).toEqual([
      ['10', ''],
      ['', '30'],
      ['', ''],
      ['', ''],
    ]);
    // Each part known by its id, for a change.
    expect(wodCreateSchema(() => ['2026-12-03']).parse(input)).toEqual({
      ...request,
      parts: request.parts.map((part, index) => ({ id: `part-${index + 1}`, ...part })),
    });
    expect(wodInput({ ...published, title: 'Fran' }).title).toBe('Fran');
  });

  it('opens a part without a score type with none chosen', () => {
    const { parts } = wodInput({
      day: '2026-12-03',
      title: null,
      description: 'Typé',
      parts: [{ id: 'p', description: 'A', score_type: null }],
    });
    expect(parts[0]?.score_type).toBeUndefined();
  });

  it('gives back the entry of a request sent, to go back to it', () => {
    const sent = schema.parse({
      ...valid,
      title: 'Fran',
      parts: [{ ...part, id: 'part-1', score_type: 'time', cap_minutes: '10', cap_seconds: '5' }],
    });
    expect(schema.parse(wodInput(sent))).toEqual(sent);
  });

  it('round trip: a load part without cap, a part without id and a WOD without title', () => {
    const sent = schema.parse({
      ...valid,
      title: '',
      parts: [
        { ...part, score_type: 'load', load_unit: 'kg' },
        { ...part, score_type: 'time', cap_seconds: '30' },
      ],
    });
    expect(sent).not.toHaveProperty('title');
    expect(sent.parts[0]).not.toHaveProperty('time_cap_seconds');
    expect(sent.parts.every((sentPart) => !('id' in sentPart))).toBe(true);
    expect(schema.parse(wodInput(sent))).toEqual(sent);
  });

  it('splits the cap into minutes and seconds, up to 240 minutes', () => {
    const capped = (seconds: number) => ({
      day: '2026-12-03',
      title: null,
      description: 'Pour le temps',
      parts: [
        {
          id: 'part-1',
          description: 'Fran',
          score_type: 'time' as const,
          time_cap_seconds: seconds,
          load_unit: null,
        },
      ],
    });
    const { parts } = wodInput(capped(14400));
    expect([parts[0]?.cap_minutes, parts[0]?.cap_seconds]).toEqual(['240', '']);
    const mixed = wodInput(capped(605));
    expect([mixed.parts[0]?.cap_minutes, mixed.parts[0]?.cap_seconds]).toEqual(['10', '5']);
    expect(wodCreateSchema(() => ['2026-12-03']).parse(mixed).parts[0]).toMatchObject({
      time_cap_seconds: 605,
    });
  });
});

describe('creatorWod', () => {
  it('keeps the id of a part whose score type changed for a change, never for a creation', () => {
    const wod = schema.parse({
      ...valid,
      parts: [{ ...part, id: 'part-1', score_type: 'load', load_unit: 'kg' }],
    });
    expect(wod.parts[0]).toEqual({
      id: 'part-1',
      description: 'Pull-ups',
      score_type: 'load',
      load_unit: 'kg',
    });
    expect(creatorWod(wod).parts[0]).not.toHaveProperty('id');
  });

  it('keeps the cap and the unit of the parts, and does not change the WOD it is given', () => {
    const wod = schema.parse({
      ...valid,
      parts: [
        { ...part, id: 'part-1', score_type: 'time', cap_minutes: '10' },
        { ...part, id: 'part-2', score_type: 'load', load_unit: 'lbs' },
      ],
    });
    expect(creatorWod(wod).parts).toEqual([
      { description: 'Pull-ups', score_type: 'time', time_cap_seconds: 600 },
      { description: 'Pull-ups', score_type: 'load', load_unit: 'lbs' },
    ]);
    expect(wod.parts.map(({ id }) => id)).toEqual(['part-1', 'part-2']);
  });

  it('leaves the ids to a change, a part added without one, and sends a creation without', () => {
    const wod = schema.parse({
      ...valid,
      // A published part moved after a new one.
      parts: [part, { id: 'part-1', ...part, description: 'Squats' }],
    });
    expect(wod.parts).toEqual([request, { id: 'part-1', ...request, description: 'Squats' }]);
    expect(wod.parts[0]).not.toHaveProperty('id');
    expect(creatorWod(wod)).toEqual({
      ...wod,
      parts: [request, { ...request, description: 'Squats' }],
    });
    expect(creatorWod(wod).parts[1]).not.toHaveProperty('id');
  });
});

describe('newWodInput', () => {
  it('starts on the day given with one empty part, refused until it is written', () => {
    const entry = newWodInput('2026-12-02');
    expect(entry).toMatchObject({ day: '2026-12-02', title: '', description: '' });
    expect(entry.parts).toHaveLength(1);
    expect(wodCreateSchema(() => ['2026-12-02']).safeParse(entry).success).toBe(false);
  });
});
