import { describe, expect, it } from 'vitest';
import {
  differsByDivision,
  exerciseAt,
  formatMenWomen,
  forTimeReps,
  hiddenEmptied,
  isMaxReps,
  isScaledMaxReps,
  partHeading,
  roundReps,
  scaledAsks,
  scaledRefusesUnit,
  summaryLead,
  wodSets,
} from './wodExercises';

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

describe('scaledAsks', () => {
  const asks = { load: false, height: false };
  const takesLoad = { takes_load: true, takes_height: false };

  it.each([
    ['nothing without a scaled version, but what is shown', undefined, undefined, true, true],
    ['what the same exercise shows', { asks }, undefined, true, true],
    ['nothing the same exercise does not show', { asks }, undefined, false, false],
    ['what the other exercise takes', { code: 'thruster', asks }, takesLoad, false, true],
    ['nothing of another one not listed', { name: 'Sled', asks }, undefined, true, false],
    [
      'the value it came with',
      { name: 'Sled', asks: { ...asks, load: true } },
      undefined,
      false,
      true,
    ],
  ])('asks for a load: %s', (_, scaled, replacing, shown, expected) => {
    expect(scaledAsks('load', scaled, replacing, shown)).toBe(expected);
  });

  it('reads the height apart from the load', () => {
    expect(scaledAsks('height', { code: 'thruster', asks }, takesLoad, true)).toBe(false);
  });
});

describe('scaledRefusesUnit', () => {
  it.each([
    ['another base exercise without the unit', { code: 'run' }, ['meters'], true],
    ['another base exercise with it', { code: 'run' }, ['meters', 'reps'], false],
    ['a base exercise not listed', { code: 'run' }, undefined, true],
    ['the same exercise', {}, undefined, false],
    ['an exercise of the user', { name: 'Sled' }, undefined, false],
    ['no scaled version', undefined, undefined, false],
  ])('%s: %o, %o', (_, scaled, units, expected) => {
    expect(scaledRefusesUnit(scaled, units, 'reps')).toBe(expected);
  });
});

