import { describe, expect, it } from 'vitest';
import { formatMenWomen, isMaxReps, partHeading, summaryLead, wodSets } from './wodExercises';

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

describe('summaryLead', () => {
  it('leads with the changing reps, else the sets of a single part', () => {
    expect(summaryLead('for_time', { rounds: 3, reps_scheme: [21, 15, 9] }, true, false)).toEqual({
      kind: 'scheme',
      scheme: [21, 15, 9],
    });
    expect(summaryLead('for_time', { rounds: 5 }, true, false)).toEqual({
      kind: 'rounds',
      count: 5,
    });
    expect(summaryLead('amrap', {}, true, false)).toBeUndefined();
    expect(summaryLead('for_time', { rounds: 1 }, true, false)).toBeUndefined();
  });

  it('leads a part among several with its heading, but « once »', () => {
    expect(summaryLead('for_time', {}, false, true)).toBeUndefined();
    expect(summaryLead('for_time', { rounds: 3 }, true, true)).toEqual({
      kind: 'rounds',
      count: 3,
    });
    expect(summaryLead('amrap', {}, true, true)).toEqual({ kind: 'untilEnd' });
  });

  it('leads with the reps scheme before any heading, among several parts too', () => {
    expect(summaryLead('for_time', { reps_scheme: [21, 15, 9] }, false, true)).toEqual({
      kind: 'scheme',
      scheme: [21, 15, 9],
    });
    expect(summaryLead('amrap', { reps_scheme: [10, 5] }, true, true)).toEqual({
      kind: 'scheme',
      scheme: [10, 5],
    });
  });
});
