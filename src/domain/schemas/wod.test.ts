import { wodCreateSchema } from './wod';

const schema = wodCreateSchema(() => ['2026-12-02', '2026-12-03']);
const part = { description: 'Pull-ups', score_type: 'reps' };
const valid = { day: '2026-12-03', title: '', description: '21-15-9', parts: [part] };

// The errors of an entry, as "path: message".
function errors(input: Record<string, unknown>): string[] {
  const result = schema.safeParse({ ...valid, ...input });
  return (result.error?.issues ?? []).map(({ path, message }) => `${path.join('.')}: ${message}`);
}
const partErrors = (input: Record<string, unknown>) => errors({ parts: [{ ...part, ...input }] });

describe('wodCreateSchema', () => {
  it('gives the request, trimmed, without an empty title', () => {
    const request = { day: '2026-12-03', description: '21-15-9' };
    expect(schema.parse(valid)).toEqual({ ...request, parts: [part] });
    expect(schema.parse({ ...valid, title: '  ' })).toEqual({ ...request, parts: [part] });
    expect(schema.parse({ ...valid, title: ' Fran ', description: ' 21-15-9\n' })).toEqual({
      ...request,
      title: 'Fran',
      parts: [part],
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
    expect(errors({ title: 'a\nb' })).toEqual(['title: challengeCreate.fields.title.characters']);
    const required = 'description: wodForm.description.required';
    expect(errors({ description: ' \n' })).toEqual([required]);
    expect(partErrors({ description: '' })).toEqual([`parts.0.${required}`]);
    expect(partErrors({ description: 'a'.repeat(2001) })).toEqual([
      'parts.0.description: challengeCreate.fields.description.length',
    ]);
  });

  it('takes 1 to 10 parts', () => {
    expect(errors({ parts: Array(10).fill(part) })).toEqual([]);
    expect(errors({ parts: Array(11).fill(part) })).toEqual(['parts: wodForm.parts.count']);
    expect(errors({ parts: [] })).toEqual(['parts: wodForm.parts.count']);
  });

  it('asks for a score type of the contract', () => {
    for (const score_type of ['time', 'rounds_reps', 'calories', 'height_distance']) {
      expect(partErrors({ score_type })).toEqual([]);
    }
    expect(partErrors({ score_type: 'load' })).toHaveLength(1); // SC-WEB-188
    expect(partErrors({ score_type: null })).toEqual([
      'parts.0.score_type: wodForm.scoreType.required',
    ]);
  });
});
