import { cleanup, render, screen, waitFor } from '@testing-library/react';
import i18n from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { beforeEach, describe, expect, it } from 'vitest';
import type { WOD } from '../../../api/hooks/useChallenges';
import { WodDetails, WodFormatPill } from './WodDetails';

const written = {
  title: 'Fran',
  description: '21-15-9',
  variant: null,
  duration_seconds: null,
  time_cap_seconds: null,
  coach_note: null,
} satisfies Parameters<typeof WodDetails>[0]['wod'];

function renderDetails(changes: Partial<WOD>) {
  render(
    <I18nextProvider i18n={i18n}>
      <WodDetails wod={{ ...written, ...changes }} level={3} />
    </I18nextProvider>,
  );
}

/** The type of the WOD, its heading, then the text after it: what sets it, or the description. */
const shown = () => {
  const type = screen.getByRole('heading', { level: 3 });
  return [type.textContent, type.nextElementSibling?.textContent];
};

describe('WodDetails', () => {
  beforeEach(() => i18n.changeLanguage('fr'));

  it.each<[Partial<WOD>, [RegExp, string | RegExp | null], [RegExp, string | RegExp | null]]>([
    [
      { format: 'amrap', duration_seconds: 1200 },
      [/^AMRAP 20.min$/, null],
      [/^AMRAP 20.min$/, null],
    ],
    [
      { format: 'amrap', duration_seconds: 510 },
      [/^AMRAP 8.min.30.s$/, null],
      [/^AMRAP 8.min.30.sec$/, null],
    ],
    [{ format: 'for_time' }, [/^For Time$/, null], [/^For Time$/, null]],
    [
      { format: 'for_time', time_cap_seconds: 1800 },
      [/^For Time$/, /^Time cap 30.min$/],
      [/^For Time$/, /^Time cap 30.min$/],
    ],
    [
      { format: 'emom', variant: 'max_reps', duration_seconds: 720 },
      [/^EMOM 12.min$/, 'Max reps'],
      [/^EMOM 12.min$/, 'Max reps'],
    ],
    [
      { format: 'emom', variant: 'cumulative_time', duration_seconds: 600 },
      [/^EMOM 10.min$/, 'Temps cumulé'],
      [/^EMOM 10.min$/, 'Cumulative time'],
    ],
    [
      { format: 'tabata', variant: 'total' },
      [/^Tabata$/, 'Total · 8 × 20 s / 10 s'],
      [/^Tabata$/, 'Total · 8 × 20 s / 10 s'],
    ],
    [
      { format: 'tabata', variant: 'lowest_interval' },
      [/^Tabata$/, 'Pire intervalle · 8 × 20 s / 10 s'],
      [/^Tabata$/, 'Lowest interval · 8 × 20 s / 10 s'],
    ],
  ])('shows the type of %o in big, what sets it under', async (changes, french, english) => {
    renderDetails(changes);
    const [type, after] = shown();
    expect(type).toMatch(french[0]);
    // Nothing to set it: its description follows.
    expect(after).toMatch(french[1] ?? '21-15-9');

    await i18n.changeLanguage('en');
    await screen.findByRole('heading', { level: 3, name: english[0] });
    expect(shown()[1]).toMatch(english[1] ?? '21-15-9');
  });

  it('names a Max with its time given before its unit (Q-Y)', () => {
    renderDetails({ format: 'max', max_unit: 'cm', duration_seconds: 600 });
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent(/^Max 10.min · cm$/);
  });

  it('names a Max with its unit, on the card and in its pill', async () => {
    renderDetails({ format: 'max', max_unit: 'kg' });
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('Max · kg');
    render(
      <I18nextProvider i18n={i18n}>
        <WodFormatPill format="max" settings={{ max_unit: 'cm' }} />
      </I18nextProvider>,
    );
    expect(screen.getByText('Max · cm')).toBeInTheDocument();
    await i18n.changeLanguage('en');
    expect(await screen.findByText('Max · cm')).toBeInTheDocument();
  });

  it('shows no format for a WOD written without one yet', () => {
    renderDetails({});
    expect(screen.getByText('Fran').previousSibling).toBeNull();
    expect(screen.queryByText(/AMRAP|For Time|EMOM|Tabata/)).not.toBeInTheDocument();
  });

  it('shows after a rule its description, then the coach note in its box', () => {
    renderDetails({ format: 'for_time', coach_note: 'Rythme\nrégulier' });
    // First after the rule, no band of nature before it (Q-X).
    const description = screen.getByText('21-15-9');
    expect(description.previousElementSibling).toBeNull();
    // In its box, after the description: « Coach » then the note.
    const note = screen.getByText(/^Rythme/);
    expect(note.previousElementSibling).toHaveTextContent(/^Coach$/);
    expect(description.nextElementSibling).toContainElement(note);
  });

  it('shows the coach box first after the rule, without a space of its own, for a WOD without description', () => {
    renderDetails({ format: 'for_time', description: null, coach_note: 'Vite' });
    const box = screen.getByText('Vite').closest('.rounded-row');
    expect(box?.previousElementSibling).toBeNull();
    expect(box?.className).not.toMatch(/\bmt-/);
  });

  it('shows no empty coach box for a WOD without note', () => {
    renderDetails({ format: 'for_time' });
    const description = screen.getByText('21-15-9');
    expect(description.parentElement?.children).toHaveLength(1);
    expect(screen.queryByText('Coach')).not.toBeInTheDocument();
  });

  it('shows no rule for a WOD without description nor note', () => {
    renderDetails({ format: 'for_time', description: null });
    expect(screen.getByRole('heading', { level: 3 }).nextElementSibling).toBeNull();
  });

  describe('exercises (Q-AB to Q-AH)', () => {
    type Part = WOD['parts'][number];
    const lbs = (men: number, women?: number) => ({ men, women, unit: 'lbs' as const });
    /** The lines of the card as seen, what is only read out left aside. */
    const lines = () =>
      screen.getAllByRole('listitem').map((item) => {
        const seen = item.cloneNode(true) as HTMLElement;
        seen.querySelectorAll('.sr-only').forEach((read) => read.remove());
        return seen.textContent?.replaceAll('\u00a0', ' ');
      });
    /** The line under the type, its sets; the rule's box when it has none. */
    const rounds = () => {
      const next = screen.getByRole('heading', { level: 3 }).nextElementSibling;
      return next?.tagName === 'P' ? next.textContent?.replaceAll('\u00a0', ' ') : undefined;
    };
    const exercisesOf = (parts: Part[], changes: Partial<WOD> = {}) =>
      renderDetails({ format: 'for_time', description: null, parts, ...changes });

    it('shows a For Time in sets, its start, and an exercise a line', () => {
      exercisesOf(
        [
          {
            rounds: 5,
            exercises: [
              { code: 'double_under', unit: 'reps', quantity: { men: 60 } },
              { code: 'toes_to_bar', unit: 'reps', quantity: { men: 20 } },
              {
                code: 'box_jump',
                unit: 'reps',
                quantity: { men: 10 },
                height: { men: 30, women: 24, unit: 'in' },
              },
            ],
          },
        ],
        { start_interval_seconds: 210 },
      );
      expect(rounds()).toMatch(/^5 séries · départ toutes les 3.min.30.s$/);
      expect(lines()).toEqual(['60 Double unders', '20 Toes-to-bar', '10 Box jumps · 30/24 in']);
    });

    it('shows calories, meters and loads, a single value when men and women do the same', () => {
      exercisesOf([
        {
          exercises: [
            { code: 'air_bike', unit: 'calories', quantity: { men: 12, women: 10 } },
            { code: 'row', unit: 'meters', quantity: { men: 500, women: 400 } },
            { code: 'back_squat', unit: 'reps', quantity: { men: 100 }, load: lbs(135, 95) },
            { name: 'Sled push', unit: 'meters', quantity: { men: 20, women: 20 } },
          ],
        },
      ]);
      expect(rounds()).toBeUndefined();
      expect(lines()).toEqual([
        '12/10 cal Air bike',
        '500/400 m Row',
        '100 Back squats · 135/95 lbs',
        '20 m Sled push',
      ]);
    });

    it('reads « hommes 135, femmes 95 » for two values', () => {
      exercisesOf([
        {
          exercises: [{ code: 'thruster', unit: 'reps', quantity: { men: 9 }, load: lbs(135, 95) }],
        },
      ]);
      expect(screen.getByText('135/95 lbs')).toHaveAttribute('aria-hidden', 'true');
      expect(screen.getByText('hommes 135, femmes 95 lbs')).toHaveClass('sr-only');
    });

    it('writes the numbers in the language', async () => {
      const load = { men: 22.5, unit: 'kg' as const };
      exercisesOf([
        { exercises: [{ code: 'thruster', unit: 'reps', quantity: { men: 9 }, load }] },
      ]);
      expect(lines()).toEqual(['9 Thrusters · 22,5 kg']);
      await i18n.changeLanguage('en');
      await waitFor(() => expect(lines()).toEqual(['9 Thrusters · 22.5 kg']));
    });

    it('shows the reps that change at each set, then the exercises without quantity', () => {
      exercisesOf([
        {
          rounds: 6,
          reps_scheme: [2, 4, 6, 8, 10, 12],
          exercises: [
            { code: 'thruster', unit: 'reps', load: lbs(115, 75) },
            { code: 'bar_muscle_up', unit: 'reps' },
          ],
        },
      ]);
      expect(rounds()).toBe('6 séries');
      expect(lines()).toEqual([
        '2-4-6-8-10-12 reps de chaque exercice',
        'Thrusters · 115/75 lbs',
        'Bar muscle-ups',
      ]);
    });

    it('counts the reps of an AMRAP of one exercise without quantity', () => {
      exercisesOf([{ exercises: [{ code: 'bar_muscle_up', unit: 'reps' }] }], {
        format: 'amrap',
        duration_seconds: 480,
      });
      expect(lines()).toEqual(['Max reps Bar muscle-ups']);
    });

    it('shows a Max by its exercise, its reps with its sets, in inches too', () => {
      exercisesOf([{ exercises: [{ code: 'box_jump', unit: 'reps' }] }], {
        format: 'max',
        max_unit: 'in',
        duration_seconds: 600,
      });
      expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent(/^Max 10.min · pouces$/);
      expect(lines()).toEqual(['Box jumps']);
      cleanup();
      exercisesOf(
        [{ rounds: 5, exercises: [{ code: 'deadlift', unit: 'reps', quantity: { men: 3 } }] }],
        { format: 'max', max_unit: 'lbs', start_interval_seconds: 120 },
      );
      expect(rounds()).toMatch(/^5 séries de 3 reps · départ toutes les 2.min$/);
      expect(lines()).toEqual(['Deadlifts']);
      cleanup();
      exercisesOf([{ exercises: [{ code: 'deadlift', unit: 'reps', quantity: { men: 1 } }] }], {
        format: 'max',
        max_unit: 'kg',
      });
      expect(rounds()).toBe('1 série de 1 rep');
    });

    it('heads each part of several, the last of an AMRAP repeating', () => {
      const row = { code: 'row', unit: 'meters' as const, quantity: { men: 500 } };
      const thrusters = { code: 'thruster', unit: 'reps' as const, quantity: { men: 15 } };
      exercisesOf([{ exercises: [row] }, { rounds: 3, exercises: [thrusters] }]);
      const headings = () =>
        screen.getAllByRole('heading', { level: 4 }).map((part) => part.textContent);
      expect(headings()).toEqual(['Partie 1 · une fois', 'Partie 2 · 3 séries']);
      expect(rounds()).toBeUndefined();
      cleanup();
      exercisesOf([{ exercises: [row] }, { exercises: [thrusters] }], {
        format: 'amrap',
        duration_seconds: 1200,
      });
      expect(headings()).toEqual(['Partie 1 · une fois', "Partie 2 · tours jusqu'à la fin"]);
    });

    it('says « une fois » for a part with one round, and repeats the last of an AMRAP with rounds', () => {
      const row = { code: 'row', unit: 'meters' as const, quantity: { men: 500 } };
      const headings = () =>
        screen.getAllByRole('heading', { level: 4 }).map((part) => part.textContent);
      exercisesOf([{ rounds: 1, exercises: [row] }, { exercises: [row] }]);
      expect(headings()).toEqual(['Partie 1 · une fois', 'Partie 2 · une fois']);
      cleanup();
      exercisesOf([{ exercises: [row] }, { rounds: 3, exercises: [row] }], {
        format: 'amrap',
        duration_seconds: 1200,
      });
      expect(headings()).toEqual(['Partie 1 · une fois', "Partie 2 · tours jusqu'à la fin"]);
    });

    it('shows no sets line for a single round, nor for several parts', () => {
      const row = { code: 'row', unit: 'meters' as const, quantity: { men: 500 } };
      exercisesOf([{ rounds: 1, exercises: [row] }], { start_interval_seconds: 210 });
      expect(rounds()).toBeUndefined();
      cleanup();
      exercisesOf(
        [
          { rounds: 3, exercises: [row] },
          { rounds: 2, exercises: [row] },
        ],
        {
          start_interval_seconds: 210,
        },
      );
      expect(rounds()).toBeUndefined();
    });

    it('does not say Max reps for an AMRAP of one exercise with a quantity, nor of two', () => {
      const row = { code: 'row', unit: 'meters' as const, quantity: { men: 500 } };
      exercisesOf([{ exercises: [row] }], { format: 'amrap', duration_seconds: 480 });
      expect(lines()).toEqual(['500 m Row']);
      cleanup();
      exercisesOf([{ exercises: [{ code: 'row', unit: 'meters' as const }, row] }], {
        format: 'amrap',
        duration_seconds: 480,
      });
      expect(lines().join()).not.toContain('Max reps');
    });

    it('leaves no space for a WOD without exercises', () => {
      exercisesOf([]);
      expect(screen.getByRole('heading', { level: 3 }).nextElementSibling).toBeNull();
    });
  });

  describe('scaled version (Q-AE)', () => {
    const box = () => screen.queryByText('Version assouplie (Scaled)')?.parentElement;
    const scaledLines = () =>
      Array.from(box()?.querySelectorAll('li') ?? []).map((item) => {
        const seen = item.cloneNode(true) as HTMLElement;
        seen.querySelectorAll('.sr-only').forEach((read) => read.remove());
        return seen.textContent?.replaceAll('\u00a0', ' ');
      });
    const withExercises = (exercises: WOD['parts'][number]['exercises']) =>
      renderDetails({ format: 'for_time', description: null, parts: [{ exercises }] });

    it('lists only the exercises that change, with what changes and otherwise their own values', () => {
      withExercises([
        {
          code: 'double_under',
          unit: 'reps',
          quantity: { men: 60 },
          scaled: { name: 'Single unders', quantity: { men: 120 } },
        },
        { code: 'toes_to_bar', unit: 'reps', quantity: { men: 20 } },
        {
          code: 'back_squat',
          unit: 'reps',
          quantity: { men: 100 },
          load: { men: 135, women: 95, unit: 'lbs' },
          scaled: { load: { men: 95, women: 65, unit: 'lbs' } },
        },
        {
          code: 'box_jump',
          unit: 'reps',
          quantity: { men: 10 },
          height: { men: 30, women: 24, unit: 'in' },
          scaled: { code: 'row', quantity: { men: 15, women: 12 } },
        },
      ]);
      expect(scaledLines()).toEqual([
        '120 Single unders',
        '100 Back squats · 95/65 lbs',
        '15/12 Row · 30/24 in',
      ]);
    });

    it('gives its quantity to a Max reps exercise whose scaled version has one', () => {
      renderDetails({
        format: 'amrap',
        description: null,
        parts: [
          {
            exercises: [
              {
                code: 'bar_muscle_up',
                unit: 'reps',
                scaled: { name: 'Ring rows', quantity: { men: 30 } },
              },
            ],
          },
        ],
      });
      expect(scaledLines()).toEqual(['30 Ring rows']);
    });

    it('shows a height given in Scaled in place of the load of the exercise', () => {
      withExercises([
        {
          code: 'deadlift',
          unit: 'reps',
          quantity: { men: 10 },
          load: { men: 225, women: 155, unit: 'lbs' },
          scaled: { code: 'box_jump', height: { men: 20, unit: 'in' } },
        },
      ]);
      expect(scaledLines()).toEqual(['10 Box jumps · 20 in']);
    });

    it('has no box when no exercise has a scaled version', () => {
      withExercises([{ code: 'toes_to_bar', unit: 'reps', quantity: { men: 20 } }]);
      expect(box()).toBeUndefined();
    });

    it('keeps the own quantity and load of a replaced exercise, and changes only a scaled height', () => {
      withExercises([
        {
          code: 'back_squat',
          unit: 'reps',
          quantity: { men: 100 },
          load: { men: 135, women: 95, unit: 'lbs' },
          scaled: { name: 'Goblet squats' },
        },
        {
          code: 'box_jump',
          unit: 'reps',
          quantity: { men: 10 },
          height: { men: 30, women: 24, unit: 'in' },
          scaled: { height: { men: 24, women: 20, unit: 'in' } },
        },
      ]);
      expect(scaledLines()).toEqual(['100 Goblet squats · 135/95 lbs', '10 Box jumps · 24/20 in']);
    });

    it('lists scaled exercises of every part, in order', () => {
      renderDetails({
        format: 'for_time',
        description: null,
        parts: [
          {
            exercises: [
              {
                code: 'run',
                unit: 'meters',
                quantity: { men: 400 },
                scaled: { quantity: { men: 200 } },
              },
            ],
          },
          {
            exercises: [
              {
                code: 'box_jump',
                unit: 'reps',
                quantity: { men: 10 },
                scaled: { name: 'Step-ups' },
              },
            ],
          },
        ],
      });
      expect(scaledLines()).toEqual(['200 m Run', '10 Step-ups']);
    });
  });
});
