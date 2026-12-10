import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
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
  render(<WodParts parts={parts} />);
  return screen.getAllByRole('listitem');
}

describe('WodParts', () => {
  it('shows each part with its letter, in order, its line breaks kept as plain text', () => {
    const description = '<b>AMRAP</b>\n10 pull-ups';
    const items = renderParts([part(1), part(2, { description })]);

    expect(items.map((item) => item.textContent)).toEqual(['APart number 1', `B${description}`]);
    expect(screen.getByText(/<b>AMRAP/)).toHaveClass('whitespace-pre-line');
  });

  it('letters the tenth and last part J (a WOD has 10 parts at most)', () => {
    const positions = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const items = renderParts(positions.map((position) => part(position)));

    expect(items.map((item) => item.textContent?.charAt(0)).join('')).toBe('ABCDEFGHIJ');
  });

  it('shows no score type, even one an older WOD still has', () => {
    const items = renderParts([
      part(1, { score_type: 'time', time_cap_seconds: 480 }),
      part(2, { score_type: 'load', load_unit: 'kg' }),
    ]);

    expect(items.map((item) => item.textContent)).toEqual(['APart number 1', 'BPart number 2']);
  });
});
