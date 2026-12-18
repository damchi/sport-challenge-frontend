import { fireEvent, render, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { server } from '../../../mocks/server';
import { AppProviders } from '../../../test/AppProviders';
import { createFakeAuth } from '../../../test/fakeAuth';
import { ExercisePicker, type PickedExercise } from './ExercisePicker';

/** The sheet, open at first, opened again by a button as the WOD form will. */
function Picker({ onAdd }: { onAdd: (picked: PickedExercise[]) => void }) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Ouvrir
      </button>
      <ExercisePicker
        open={open}
        onClose={() => setOpen(false)}
        onAdd={(picked) => {
          onAdd(picked);
          setOpen(false);
        }}
      />
    </>
  );
}

function renderPicker(onAdd: (picked: PickedExercise[]) => void = () => {}) {
  render(
    <AppProviders auth={createFakeAuth({ isAuthenticated: true, user: { id: 'auth0|1' } })}>
      <Picker onAdd={onAdd} />
    </AppProviders>,
  );
}

const section = (name: string) => within(screen.getByRole('region', { name }));
const names = (name: string) =>
  section(name)
    .queryAllByRole('checkbox')
    // Each box is named by its exercise alone.
    .map(
      (choice) =>
        document.getElementById(choice.getAttribute('aria-labelledby') ?? '')?.textContent,
    );
const search = () => screen.getByRole('searchbox', { name: 'Chercher un exercice' });
const box = (name: string) => screen.getByRole('checkbox', { name });
/** What a picked exercise is called: its code, or its name. */
const called = (picked: PickedExercise) => ('code' in picked ? picked.code : picked.name);

describe('ExercisePicker (SC-WEB-457)', () => {
  it('lists the user’s exercises, then the 16 base ones, with what each asks', async () => {
    renderPicker();
    expect(
      await screen.findByRole('heading', { name: 'Ajouter des exercices' }),
    ).toBeInTheDocument();
    await screen.findByRole('region', { name: 'Mes exercices' });
    expect(names('Mes exercices')).toEqual(['Hanging knee raises', 'Ring rows', 'Single unders']);
    expect(names('Tous les exercices')).toHaveLength(16);
    expect(names('Tous les exercices').slice(0, 4)).toEqual([
      'Air bike',
      'Back squats',
      'Bar muscle-ups',
      'Box jumps',
    ]);
    expect(box('Air bike')).toHaveAccessibleDescription('calories · mètres');
    expect(box('Back squats')).toHaveAccessibleDescription('reps · charge');
    expect(box('Box jumps')).toHaveAccessibleDescription('reps · hauteur');
    expect(box('Ring rows')).toHaveAccessibleDescription('reps');
  });

  it('finds an exercise whatever its case and accents', async () => {
    renderPicker();
    await screen.findByRole('region', { name: 'Mes exercices' });
    fireEvent.change(search(), { target: { value: 'RÏNG' } });
    expect(names('Mes exercices')).toEqual(['Ring rows']);
    expect(section('Tous les exercices').getByText('Aucun exercice ne correspond.')).toBeVisible();
    fireEvent.change(search(), { target: { value: 'squat' } });
    expect(names('Tous les exercices')).toEqual(['Back squats']);
    expect(section('Mes exercices').getByText('Aucun exercice ne correspond.')).toBeVisible();
  });

  it('adds those checked, in the order they were', async () => {
    const onAdd = vi.fn<(picked: PickedExercise[]) => void>();
    renderPicker(onAdd);
    await screen.findByRole('region', { name: 'Mes exercices' });
    const add = () => screen.getByRole('button', { name: /^Ajouter (l'exercice|\d+ exercices)$/ });
    expect(add()).toHaveTextContent("Ajouter l'exercice");
    expect(add()).toBeDisabled();

    fireEvent.click(box('Row'));
    fireEvent.click(box('Air bike'));
    fireEvent.click(box('Ring rows'));
    fireEvent.click(box('Thrusters'));
    // Unchecked, it leaves the others in their order.
    fireEvent.click(box('Air bike'));
    expect(add()).toHaveTextContent('Ajouter 3 exercices');
    fireEvent.click(add());
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(onAdd.mock.calls[0]?.[0].map(called)).toEqual(['row', 'Ring rows', 'thruster']);
  });

  it('adds nothing once closed, and opens again empty', async () => {
    const onAdd = vi.fn<(picked: PickedExercise[]) => void>();
    renderPicker(onAdd);
    await screen.findByRole('region', { name: 'Mes exercices' });
    fireEvent.change(search(), { target: { value: 'row' } });
    fireEvent.click(box('Row'));
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(onAdd).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir', hidden: true }));
    await screen.findByRole('region', { name: 'Mes exercices' });
    expect(search()).toHaveValue('');
    expect(screen.queryAllByRole('checkbox', { checked: true })).toHaveLength(0);
  });

  it('says so when the user has no exercise of their own', async () => {
    server.use(http.get('*/api/v1/me/exercises', () => HttpResponse.json({ exercises: [] })));
    renderPicker();
    await screen.findByRole('region', { name: 'Mes exercices' });
    expect(section('Mes exercices').getByText("Tu n'as pas encore créé d'exercice.")).toBeVisible();
    expect(names('Tous les exercices')).toHaveLength(16);
  });

  it('loads, then on a failure offers to try again', async () => {
    let calls = 0;
    server.use(
      http.get('*/api/v1/exercises', () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json({ error: { code: 'internal', message: 'boom' } }, { status: 500 })
          : HttpResponse.json({
              exercises: [
                { code: 'row', units: ['meters'], takes_load: false, takes_height: false },
              ],
            });
      }),
    );
    renderPicker();
    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true');
    fireEvent.click(await screen.findByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByRole('checkbox', { name: 'Row' })).toBeInTheDocument();
    expect(calls).toBe(2);
  });

  it('keeps the user’s exercises in the order given, the most recent first', async () => {
    const mine = ['Wall walks', 'Burpees'].map((name, index) => ({
      id: `00000000-0000-4000-8000-00000000010${index}`,
      name,
      unit: 'reps',
      takes_load: false,
      takes_height: false,
      created_at: '2026-12-10T12:00:00Z',
    }));
    server.use(http.get('*/api/v1/me/exercises', () => HttpResponse.json({ exercises: mine })));
    renderPicker();
    await screen.findByRole('region', { name: 'Mes exercices' });
    expect(names('Mes exercices')).toEqual(['Wall walks', 'Burpees']);
  });

  it('offers to try again when the user’s exercises fail to load', async () => {
    let calls = 0;
    server.use(
      http.get('*/api/v1/me/exercises', () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json({ error: { code: 'internal', message: 'boom' } }, { status: 500 })
          : HttpResponse.json({ exercises: [] });
      }),
    );
    renderPicker();
    fireEvent.click(await screen.findByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByText("Tu n'as pas encore créé d'exercice.")).toBeVisible();
    expect(calls).toBe(2);
  });
});
