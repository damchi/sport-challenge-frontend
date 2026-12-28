import { fireEvent, screen } from '@testing-library/react';
import { useRef, useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import type { ChallengeCreateInput } from '../../../domain/schemas/challenge';
import { renderWithProviders } from '../../../test/render';
import { WodsStep } from './WodsStep';

const NOW = new Date('2026-09-30T15:00:00Z');

function Step({ count }: { count: number }) {
  const form = useForm<ChallengeCreateInput>({
    defaultValues: { weeks: 6, start_date: '2026-10-05', timezone: 'America/Toronto' },
  });
  // Kept across renders, as the wizard's.
  const addButton = useRef<HTMLElement>(null);
  const outHeading = useRef<HTMLHeadingElement>(null);
  const [wods, setWods] = useState(() =>
    Array.from({ length: count }, (_, rank) => ({
      rank: rank % 7,
      wod: { format: 'for_time' as const, title: `WOD ${rank + 1}`, parts: [] },
    })),
  );
  return (
    <FormProvider {...form}>
      <WodsStep
        now={NOW}
        wods={wods}
        onOpen={() => {}}
        onRemove={(index) => setWods((list) => list.filter((_, position) => position !== index))}
        onChangeDates={() => {}}
        addButton={addButton}
        outHeading={outHeading}
      />
    </FormProvider>
  );
}

describe('WodsStep', () => {
  it('offers no more WOD at the bound, and says why', () => {
    renderWithProviders(<Step count={50} />);
    expect(screen.getByText('50 WODs')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '+ Ajouter un WOD' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Dupliquer/ })).not.toBeInTheDocument();
    expect(
      screen.getByText(
        'Tu as ajouté 50 WODs, le maximum à la création. Ajoute les suivants depuis le Programme.',
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Modifier le WOD/ })).toHaveLength(50);

    // One removed: the add button is back, and has the focus.
    fireEvent.click(screen.getByRole('button', { name: 'Retirer le WOD WOD 1' }));
    expect(screen.getByRole('button', { name: '+ Ajouter un WOD' })).toHaveFocus();
  });

  it('offers them below the bound', () => {
    renderWithProviders(<Step count={49} />);
    expect(screen.getByRole('button', { name: '+ Ajouter un WOD' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Dupliquer/ })).toHaveLength(49);
  });
});
