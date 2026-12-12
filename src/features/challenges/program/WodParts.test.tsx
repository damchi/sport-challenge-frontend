import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { WODPart } from '../../../api/hooks/useChallenges';
import { WodParts } from './WodParts';

function part(position: number, changes: Partial<WODPart> = {}): WODPart {
  return {
    id: `part-${position}`,
    position,
    description: `Part number ${position}`,
    name: null,
    kind: null,
    coach_note: null,
    editable: true,
    ...changes,
  };
}

function renderParts(parts: WODPart[]) {
  render(<WodParts parts={parts} level={4} />);
  return screen.getAllByRole('listitem');
}

describe('WodParts', () => {
  it('shows each part with its letter, in order, its line breaks kept as plain text', () => {
    const description = '<b>AMRAP</b>\n10 pull-ups';
    const items = renderParts([part(1), part(2, { description })]);

    expect(items.map((item) => item.textContent)).toEqual(['A Part number 1', `B ${description}`]);
    expect(screen.getByText(/<b>AMRAP/)).toHaveClass('whitespace-pre-line');
  });

  it('shows a whole part as a poster: its kind, then its name, description and coach note', () => {
    const [item] = renderParts([
      part(1, {
        kind: 'metcon',
        name: 'Puis 5 tours',
        description: '10 burpees\n200 m run',
        coach_note: "Un rythme que tu tiens\njusqu'au bout.",
      }),
    ]);
    if (!item) throw new Error('No part');
    // The kind with its letter, read before the name, a heading below the type.
    const [band, name] = [...item.children];
    expect(band).toHaveTextContent(/^A Metcon$/);
    expect(name).toBe(screen.getByRole('heading', { level: 4, name: 'Puis 5 tours' }));
    expect(screen.getByText(/^10 burpees/)).toHaveClass('whitespace-pre-line');
    expect(screen.getByText('Coach')).toBeInTheDocument();
    expect(screen.getByText(/^Un rythme que tu tiens/)).toHaveClass('whitespace-pre-line');
  });

  it('shows a named part without a kind by its letter, and no coach box without a note', () => {
    const [item] = renderParts([part(2, { name: 'Pour finir', coach_note: '' })]);
    expect(item).toHaveTextContent(/^B Pour finirPart number 2$/);
    expect(screen.getByRole('heading', { level: 4, name: 'Pour finir' })).toBeInTheDocument();
    expect(screen.queryByText('Coach')).not.toBeInTheDocument();
  });

  it('letters the tenth and last part J (a WOD has 10 parts at most)', () => {
    const positions = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const items = renderParts(positions.map((position) => part(position)));

    expect(items.map((item) => item.textContent?.charAt(0)).join('')).toBe('ABCDEFGHIJ');
  });
});
