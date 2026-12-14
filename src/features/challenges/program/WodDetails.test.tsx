import { render, screen } from '@testing-library/react';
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
  kind: null,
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

  it('shows after a rule its kind in a band, its description, then the coach note in its box', async () => {
    renderDetails({ format: 'for_time', kind: 'other', coach_note: 'Rythme\nrégulier' });
    const band = screen.getByText('Autre');
    expect(band.nextElementSibling).toHaveTextContent(/^21-15-9$/);
    // In its box, after the description: « Coach » then the note.
    const note = screen.getByText(/^Rythme/);
    expect(note.previousElementSibling).toHaveTextContent(/^Coach$/);
    expect(band.parentElement).toContainElement(note);

    await i18n.changeLanguage('en');
    expect(await screen.findByText('Other')).toBe(band);
  });

  it('shows neither a band nor an empty coach box for a WOD without kind nor note', () => {
    renderDetails({ format: 'for_time' });
    const description = screen.getByText('21-15-9');
    expect(description.parentElement?.children).toHaveLength(1);
    expect(screen.queryByText('Coach')).not.toBeInTheDocument();
  });

  it('shows no rule for a WOD without description, kind nor note', () => {
    renderDetails({ format: 'for_time', description: null });
    expect(screen.getByRole('heading', { level: 3 }).nextElementSibling).toBeNull();
  });
});
