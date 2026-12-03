import i18n from 'i18next';
import { loadLanguage } from '../../i18n';
import { spokenWodScoreValue, wodScoreValue } from './wodScoreValue';

const nothing = {
  time_seconds: null,
  rounds: null,
  reps: null,
  calories: null,
  load: null,
  height_distance_meters: null,
};
const time = { score_type: 'time', load_unit: null } as const;
const reps = { score_type: 'reps', load_unit: null } as const;
const roundsReps = { score_type: 'rounds_reps', load_unit: null } as const;
const calories = { score_type: 'calories', load_unit: null } as const;
const kilos = { score_type: 'load', load_unit: 'kg' } as const;
const pounds = { score_type: 'load', load_unit: 'lbs' } as const;
const heightDistance = { score_type: 'height_distance', load_unit: null } as const;

// Intl separates a number from its unit by a no-break space.
const plain = (text: string) => text.replace(/\s/gu, ' ');

describe('wodScoreValue', () => {
  beforeAll(() => Promise.all([loadLanguage('fr'), loadLanguage('en')]));

  it.each([
    [time, { time_seconds: 702 }, '11:42', '11:42'],
    [time, { time_seconds: 3900 }, '1:05:00', '1:05:00'],
    [time, { reps: 92 }, 'Cap · 92 reps', 'Cap · 92 reps'],
    [roundsReps, { rounds: 6, reps: 14 }, '6 rounds + 14 reps', '6 rounds + 14 reps'],
    [roundsReps, { rounds: 1, reps: 0 }, '1 round + 0 rep', '1 round + 0 reps'],
    [reps, { reps: 124 }, '124 reps', '124 reps'],
    [reps, { reps: 1 }, '1 rep', '1 rep'],
    [reps, { reps: 10_000 }, '10 000 reps', '10,000 reps'],
    [calories, { calories: 68 }, '68 cal', '68 cal'],
    [kilos, { load: 52.5 }, '52,5 kg', '52.5 kg'],
    [kilos, { load: 60.125 }, '60,125 kg', '60.125 kg'],
    [pounds, { load: 135 }, '135 lb', '135 lb'],
    [{ ...kilos, load_unit: null }, { load: 60 }, '60', '60'],
    [roundsReps, { rounds: 0, reps: 5 }, '0 round + 5 reps', '0 rounds + 5 reps'],
    [kilos, { load: 0.001 }, '0,001 kg', '0.001 kg'],
    [pounds, { load: 1102.31 }, '1 102,31 lb', '1,102.31 lb'],
    [heightDistance, { height_distance_meters: 0.76 }, '0,76 m', '0.76 m'],
  ])('writes %o %o as %j, %j in English', (part, values, french, english) => {
    const score = { ...nothing, ...values };
    expect(plain(wodScoreValue(part, score, i18n.getFixedT('fr'), 'fr'))).toBe(french);
    expect(plain(wodScoreValue(part, score, i18n.getFixedT('en'), 'en'))).toBe(english);
  });

  it('keeps a number and its unit on one line', () => {
    const score = { ...nothing, rounds: 6, reps: 14 };
    expect(wodScoreValue(roundsReps, score, i18n.getFixedT('fr'), 'fr')).toBe(
      '6\u00a0rounds + 14\u00a0reps',
    );
  });
});

describe('spokenWodScoreValue', () => {
  beforeAll(() => Promise.all([loadLanguage('fr'), loadLanguage('en')]));

  it.each([
    [time, { time_seconds: 1 }, '1 seconde', '1 second'],
    [time, { time_seconds: 60 }, '1 minute', '1 minute'],
    [time, { time_seconds: 3600 }, '1 heure', '1 hour'],
    [time, { time_seconds: 3605 }, '1 heure 5 secondes', '1 hour 5 seconds'],
    [time, { time_seconds: 0 }, '0 seconde', '0 seconds'],
    [time, { reps: 1 }, 'Cap atteint, 1 rep', 'Time cap reached, 1 rep'],
    [roundsReps, { rounds: 6, reps: 14 }, undefined, undefined],
    [reps, { reps: 124 }, undefined, undefined],
  ])('reads %o %o as %j, %j in English', (part, values, french, english) => {
    const score = { ...nothing, ...values };
    // Spaces made plain, undefined kept: the value is then read as written.
    const spoken = (language: string) => {
      const value = spokenWodScoreValue(part, score, i18n.getFixedT(language));
      return value && plain(value);
    };
    expect(spoken('fr')).toBe(french);
    expect(spoken('en')).toBe(english);
  });
});
