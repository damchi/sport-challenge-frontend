import { renderHook } from '@testing-library/react';
import i18n from 'i18next';
import type { ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it } from 'vitest';
import type { WOD } from '../../../api/hooks/useChallenges';
import { useWodSummary } from './useWodSummary';

const wrapper = ({ children }: { children: ReactNode }) => (
  <I18nextProvider i18n={i18n}>{children}</I18nextProvider>
);

/** The one-line summary of a WOD, its non-breaking spaces (« 1 000 », « séries : ») as plain ones. */
function summaryOf(wod: Partial<Pick<WOD, 'format' | 'parts'>>) {
  const { result } = renderHook(() => useWodSummary(), { wrapper });
  return result.current(wod).replace(/[\u00a0\u202f]/g, ' ');
}

const reps = (code: string, men: number) => ({ code, unit: 'reps' as const, quantity: { men } });

describe('useWodSummary (SC-WEB-456)', () => {
  afterEach(() => i18n.changeLanguage('fr'));

  it('sums up a For Time in sets', () => {
    const parts = [
      {
        rounds: 5,
        exercises: [reps('double_under', 60), reps('toes_to_bar', 20), reps('box_jump', 10)],
      },
    ];
    expect(summaryOf({ format: 'for_time', parts })).toBe(
      '5 séries : 60 Double unders, 20 Toes-to-bar, 10 Box jumps',
    );
  });

  it('sums up parts one after the other', () => {
    const parts = [
      { exercises: [{ code: 'run', unit: 'meters' as const, quantity: { men: 1000 } }] },
      { rounds: 3, exercises: [reps('thruster', 15), reps('toes_to_bar', 12)] },
    ];
    expect(summaryOf({ format: 'for_time', parts })).toBe(
      '1 000 m Run, puis 3 séries : 15 Thrusters, 12 Toes-to-bar',
    );
  });

  it('sums up reps that change at each set', () => {
    const parts = [
      {
        rounds: 3,
        reps_scheme: [21, 15, 9],
        exercises: [
          { code: 'thruster', unit: 'reps' as const },
          { code: 'strict_pull_up', unit: 'reps' as const },
        ],
      },
    ];
    expect(summaryOf({ format: 'for_time', parts })).toBe(
      '21-15-9 reps : Thrusters, Strict pull-ups',
    );
  });

  it('sums up a Max by its exercise and its sets', () => {
    const parts = [{ rounds: 4, exercises: [reps('shoulder_press', 8)] }];
    expect(summaryOf({ format: 'max', parts })).toBe('Shoulder press, 4 séries de 8 reps');
    const once = [{ exercises: [{ code: 'shoulder_press', unit: 'reps' as const }] }];
    expect(summaryOf({ format: 'max', parts: once })).toBe('Shoulder press');
  });

  it('sums up an AMRAP, Max reps and its last part', () => {
    expect(
      summaryOf({
        format: 'amrap',
        parts: [{ exercises: [reps('thruster', 5), { name: 'Burpees', unit: 'reps' }] }],
      }),
    ).toBe('5 Thrusters, Burpees');
    expect(
      summaryOf({
        format: 'amrap',
        parts: [{ exercises: [{ code: 'bar_muscle_up', unit: 'reps' }] }],
      }),
    ).toBe('Max reps Bar muscle-ups');
    const parts = [
      { exercises: [{ code: 'run', unit: 'meters' as const, quantity: { men: 400 } }] },
      { exercises: [reps('row', 10)] },
    ];
    expect(summaryOf({ format: 'amrap', parts })).toBe(
      "400 m Run, puis tours jusqu'à la fin : 10 Row",
    );
  });

  it('is empty without exercises, in English too', async () => {
    expect(summaryOf({ format: 'for_time', parts: [] })).toBe('');
    expect(summaryOf({ format: 'max' })).toBe('');
    await i18n.changeLanguage('en');
    const parts = [
      {
        exercises: [
          { code: 'air_bike', unit: 'calories' as const, quantity: { men: 12, women: 10 } },
        ],
      },
      { rounds: 2, exercises: [reps('box_jump', 10)] },
    ];
    expect(summaryOf({ format: 'for_time', parts })).toBe(
      '12/10 cal Air bike, then 2 rounds: 10 Box jumps',
    );
  });

  it('shows quantities, never loads, heights nor the scaled version', () => {
    const parts = [
      {
        rounds: 3,
        exercises: [
          {
            ...reps('back_squat', 10),
            load: { men: 135, women: 95, unit: 'lbs' as const },
            scaled: { code: 'row', quantity: { men: 5 } },
          },
          { ...reps('box_jump', 10), height: { men: 30, women: 24, unit: 'in' as const } },
        ],
      },
    ];
    const text = summaryOf({ format: 'for_time', parts });
    expect(text).toBe('3 séries : 10 Back squats, 10 Box jumps');
    expect(text).not.toMatch(/135|95|30|24|lbs|Row/);
  });
});
