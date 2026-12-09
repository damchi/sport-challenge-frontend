import { render, screen } from '@testing-library/react';
import i18n from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { beforeEach, describe, expect, it } from 'vitest';
import type { WOD } from '../../../api/hooks/useChallenges';
import { WodDetails } from './WodDetails';

const untyped = {
  title: 'Fran',
  description: '21-15-9',
  format: null,
  variant: null,
  duration_seconds: null,
  time_cap_seconds: null,
  parts: [],
} satisfies Parameters<typeof WodDetails>[0]['wod'];

function renderDetails(changes: Partial<WOD>) {
  render(
    <I18nextProvider i18n={i18n}>
      <WodDetails wod={{ ...untyped, ...changes }} />
    </I18nextProvider>,
  );
}

describe('WodDetails', () => {
  beforeEach(() => i18n.changeLanguage('fr'));

  it.each<[Partial<WOD>, RegExp, RegExp]>([
    [{ format: 'amrap', duration_seconds: 1200 }, /^AMRAP 20.min$/, /^AMRAP 20.min$/],
    [{ format: 'amrap', duration_seconds: 510 }, /^AMRAP 8.min.30.s$/, /^AMRAP 8.min.30.sec$/],
    [{ format: 'for_time' }, /^For Time$/, /^For Time$/],
    [
      { format: 'for_time', time_cap_seconds: 1800 },
      /^For Time · cap 30.min$/,
      /^For Time · 30.min cap$/,
    ],
    [
      { format: 'emom', variant: 'max_reps', duration_seconds: 720 },
      /^EMOM 12.min · Max reps$/,
      /^EMOM 12.min · Max reps$/,
    ],
    [
      { format: 'emom', variant: 'cumulative_time', duration_seconds: 600 },
      /^EMOM 10.min · Temps cumulé$/,
      /^EMOM 10.min · Cumulative time$/,
    ],
    [{ format: 'tabata', variant: 'total' }, /^Tabata · Total$/, /^Tabata · Total$/],
    [
      { format: 'tabata', variant: 'lowest_interval' },
      /^Tabata · Pire intervalle$/,
      /^Tabata · Lowest interval$/,
    ],
  ])('shows the format of %o with its settings', async (changes, french, english) => {
    renderDetails(changes);
    expect(screen.getByText(french)).toBeInTheDocument();

    await i18n.changeLanguage('en');
    expect(await screen.findByText(english)).toBeInTheDocument();
  });

  it('shows no format for a WOD of the model before typed WODs', () => {
    renderDetails({});
    expect(screen.getByText('Fran').previousSibling).toBeNull();
    expect(screen.queryByText(/AMRAP|For Time|EMOM|Tabata/)).not.toBeInTheDocument();
  });

  it('shows a WOD without a description, its title then its parts', () => {
    const part = { position: 1, description: 'Pull-ups', time_cap_seconds: null, load_unit: null };
    renderDetails({
      description: null,
      parts: [{ ...part, id: 'p1', score_type: null, editable: true }],
    });
    expect(screen.getByText('Fran').nextElementSibling).toHaveTextContent(/^APull-ups$/);
  });
});
