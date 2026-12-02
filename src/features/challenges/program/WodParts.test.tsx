import { render, screen } from '@testing-library/react';
import i18n from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { beforeEach, describe, expect, it } from 'vitest';
import type { WODPart } from '../../../api/hooks/useChallenges';
import { WodParts } from './WodParts';

function part(position: number, changes: Partial<WODPart> = {}): WODPart {
  return {
    id: `part-${position}`,
    position,
    description: `Part number ${position}`,
    score_type: 'time',
    time_cap_seconds: null,
    load_unit: null,
    editable: true,
    ...changes,
  };
}

function renderParts(parts: WODPart[]) {
  render(
    <I18nextProvider i18n={i18n}>
      <WodParts parts={parts} />
    </I18nextProvider>,
  );
  return screen.getAllByRole('listitem');
}

describe('WodParts', () => {
  beforeEach(() => i18n.changeLanguage('fr'));

  it('shows each part with its letter, in order, its line breaks kept as plain text', () => {
    const description = '<b>AMRAP</b>\n10 pull-ups';
    const items = renderParts([part(1), part(2, { description })]);

    expect(items.map((item) => item.textContent)).toEqual([
      'APart number 1Temps',
      `B${description}Temps`,
    ]);
    expect(screen.getByText(/<b>AMRAP/)).toHaveClass('whitespace-pre-line');
  });

  it('letters the tenth and last part J (a WOD has 10 parts at most)', () => {
    const positions = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const items = renderParts(positions.map((position) => part(position)));

    expect(items.map((item) => item.textContent?.charAt(0)).join('')).toBe('ABCDEFGHIJ');
  });

  it.each<[Partial<WODPart>, string, string]>([
    [{ score_type: 'time' }, 'Temps', 'Time'],
    [{ score_type: 'time', time_cap_seconds: 480 }, 'Temps · cap 8 min', 'Time · 8 min cap'],
    [{ score_type: 'rounds_reps' }, 'Rounds + reps', 'Rounds + reps'],
    [{ score_type: 'reps' }, 'Reps', 'Reps'],
    [{ score_type: 'calories' }, 'Calories', 'Calories'],
    [{ score_type: 'load', load_unit: 'kg' }, 'Charge · kg', 'Load · kg'],
    [{ score_type: 'load', load_unit: 'lbs' }, 'Charge · lb', 'Load · lb'],
    [{ score_type: 'height_distance' }, 'Hauteur ou distance · m', 'Height or distance · m'],
  ])('names the score of %o', async (changes, french, english) => {
    renderParts([part(1, changes)]);
    expect(screen.getByText(french)).toBeInTheDocument();

    await i18n.changeLanguage('en');
    expect(await screen.findByText(english)).toBeInTheDocument();
  });
});
