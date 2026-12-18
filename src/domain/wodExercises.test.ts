import { describe, expect, it } from 'vitest';
import { formatMenWomen, isMaxReps, partHeading, wodSets } from './wodExercises';

describe('formatMenWomen', () => {
  it.each([
    [{ men: 135, women: 95 }, 'fr', '135/95'],
    [{ men: 20, women: 20 }, 'fr', '20'],
    [{ men: 22.5 }, 'fr', '22,5'],
    [{ men: 22.5 }, 'en', '22.5'],
    [{ men: 10000 }, 'en', '10,000'],
  ])('writes %o in %s as %s', (value, locale, text) => {
    expect(formatMenWomen(value, locale)).toBe(text);
  });
});

describe('partHeading', () => {
  it('says once, its sets, or rounds until the end for the last part of an AMRAP', () => {
    expect(partHeading('for_time', undefined, false)).toEqual({ kind: 'once' });
    expect(partHeading('for_time', 3, true)).toEqual({ kind: 'rounds', count: 3 });
    expect(partHeading('amrap', 2, false)).toEqual({ kind: 'rounds', count: 2 });
    expect(partHeading('amrap', undefined, true)).toEqual({ kind: 'untilEnd' });
  });

  it('repeats the last part of an AMRAP even when it carries rounds', () => {
    expect(partHeading('amrap', 3, true)).toEqual({ kind: 'untilEnd' });
    expect(partHeading('amrap', 1, true)).toEqual({ kind: 'untilEnd' });
  });

  it.each([undefined, 1])('says once for rounds %s of a part that is not repeating', (rounds) => {
    expect(partHeading('for_time', rounds, true)).toEqual({ kind: 'once' });
    expect(partHeading('amrap', rounds, false)).toEqual({ kind: 'once' });
  });
});

describe('isMaxReps', () => {
  const alone = { quantity: undefined };
  it('counts the reps of an AMRAP of one exercise without quantity only', () => {
    expect(isMaxReps('amrap', [alone])).toBe(true);
    expect(isMaxReps('amrap', [{ quantity: { men: 10 } }])).toBe(false);
    expect(isMaxReps('amrap', [alone, alone])).toBe(false);
    expect(isMaxReps('for_time', [alone])).toBe(false);
    expect(isMaxReps('amrap', [])).toBe(false);
  });
});

describe('wodSets', () => {
  const eight = { quantity: { men: 8 } };
  it('says the sets of a single part, and a Max its reps even in one set', () => {
    expect(wodSets('for_time', [{ rounds: 5, exercises: [eight] }])).toEqual({ count: 5 });
    expect(wodSets('max', [{ rounds: 4, exercises: [eight] }])).toEqual({
      count: 4,
      reps: { men: 8 },
    });
    expect(wodSets('max', [{ exercises: [eight] }])).toEqual({ count: 1, reps: { men: 8 } });
  });

  it('says nothing for one set, no part, or several parts', () => {
    expect(wodSets('for_time', [{ exercises: [eight] }])).toBeUndefined();
    expect(wodSets('max', [{ exercises: [{}] }])).toBeUndefined();
    expect(wodSets('for_time', [])).toBeUndefined();
    const part = { rounds: 3, exercises: [eight] };
    expect(wodSets('for_time', [part, part])).toBeUndefined();
  });
});