describe('hiddenEmptied', () => {
  const typed = {
    code: 'thruster',
    quantity: { men: '15', women: '' },
    load: { men: '95', women: '65' },
    height: { men: '24', women: '20' },
    asks: { load: false, height: false },
  };
  const empty = { men: '', women: '' };

  it('empties the load and the height no longer shown, and nothing else', () => {
    const shown = { load: true, height: false };
    expect(hiddenEmptied(typed, shown)).toEqual({ ...typed, height: empty });
    expect(hiddenEmptied(typed, { load: false, height: true })).toEqual({ ...typed, load: empty });
  });

  it('keeps a value the version came with, always shown', () => {
    const came = { ...typed, asks: { load: true, height: false } };
    const shown = { load: false, height: false };
    expect(hiddenEmptied(came, shown)).toEqual({ ...came, height: empty });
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

describe('isScaledMaxReps', () => {
  it('counts Max reps in Scaled unless the scaled version gives a quantity', () => {
    const alone: { quantity?: { men: number }; scaled: object } = { scaled: {} };
    expect(isScaledMaxReps('amrap', [alone], alone)).toBe(true);
    const counted: { quantity?: { men: number }; scaled: { quantity: { men: number } } } = {
      scaled: { quantity: { men: 20 } },
    };
    expect(isScaledMaxReps('amrap', [counted], counted)).toBe(false);
    expect(isScaledMaxReps('for_time', [alone], alone)).toBe(false);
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

describe('exerciseAt (Q-AD, Q-AE, SC-WEB-470)', () => {
  type Exercise = Parameters<typeof exerciseAt>[0] & { code: string; unit: string };
  const boxJumps: Exercise = {
    code: 'box_jump',
    unit: 'reps',
    quantity: { men: 10 },
    height: { men: 24, women: 20, unit: 'in' },
    scaled: { quantity: { men: 8, women: 6 }, height: { men: 20, women: 16, unit: 'in' } },
  };
  const values = ({ quantity, load, height }: Exercise) => ({
    quantity: quantity && formatMenWomen(quantity, 'en'),
    load: load && formatMenWomen(load, 'en'),
    height: height && formatMenWomen(height, 'en'),
  });

  it('takes the scaled version in Scaled, its own in Rx, the scaled one dropped', () => {
    expect(values(exerciseAt(boxJumps, 'rx', null))).toEqual({
      quantity: '10',
      load: undefined,
      height: '24/20',
    });
    expect(values(exerciseAt(boxJumps, 'scaled', null))).toMatchObject({
      quantity: '8/6',
      height: '20/16',
    });
    expect(exerciseAt(boxJumps, 'scaled', null).scaled).toBeUndefined();
  });

  it("keeps a division's values, a woman the men's when hers is not given", () => {
    expect(values(exerciseAt(boxJumps, 'rx', 'women'))).toMatchObject({
      quantity: '10',
      height: '20',
    });
    expect(values(exerciseAt(boxJumps, 'rx', 'men'))).toMatchObject({
      quantity: '10',
      height: '24',
    });
    expect(values(exerciseAt(boxJumps, 'scaled', 'women'))).toMatchObject({
      quantity: '6',
      height: '16',
    });
    expect(exerciseAt(boxJumps, 'rx', 'women').height?.unit).toBe('in');
    // A scaled quantity for all replaces the women's own too.
    const wallBalls: Exercise = {
      code: 'wall_ball',
      unit: 'reps',
      quantity: { men: 10, women: 8 },
      scaled: { quantity: { men: 6 } },
    };
    expect(values(exerciseAt(wallBalls, 'scaled', 'women')).quantity).toBe('6');
    expect(values(exerciseAt(wallBalls, 'rx', 'women')).quantity).toBe('8');
  });

  it('replaces the exercise and its measure by those of its scaled version', () => {
    const pullUps: Exercise = {
      code: 'pull_up',
      unit: 'reps',
      quantity: { men: 20 },
      load: { men: 20, women: 10, unit: 'lbs' },
      scaled: { code: 'ring_row', height: { men: 30, unit: 'in' } },
    };
    const scaled = exerciseAt(pullUps, 'scaled', 'men');
    expect(scaled).toMatchObject({ code: 'ring_row', quantity: { men: 20 } });
    expect(scaled.load).toBeUndefined();
    expect(scaled.height).toMatchObject({ men: 30, unit: 'in' });
    // Without a scaled version, the same in both.
    const burpees = { code: 'burpee', unit: 'reps', quantity: { men: 15, women: 12 } };
    expect(exerciseAt(burpees, 'scaled', 'women')).toEqual(exerciseAt(burpees, 'rx', 'women'));
  });
});

describe('differsByDivision (SC-WEB-470)', () => {
  it('tells a value whose women differ from the men', () => {
    const part = (quantity: { men: number; women?: number }) => ({ exercises: [{ quantity }] });
    expect(differsByDivision([part({ men: 15 })])).toBe(false);
    expect(differsByDivision([part({ men: 15, women: 15 })])).toBe(false);
    expect(differsByDivision([part({ men: 15 }), part({ men: 15, women: 12 })])).toBe(true);
    expect(
      differsByDivision([{ exercises: [{ height: { men: 24, women: 20, unit: 'in' } }] }]),
    ).toBe(true);
  });
});

describe('roundReps and forTimeReps (SC-WEB-472)', () => {
  // The AMRAP of Tuesday: 8/6 ring rows, 8 dumbbell bench press, 10 cal air bike.
  const tuesday = [
    { name: 'Ring rows', unit: 'reps', quantity: { men: 8, women: 6 } },
    { code: 'dumbbell_bench_press', unit: 'reps', quantity: { men: 8 } },
    { code: 'air_bike', unit: 'calories', quantity: { men: 10 } },
  ];
  const run = { code: 'run', unit: 'meters', quantity: { men: 1000 } };

  it('counts the reps of a round, calories as reps, by division', () => {
    expect(roundReps(tuesday)).toEqual({ men: 26, women: 24 });
    const round = (division: 'men' | 'women') =>
      roundReps(tuesday.map((exercise) => exerciseAt(exercise, 'rx', division)));
    expect(round('men')).toEqual({ men: 26, women: 26 });
    expect(round('women')).toEqual({ men: 24, women: 24 });
  });

  it('gives no total with metres or a quantity missing', () => {
    expect(roundReps([...tuesday, run])).toBeUndefined();
    expect(roundReps([{ unit: 'reps' }])).toBeUndefined();
    expect(roundReps([])).toBeUndefined();
    expect(forTimeReps([{ exercises: [run] }, { rounds: 3, exercises: tuesday }])).toBeUndefined();
  });

  it('counts the sets of every part of a For Time, and the reps that change', () => {
    expect(forTimeReps([{ rounds: 2, exercises: tuesday }, { exercises: tuesday }])).toEqual({
      men: 78,
      women: 72,
    });
    const fran = { rounds: 3, reps_scheme: [21, 15, 9], exercises: tuesday.slice(0, 2) };
    expect(forTimeReps([fran])).toEqual({ men: 90, women: 90 });
    expect(forTimeReps([])).toBeUndefined();
  });
});
