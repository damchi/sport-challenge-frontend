import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { useState } from 'react';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { mockMyExercises } from '../../../mocks/handlers';
import { server } from '../../../mocks/server';
import { AppProviders } from '../../../test/AppProviders';
import { createFakeAuth } from '../../../test/fakeAuth';
import { failure, refreshAll } from '../../../test/refresh';
import { createTestQueryClient } from '../../../test/render';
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

function renderPicker(
  onAdd: (picked: PickedExercise[]) => void = () => {},
  queryClient = createTestQueryClient(),
) {
  render(
    <AppProviders
      auth={createFakeAuth({ isAuthenticated: true, user: { id: 'auth0|1' } })}
      queryClient={queryClient}
    >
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

  it('keeps the lists and what is checked when reading them again fails', async () => {
    const queryClient = createTestQueryClient();
    renderPicker(undefined, queryClient);
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Ring rows' }));
    server.use(
      http.get('*/api/v1/exercises', () => failure(500)),
      http.get('*/api/v1/me/exercises', () => failure(500)),
    );
    await refreshAll(queryClient);

    expect(box('Ring rows')).toBeChecked();
    expect(names('Tous les exercices')).toHaveLength(16);
    expect(screen.getByRole('button', { name: "Ajouter l'exercice" })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Réessayer' })).not.toBeInTheDocument();
  });
});

describe('creating a missing exercise (SC-WEB-460)', () => {
  const createButton = (name: RegExp) => screen.getByRole('button', { name });
  const nameField = () => screen.getByRole('textbox', { name: "Nom de l'exercice" });
  const created = {
    id: '00000000-0000-4000-8000-000000000200',
    name: 'Wall balls',
    unit: 'reps' as const,
    takes_load: true,
    takes_height: false,
    created_at: '2026-12-18T12:00:00Z',
  };

  it('offers it under the search, named by the search typed', async () => {
    renderPicker();
    await screen.findByRole('region', { name: 'Mes exercices' });
    // Before the lists, in sight at the opening.
    const create = createButton(/^Créer un exercice/);
    expect(create).toHaveTextContent('Il manque dans la liste ? Ajoute-le.');
    expect(
      create.compareDocumentPosition(screen.getByRole('region', { name: 'Mes exercices' })) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    fireEvent.change(search(), { target: { value: '  Wall balls ' } });
    expect(createButton(/^Créer «.Wall balls.»/)).toHaveTextContent(
      'Tu le retrouveras dans tous tes défis.',
    );
    expect(screen.getByText('Aucun exercice à ce nom dans la liste.')).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Mes exercices' })).toBeNull();
    // With a match, the lists come back.
    fireEvent.change(search(), { target: { value: 'row' } });
    expect(screen.queryByText('Aucun exercice à ce nom dans la liste.')).toBeNull();
  });

  it('creates it, then lists it first in « Mes exercices », checked and focused, the others kept', async () => {
    let sent: unknown;
    server.use(
      http.post('*/api/v1/me/exercises', async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json(created, { status: 201 });
      }),
    );
    const onAdd = vi.fn<(picked: PickedExercise[]) => void>();
    renderPicker(onAdd);
    await screen.findByRole('region', { name: 'Mes exercices' });
    fireEvent.click(box('Row'));
    fireEvent.change(search(), { target: { value: 'Wall balls' } });
    fireEvent.click(createButton(/^Créer «.Wall balls.»/));

    expect(screen.getByRole('heading', { name: 'Créer un exercice' })).toBeInTheDocument();
    await waitFor(() => expect(nameField()).toHaveFocus());
    expect(nameField()).toHaveValue('Wall balls');
    expect(screen.getByRole('radio', { name: 'Reps' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Rien de plus' })).toBeChecked();
    fireEvent.click(screen.getByRole('radio', { name: 'Une charge, en lbs ou en kg' }));
    fireEvent.click(screen.getByRole('button', { name: "Créer l'exercice" }));

    expect(await screen.findByRole('heading', { name: 'Ajouter des exercices' })).toBeVisible();
    expect(sent).toEqual({
      name: 'Wall balls',
      unit: 'reps',
      takes_load: true,
      takes_height: false,
    });
    expect(names('Mes exercices')[0]).toBe('Wall balls');
    await waitFor(() => expect(box('Wall balls')).toHaveFocus());
    expect(box('Wall balls')).toBeChecked();
    expect(box('Row')).toBeChecked();
    expect(search()).toHaveValue('');
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter 2 exercices' }));
    expect(onAdd.mock.calls[0]?.[0].map(called)).toEqual(['row', 'Wall balls']);
  });

  it('keeps it for another challenge: the list of the user’s exercises holds it', async () => {
    // The server's list, the exercise first once created.
    let mine = mockMyExercises;
    server.use(
      http.get('*/api/v1/me/exercises', () => HttpResponse.json({ exercises: mine })),
      http.post('*/api/v1/me/exercises', () => {
        mine = [created, ...mockMyExercises];
        return HttpResponse.json(created, { status: 201 });
      }),
    );
    renderPicker();
    await screen.findByRole('region', { name: 'Mes exercices' });
    fireEvent.click(createButton(/^Créer un exercice/));
    fireEvent.change(nameField(), { target: { value: 'Wall balls' } });
    fireEvent.click(screen.getByRole('button', { name: "Créer l'exercice" }));
    await screen.findByRole('region', { name: 'Mes exercices' });
    // Closed and opened again, as from another challenge's WOD: still there.
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir', hidden: true }));
    await screen.findByRole('region', { name: 'Mes exercices' });
    expect(names('Mes exercices')).toEqual([
      'Wall balls',
      'Hanging knee raises',
      'Ring rows',
      'Single unders',
    ]);
    expect(box('Wall balls')).not.toBeChecked();
  });

  it('shows a name already taken under the name, the entry kept', async () => {
    renderPicker();
    await screen.findByRole('region', { name: 'Mes exercices' });
    fireEvent.click(createButton(/^Créer un exercice/));
    fireEvent.change(nameField(), { target: { value: 'ring ROWS' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Mètres' }));
    fireEvent.click(screen.getByRole('button', { name: "Créer l'exercice" }));
    await waitFor(() =>
      expect(nameField()).toHaveAccessibleDescription('Tu as déjà un exercice à ce nom.'),
    );
    expect(nameField()).toHaveFocus();
    expect(nameField()).toHaveValue('ring ROWS');
    expect(screen.getByRole('radio', { name: 'Mètres' })).toBeChecked();
  });

  it('creates it once on Enter in the name, pressed twice, the WOD around not sent', async () => {
    let calls = 0;
    server.use(
      http.post('*/api/v1/me/exercises', async () => {
        calls += 1;
        await new Promise((resolve) => setTimeout(resolve, 50));
        return HttpResponse.json(created, { status: 201 });
      }),
    );
    const submitted = vi.fn((event: SubmitEvent) => event.preventDefault());
    document.addEventListener('submit', submitted);
    onTestFinished(() => document.removeEventListener('submit', submitted));
    renderPicker();
    await screen.findByRole('region', { name: 'Mes exercices' });
    fireEvent.click(createButton(/^Créer un exercice/));
    fireEvent.change(nameField(), { target: { value: 'Wall balls' } });
    fireEvent.keyDown(nameField(), { key: 'Enter' });
    fireEvent.keyDown(nameField(), { key: 'Enter' });
    expect(await screen.findByRole('button', { name: 'Création…' })).toBeDisabled();
    expect(await screen.findByRole('checkbox', { name: 'Wall balls' })).toBeChecked();
    expect(calls).toBe(1);
    expect(submitted).not.toHaveBeenCalled();
  });

  it('shows a name the server refuses under the name, and the 200 exercises limit above the button', async () => {
    let refusal = { code: 'validation_failed', params: { fields: 'name' }, status: 400 };
    server.use(
      http.post('*/api/v1/me/exercises', () =>
        HttpResponse.json(
          { error: { code: refusal.code, message: 'refused', params: refusal.params } },
          { status: refusal.status },
        ),
      ),
    );
    renderPicker();
    await screen.findByRole('region', { name: 'Mes exercices' });
    fireEvent.click(createButton(/^Créer un exercice/));
    fireEvent.change(nameField(), { target: { value: 'Wall balls' } });
    fireEvent.click(screen.getByRole('button', { name: "Créer l'exercice" }));
    await waitFor(() =>
      expect(nameField()).toHaveAccessibleDescription(
        /^Ce nom n'est pas accepté.: 2 à 60 caractères/,
      ),
    );
    expect(nameField()).toHaveFocus();

    refusal = { code: 'too_many_exercises', params: { fields: '' }, status: 422 };
    fireEvent.change(nameField(), { target: { value: 'Wall walks' } });
    fireEvent.click(screen.getByRole('button', { name: "Créer l'exercice" }));
    expect(
      await screen.findByText("Tu as atteint le nombre maximal d'exercices créés."),
    ).toHaveAttribute('role', 'alert');
    expect(nameField()).toHaveValue('Wall walks');
  });

  it('refuses a name too short before sending it', async () => {
    const sent = vi.fn();
    server.use(
      http.post('*/api/v1/me/exercises', () => {
        sent();
        return HttpResponse.json(created, { status: 201 });
      }),
    );
    renderPicker();
    await screen.findByRole('region', { name: 'Mes exercices' });
    fireEvent.click(createButton(/^Créer un exercice/));
    fireEvent.change(nameField(), { target: { value: ' W ' } });
    fireEvent.click(screen.getByRole('button', { name: "Créer l'exercice" }));
    await waitFor(() =>
      expect(nameField()).toHaveAccessibleDescription('Écris un nom de 2 à 60 caractères.'),
    );
    expect(sent).not.toHaveBeenCalled();
  });

  it('says a network failure above the button, and creates once tried again', async () => {
    let calls = 0;
    server.use(
      http.post('*/api/v1/me/exercises', () => {
        calls += 1;
        return calls === 1 ? HttpResponse.error() : HttpResponse.json(created, { status: 201 });
      }),
    );
    renderPicker();
    await screen.findByRole('region', { name: 'Mes exercices' });
    fireEvent.click(createButton(/^Créer un exercice/));
    fireEvent.change(nameField(), { target: { value: 'Wall balls' } });
    fireEvent.click(screen.getByRole('button', { name: "Créer l'exercice" }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/^Connexion impossible/);
    expect(nameField()).toHaveValue('Wall balls');
    fireEvent.click(screen.getByRole('button', { name: "Créer l'exercice" }));
    expect(await screen.findByRole('checkbox', { name: 'Wall balls' })).toBeChecked();
  });

  it('goes back to the list without creating, the search and the boxes kept', async () => {
    renderPicker();
    await screen.findByRole('region', { name: 'Mes exercices' });
    fireEvent.click(box('Ring rows'));
    fireEvent.change(search(), { target: { value: 'ring' } });
    fireEvent.click(createButton(/^Créer «.ring.»/));
    fireEvent.click(screen.getByRole('button', { name: 'La liste' }));
    expect(screen.getByRole('heading', { name: 'Ajouter des exercices' })).toBeVisible();
    expect(search()).toHaveValue('ring');
    expect(box('Ring rows')).toBeChecked();
    await waitFor(() => expect(createButton(/^Créer «.ring.»/)).toHaveFocus());
  });
});
