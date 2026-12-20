import i18n from 'i18next';
import { loadLanguage } from '../../i18n';
import { wodResultValue, type WodResult } from './wodResultValue';

type Values = Pick<
  WodResult,
  'scoring' | 'variant' | 'time_seconds' | 'rounds' | 'reps' | 'max_value' | 'max_unit'
> & { set_times?: WodResult['set_times'] };

const nothing = {
  variant: null,
  time_seconds: null,
  rounds: null,
  reps: null,
  max_value: null,
  max_unit: null,
};
const forTime: Values = { ...nothing, scoring: 'time' };
const amrap: Values = { ...nothing, scoring: 'rounds_reps' };
const emom = (variant: Values['variant']): Values => ({
  ...nothing,
  scoring: variant === 'max_reps' ? 'reps' : variant === 'death_by' ? 'rounds_reps' : 'time',
  variant,
});
const tabata = (variant: Values['variant']): Values => ({ ...nothing, scoring: 'reps', variant });
const max = (max_value: number, max_unit: Values['max_unit']): Values => ({
  ...nothing,
  scoring: 'max',
  max_value,
  max_unit,
});

const setTimes = (set_times: (number | null)[]): Values => ({
  ...nothing,
  scoring: 'set_times',
  set_times,
});

// Intl and the texts separate a number from its unit by a no-break space.
const plain = (text: string | undefined) => text?.replace(/\s/gu, ' ');

describe('wodResultValue', () => {
  beforeAll(() => Promise.all([loadLanguage('fr'), loadLanguage('en')]));

  it.each<[Values, string, string]>([
    [{ ...forTime, time_seconds: 761 }, '12:41', '12:41'],
    [{ ...forTime, time_seconds: 3900 }, '1:05:00', '1:05:00'],
    [{ ...forTime, reps: 143 }, 'Pas fini · 143 reps', 'Not finished · 143 reps'],
    [{ ...amrap, rounds: 5, reps: 25 }, '5 + 25', '5 + 25'],
    [{ ...amrap, rounds: 1_200, reps: 0 }, '1 200 + 0', '1,200 + 0'],
    // No round done: an AMRAP at the max of reps, « Bar muscle-ups » (SC-WEB-472).
    [{ ...amrap, rounds: 0, reps: 37 }, '37 reps', '37 reps'],
    [{ ...emom('death_by'), rounds: 9, reps: 4 }, '9 min + 4 reps', '9 min + 4 reps'],
    [{ ...emom('max_reps'), reps: 86 }, '86 reps', '86 reps'],
    [{ ...emom('cumulative_time'), time_seconds: 192 }, '3:12 de travail', '3:12 of work'],
    [{ ...tabata('total'), reps: 86 }, '86 reps', '86 reps'],
    [{ ...tabata('lowest_interval'), reps: 1 }, '1 rep', '1 rep'],
    [max(112.5, 'kg'), '112,5 kg', '112.5 kg'],
    [max(1000, 'lbs'), '1 000 lbs', '1,000 lbs'],
    [max(75, 'cm'), '75 cm', '75 cm'],
    [max(75, null), '', ''],
    [{ ...max(75, 'kg'), max_value: null }, '', ''],
    // A time per set (SC-WEB-473): all finished, some, none; without them, nothing.
    [setTimes([122, 146, 165, 180, 155]), '12:48', '12:48'],
    [setTimes([122, 146, 165, null, null]), '3 séries sur 5 · 7:13', '3 of 5 sets · 7:13'],
    [setTimes([null, null]), '0 série sur 2', '0 of 2 sets'],
    [{ ...nothing, scoring: 'set_times' }, '', ''],
  ])('writes %j as "%s" in French, "%s" in English', (result, french, english) => {
    expect(plain(wodResultValue(result, i18n.getFixedT('fr')).written)).toBe(french);
    expect(plain(wodResultValue(result, i18n.getFixedT('en')).written)).toBe(english);
  });

  it.each<[Values, string | undefined]>([
    [{ ...forTime, time_seconds: 761 }, '12 minutes 41 secondes'],
    [{ ...forTime, reps: 143 }, 'Pas fini au cap, 143 reps'],
    [{ ...amrap, rounds: 5, reps: 25 }, '5 tours et 25 reps'],
    [{ ...emom('death_by'), rounds: 1, reps: 0 }, '1 minute et 0 rep'],
    [{ ...emom('cumulative_time'), time_seconds: 192 }, '3 minutes 12 secondes de travail'],
    [{ ...tabata('total'), reps: 86 }, undefined],
    [setTimes([122, 146, 165, 180, 155]), '12 minutes 48 secondes'],
    [setTimes([122, 146, 165, null, null]), '3 séries finies sur 5, 7 minutes 13 secondes'],
    [setTimes([null]), '0 série finie sur 1'],
  ])('reads %j out as "%s"', (result, spoken) => {
    expect(plain(wodResultValue(result, i18n.getFixedT('fr')).spoken)).toBe(spoken);
  });
});
