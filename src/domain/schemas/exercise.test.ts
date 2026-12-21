import { describe, expect, it } from 'vitest';
import { exerciseCreateSchema } from './exercise';

const refusal = (name: string) =>
  exerciseCreateSchema.safeParse({ name, unit: 'reps', measure: 'none' }).error?.issues[0]?.message;

describe('exerciseCreateSchema (Q-AC, SC-WEB-460)', () => {
  it('sends the name cleaned as the server keeps it, and a load or a height, never both', () => {
    expect(
      exerciseCreateSchema.parse({ name: '  Wall   balls ', unit: 'reps', measure: 'load' }),
    ).toEqual({ name: 'Wall balls', unit: 'reps', takes_load: true, takes_height: false });
    expect(
      exerciseCreateSchema.parse({ name: 'Sled push', unit: 'meters', measure: 'height' }),
    ).toMatchObject({ takes_load: false, takes_height: true });
    expect(
      exerciseCreateSchema.parse({ name: 'Burpees', unit: 'calories', measure: 'none' }),
    ).toMatchObject({ takes_load: false, takes_height: false });
  });

  it('takes 2 to 60 characters, counted once cleaned, 2 of them visible', () => {
    expect(refusal('Ab')).toBeUndefined();
    expect(refusal('é'.repeat(60))).toBeUndefined();
    expect(refusal(' A ')).toBe('exerciseCreate.name.length');
    expect(refusal('A‍')).toBe('exerciseCreate.name.length');
    expect(refusal('a'.repeat(61))).toBe('exerciseCreate.name.length');
    // Spaces made one count once.
    expect(refusal(`${'a'.repeat(30)}     ${'a'.repeat(29)}`)).toBeUndefined();
  });

  it('refuses a hidden character', () => {
    expect(refusal('Wall\u0000balls')).toBe('exerciseCreate.name.characters');
    expect(refusal('Wall⁠balls')).toBe('exerciseCreate.name.characters');
  });

  // rules.go CleanName: HasHidden runs on the name before cleaning, so a tab or
  // a line break inside the name is refused, not turned into a space.
  it.each([
    ['tab', 'Wall\tballs'],
    ['line feed', 'Wall\nballs'],
    ['carriage return', 'Wall\rballs'],
    ['line separator U+2028', 'Wall\u2028balls'],
    ['paragraph separator U+2029', 'Wall\u2029balls'],
    ['trailing line break', 'Wall balls\n'],
    ['byte order mark at the edge U+FEFF', '\uFEFFWall balls'],
    ['next line U+0085', 'Wall\u0085balls'],
  ])('refuses a %s in the name as the server does (hidden checked before cleaning)', (_, name) => {
    expect(refusal(name)).toBe('exerciseCreate.name.characters');
  });

  it('keeps what the server keeps: joiners, direction marks and non-breaking spaces made one', () => {
    expect(refusal('A\u200dB')).toBeUndefined();
    expect(refusal('A\u200eB')).toBeUndefined();
    expect(
      exerciseCreateSchema.parse({ name: 'A\u00a0\u3000 B', unit: 'reps', measure: 'none' }).name,
    ).toBe('A B');
  });

  it('counts 60 characters as code points, not UTF-16 units', () => {
    expect(refusal('😀'.repeat(60))).toBeUndefined();
    expect(refusal('😀'.repeat(61))).toBe('exerciseCreate.name.length');
  });
});
