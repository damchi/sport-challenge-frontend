import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { ChallengeDetail, WOD } from '../../../api/hooks/useChallenges';
import { staleTimes } from '../../../api/queryClient';
import { mockChallengeDetail, mockChallenges, mockMe } from '../../../mocks/handlers';
import { server } from '../../../mocks/server';
import { pages } from '../../../routes/pages';
import { routes } from '../../../routes/routes';
import { AppProviders } from '../../../test/AppProviders';
import { createFakeAuth } from '../../../test/fakeAuth';
import { failure } from '../../../test/refresh';
import { createTestQueryClient } from '../../../test/render';

const summary = mockChallenges[1];
if (!summary) throw new Error('No mock challenge');
const programPath = `/challenges/${summary.id}/program`;
// Created by the user, in its second week in Montréal: Monday November 30 to Sunday December 6.
const challenge: ChallengeDetail = {
  ...mockChallengeDetail(summary),
  reference_sport: 'crossfit',
  my_role: 'creator',
  status: 'ongoing',
  current_week: 2,
  timezone: 'America/Montreal',
  weeks: [
    {
      number: 1,
      starts_at: '2026-11-23T05:00:00Z',
      ends_at: '2026-11-30T05:00:00Z',
      locks_at: '2026-11-30T12:00:00Z',
    },
    {
      number: 2,
      starts_at: '2026-11-30T05:00:00Z',
      ends_at: '2026-12-07T05:00:00Z',
      locks_at: '2026-12-07T12:00:00Z',
    },
  ],
};
// 21 Thrusters: a WOD has an exercise at least (Q-AB).
const thrusters = [
  { exercises: [{ code: 'thruster', unit: 'reps' as const, quantity: { men: 21 } }] },
];
const wod = (id: string, day: string, countingResult = false): WOD => ({
  id: `00000000-0000-4000-8000-00000000000${id}`,
  day,
  title: `Fran ${id}`,
  coach_note: null,
  format: 'for_time',
  variant: null,
  duration_seconds: null,
  time_cap_seconds: null,
  max_unit: null,
  scoring: 'time',
  editable: true,
  has_counting_result: countingResult,
  my_result_activity_id: null,
  parts: thrusters,
  start_interval_seconds: null,
});
// Of this week: a past day, a later one, one with a result that counts, one
// with a coach note with one too; and one with one of the first
// week, locked.
const counted: WOD = {
  ...wod('4', '2026-11-30', true),
  coach_note: 'Échauffe-toi bien.',
};
const wods = [
  wod('1', '2026-12-01'),
  wod('2', '2026-12-04'),
  wod('3', '2026-12-05', true),
  counted,
  // Its week locked: the server says it no longer changes.
  { ...wod('5', '2026-11-25', true), editable: false },
];
const [past, later, scored, , locked] = wods;
if (!past || !later || !scored || !locked) throw new Error('No mock WOD');

let opened: ReturnType<typeof createMemoryRouter>;
function open(
  path: string,
  shown = challenge,
  listed = wods,
  queryClient = createTestQueryClient(),
) {
  const sent = vi.fn((body: unknown) => body);
  server.use(
    http.get('*/api/v1/challenges/:challengeId', () => HttpResponse.json(shown)),
    http.get('*/api/v1/challenges/:challengeId/wods', () => HttpResponse.json({ wods: listed })),
    http.patch('*/api/v1/challenges/:challengeId/wods/:wodId', async ({ request, params }) => {
      sent({ wodId: params.wodId, body: await request.json() });
      return HttpResponse.json(past);
    }),
  );
  opened = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <AppProviders
      auth={createFakeAuth({ isAuthenticated: true, user: { id: 'auth0|1' } })}
      queryClient={queryClient}
    >
      <RouterProvider router={opened} />
    </AppProviders>,
  );
  return sent;
}

// Opens the exercise `number`, read back folded (SC-WEB-462).
async function unfold(number: number) {
  fireEvent.click(
    await screen.findByRole('button', { name: new RegExp(`^${number}\\. `), expanded: false }),
  );
}

describe('WodEdit', () => {
  // Every page imported once, before any wait starts: the lazy routes, and
  // AppShell's preloadPages, would otherwise import them all during the first
  // tests, past their 1 s waits on a loaded machine (SC-WEB-478).
  beforeAll(() => Promise.all(Object.values(pages).map((load) => load())));
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-02T15:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('links its creators to the change of each WOD of this week, scored or not', async () => {
    open(programPath);
    const links = await screen.findAllByRole('link', { name: /^Modifier le WOD / });
    expect(links.map((link) => link.getAttribute('href'))).toEqual(
      [counted, past, later, scored].map(({ id }) => `${programPath}/${id}/edit`),
    );
    expect(links[1]).toHaveAccessibleName('Modifier le WOD Fran 1');
    expect(links[1]).toHaveTextContent('Modifier');
  });

  it('links its creators to the copy of each WOD of this week, scored or not', async () => {
    open(programPath);
    const links = await screen.findAllByRole('link', { name: /^Dupliquer le WOD / });
    expect(links.map((link) => link.getAttribute('href'))).toEqual(
      [counted, past, later, scored].map(({ id }) => `${programPath}/new?from=${id}`),
    );
    expect(links[1]).toHaveAccessibleName('Dupliquer le WOD Fran 1');
  });

  it('links no change to a WOD the server says no longer changes, whatever the time', async () => {
    // Of this week, before its locks_at: the server alone decides.
    open(programPath, challenge, [past, { ...later, editable: false }, scored, counted, locked]);
    expect(await screen.findAllByRole('link', { name: /^Modifier le WOD / })).toHaveLength(3);
    expect(screen.queryByRole('link', { name: 'Modifier le WOD Fran 2' })).not.toBeInTheDocument();
  });

  it('keeps a scored WOD of last week changeable while the server says so', async () => {
    // Monday 1 a.m. in Montréal: week 1 is over, not locked yet (`editable`).
    vi.setSystemTime(new Date('2026-11-30T06:00:00Z'));
    open(programPath, challenge, [...wods.slice(0, 4), { ...locked, editable: true }]);
    await screen.findByText('Fran 1');
    fireEvent.click(screen.getByRole('button', { name: 'S1' }));
    fireEvent.click(await screen.findByRole('link', { name: 'Modifier le WOD Fran 5' }));
    expect(await screen.findByLabelText('Jour')).toBeDisabled();
  });

  it('locks the day and the format of a WOD with a result that counts, its texts still free', async () => {
    const sent = open(`${programPath}/${counted.id}/edit`);
    const day = await screen.findByLabelText('Jour');
    expect(day).toBeDisabled();
    expect(day).toHaveAccessibleDescription(
      /Un résultat de ce WOD compte déjà\u00a0: le jour ne change plus/,
    );
    expect(screen.queryByRole('button', { name: /^Supprimer/ })).not.toBeInTheDocument();
    expect(
      screen.getByText(/Un résultat de ce WOD compte déjà : il ne se supprime plus/),
    ).toBeInTheDocument();
    const formats = screen.getByRole('group', { name: 'Type du WOD' });
    expect(formats).toHaveAccessibleDescription(
      /Un résultat de ce WOD compte déjà\u00a0: son type ne change plus\.$/,
    );
    expect(within(formats).getByRole('radio', { name: 'For Time' })).toBeChecked();
    within(formats)
      .getAllByRole('radio')
      .forEach((radio) => expect(radio).toBeDisabled());
    // Its title and coach note still change.
    fireEvent.change(screen.getByRole('textbox', { name: 'Nom du WOD (facultatif)' }), {
      target: { value: ' Fran revu ' },
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'Note du coach (facultatif)' }), {
      target: { value: 'Garde un rythme\nrégulier.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(opened.state.location.pathname).toBe(programPath));
    expect(sent).toHaveBeenCalledWith({
      wodId: counted.id,
      body: {
        format: 'for_time',
        day: '2026-11-30',
        title: 'Fran revu',
        coach_note: 'Garde un rythme\nrégulier.',
        parts: thrusters,
      },
    });
  });

  it('opens a WOD with its coach note and no nature, and sends none once emptied', async () => {
    const sent = open(`${programPath}/${counted.id}/edit`);
    const note = await screen.findByRole('textbox', { name: 'Note du coach (facultatif)' });
    expect(note).toHaveValue('Échauffe-toi bien.');
    // A WOD has no nature any more (Q-X).
    expect(screen.queryByRole('group', { name: /Nature/ })).not.toBeInTheDocument();
    fireEvent.change(note, { target: { value: ' ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(sent).toHaveBeenCalled());
    expect(sent.mock.calls[0]?.[0]).toMatchObject({ body: { title: counted.title } });
    expect(sent.mock.calls[0]?.[0]).not.toHaveProperty('body.kind');
    expect(sent.mock.calls[0]?.[0]).not.toHaveProperty('body.coach_note');
  });

  it('says under the coach note what the server refuses, focused', async () => {
    open(`${programPath}/${later.id}/edit`);
    server.use(
      http.patch('*/api/v1/challenges/:challengeId/wods/:wodId', () =>
        HttpResponse.json(
          {
            error: {
              code: 'validation_failed',
              message: '',
              params: { fields: 'coach_note' },
            },
          },
          { status: 400 },
        ),
      ),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Enregistrer' }));

    const note = screen.getByRole('textbox', { name: 'Note du coach (facultatif)' });
    await waitFor(() => expect(note).toHaveAccessibleDescription(/./));
    expect(note).toHaveFocus();
  });

  it('locks the time given of a scored AMRAP, still sent', async () => {
    const amrap: WOD = {
      ...wod('6', '2026-12-06', true),
      format: 'amrap',
      duration_seconds: 1230,
      scoring: 'rounds_reps',
    };
    const sent = open(`${programPath}/${amrap.id}/edit`, challenge, [...wods, amrap]);
    const given = within(await screen.findByRole('group', { name: 'Temps imparti' }));
    const minutes = given.getByRole('textbox', { name: 'Minutes' });
    expect(minutes).toBeDisabled();
    expect(minutes).toHaveValue('20');
    expect(given.getByRole('textbox', { name: 'Secondes' })).toHaveValue('30');
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(sent).toHaveBeenCalled());
    expect(sent).toHaveBeenCalledWith({
      wodId: amrap.id,
      body: expect.objectContaining({ format: 'amrap', duration_seconds: 1230 }),
    });
  });

  it('keeps the exercises of the WOD, listed and sent back (SC-WEB-479)', async () => {
    const parts = [
      {
        rounds: 3,
        reps_scheme: [21, 15, 9],
        exercises: [
          { code: 'thruster', unit: 'reps' as const },
          { name: 'Sled push', unit: 'meters' as const },
        ],
      },
    ];
    const fran: WOD = { ...wod('6', '2026-12-06'), parts };
    const sent = open(`${programPath}/${fran.id}/edit`, challenge, [...wods, fran]);
    const field = within(await screen.findByRole('group', { name: 'Exercices' }));
    expect(field.getByRole('button', { name: /^2\. Sled push/, expanded: false })).toBeVisible();
    await unfold(1);
    expect(field.getByRole('button', { name: "Retirer l'exercice 1, Thrusters" })).toBeVisible();
    // Its reps change at each set: no quantity asked.
    expect(field.queryByRole('textbox', { name: 'Reps, hommes, Thrusters' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(sent).toHaveBeenCalled());
    expect(sent).toHaveBeenCalledWith({ wodId: fran.id, body: expect.objectContaining({ parts }) });
  });

  it('reads back the sets of a For Time and the reps of each (SC-WEB-463)', async () => {
    const parts = [
      {
        rounds: 6,
        reps_scheme: [2, 4, 6, 8, 10, 12],
        exercises: [{ code: 'thruster', unit: 'reps' as const }],
      },
    ];
    const ladder: WOD = { ...wod('6', '2026-12-06'), parts };
    const sent = open(`${programPath}/${ladder.id}/edit`, challenge, [...wods, ladder]);
    expect(await screen.findByRole('textbox', { name: 'Nombre de séries' })).toHaveValue('6');
    expect(
      screen.getByRole('checkbox', { name: /^Les reps changent à chaque série/ }),
    ).toBeChecked();
    expect(screen.getByRole('textbox', { name: 'Série 6' })).toHaveValue('12');
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(sent).toHaveBeenCalled());
    expect(sent).toHaveBeenCalledWith({
      wodId: ladder.id,
      body: expect.objectContaining({ parts }),
    });
  });

  it('reads back the scaled version of an exercise and sends it back (SC-WEB-461)', async () => {
    const parts = [
      {
        exercises: [
          {
            code: 'back_squat',
            unit: 'reps' as const,
            quantity: { men: 100 },
            load: { men: 135, women: 95, unit: 'lbs' as const },
            scaled: { name: 'Ring rows', load: { men: 95, women: 65, unit: 'lbs' as const } },
          },
        ],
      },
    ];
    const squats: WOD = { ...wod('6', '2026-12-06'), parts };
    const sent = open(`${programPath}/${squats.id}/edit`, challenge, [...wods, squats]);
    await unfold(1);
    expect(
      await screen.findByRole('combobox', { name: 'Exercice en Scaled, Back squats' }),
    ).toHaveDisplayValue('Ring rows');
    // Ring rows takes no load, but this one has one: its line stays.
    expect(
      screen.getByRole('textbox', { name: 'Charge en Scaled, femmes, Back squats' }),
    ).toHaveValue('65');
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(sent).toHaveBeenCalled());
    expect(sent).toHaveBeenCalledWith({
      wodId: squats.id,
      body: expect.objectContaining({ parts }),
    });
  });

  it('shows the load of an exercise the lists do not know (SC-WEB-459)', async () => {
    const parts = [
      {
        exercises: [
          { name: 'Sled push', unit: 'meters' as const, load: { men: 90, unit: 'kg' as const } },
        ],
      },
    ];
    const amrap: WOD = { ...wod('6', '2026-12-06'), format: 'amrap', duration_seconds: 600, parts };
    const sent = open(`${programPath}/${amrap.id}/edit`, challenge, [...wods, amrap]);
    await unfold(1);
    expect(await screen.findByRole('textbox', { name: 'Charge, hommes, Sled push' })).toHaveValue(
      '90',
    );
    expect(screen.getByRole('combobox', { name: 'Unité de la charge, Sled push' })).toHaveValue(
      'kg',
    );
    expect(screen.queryByRole('textbox', { name: 'Hauteur, hommes, Sled push' })).toBeNull();
    // Emptied as it is typed, its line stays, the focus on it.
    const load = screen.getByRole('textbox', { name: 'Charge, hommes, Sled push' });
    load.focus();
    fireEvent.change(load, { target: { value: '' } });
    expect(screen.getByRole('textbox', { name: 'Charge, hommes, Sled push' })).toHaveFocus();
    fireEvent.change(load, { target: { value: '90' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(sent).toHaveBeenCalled());
    expect(sent).toHaveBeenCalledWith({
      wodId: amrap.id,
      body: expect.objectContaining({ parts }),
    });
  });

  it('reads back an AMRAP of two parts, back to one once the first is removed (Q-AH)', async () => {
    const parts = [
      { rounds: 2, exercises: [{ code: 'row', unit: 'meters' as const }] },
      { exercises: [{ code: 'burpee', unit: 'reps' as const }] },
    ];
    const amrap: WOD = { ...wod('6', '2026-12-06'), format: 'amrap', duration_seconds: 600, parts };
    const sent = open(`${programPath}/${amrap.id}/edit`, challenge, [...wods, amrap]);
    const first = within(await screen.findByRole('region', { name: 'Partie 1' }));
    expect(first.getByRole('textbox', { name: 'Nombre de séries' })).toHaveValue('2');
    const last = within(screen.getByRole('region', { name: 'Partie 2' }));
    expect(last.getByText('Le plus de tours possible dans le temps qui reste.')).toBeVisible();
    expect(last.queryByRole('textbox', { name: 'Nombre de séries' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Retirer la partie 1' }));
    expect(screen.queryByRole('region', { name: /^Partie/ })).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Ajouter une partie avant les tours' }),
    ).toHaveFocus();
    expect(screen.getByRole('button', { name: /^1\. .*burpee$/ })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(sent).toHaveBeenCalled());
    expect(sent).toHaveBeenCalledWith({
      wodId: amrap.id,
      body: expect.objectContaining({ parts: [parts[1]] }),
    });
  });

  it('freezes the parts, sets and exercises of a WOD whose result counts, sent as read (Q-AI)', async () => {
    const parts = [
      { exercises: [{ code: 'run', unit: 'meters' as const, quantity: { men: 1000 } }] },
      {
        rounds: 3,
        exercises: [
          {
            code: 'thruster',
            unit: 'reps' as const,
            quantity: { men: 15 },
            scaled: { name: 'Ring rows' },
          },
        ],
      },
    ];
    const course: WOD = { ...wod('6', '2026-12-06', true), parts };
    const sent = open(`${programPath}/${course.id}/edit`, challenge, [...wods, course]);
    const second = within(await screen.findByRole('region', { name: 'Partie 2' }));
    expect(
      screen.getAllByText('Un résultat de ce WOD compte déjà : ses exercices ne changent plus.'),
    ).toHaveLength(2);
    for (const name of [/Ajouter une partie/, /Ajouter un exercice/, /la partie/]) {
      expect(screen.queryAllByRole('button', { name })).toEqual([]);
    }
    expect(second.getByRole('textbox', { name: 'Nombre de séries' })).toBeDisabled();
    // Still read, unfolded, its scaled version too.
    fireEvent.click(second.getByRole('button', { name: /^1\. /, expanded: false }));
    expect(second.getByRole('textbox', { name: 'Reps, hommes, Thrusters' })).toBeDisabled();
    expect(second.getByRole('textbox', { name: 'Reps, hommes, Thrusters' })).toHaveValue('15');
    expect(second.getByRole('combobox', { name: 'Exercice en Scaled, Thrusters' })).toBeDisabled();
    expect(
      second.queryAllByRole('button', { name: /^(Retirer|Dupliquer|Monter|Descendre)/ }),
    ).toEqual([]);
    // Its name still changes.
    fireEvent.change(screen.getByRole('textbox', { name: /Nom du WOD/ }), {
      target: { value: 'Course' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(sent).toHaveBeenCalled());
    expect(sent).toHaveBeenCalledWith({
      wodId: course.id,
      body: expect.objectContaining({ title: 'Course', parts }),
    });
  });

  it('locks the time cap of a scored For Time, still sent', async () => {
    const capped: WOD = { ...wod('6', '2026-12-06', true), time_cap_seconds: 600 };
    const sent = open(`${programPath}/${capped.id}/edit`, challenge, [...wods, capped]);
    const cap = within(await screen.findByRole('group', { name: 'Time cap (facultatif)' }));
    const minutes = cap.getByRole('textbox', { name: 'Minutes' });
    expect(minutes).toBeDisabled();
    expect(minutes).toHaveValue('10');
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(sent).toHaveBeenCalled());
    expect(sent).toHaveBeenCalledWith({
      wodId: capped.id,
      body: expect.objectContaining({ format: 'for_time', time_cap_seconds: 600 }),
    });
  });

  it('leaves the whole WOD free while none of its results counts', async () => {
    const capped: WOD = { ...wod('6', '2026-12-06'), time_cap_seconds: 600 };
    open(`${programPath}/${capped.id}/edit`, challenge, [...wods, capped]);
    const cap = within(await screen.findByRole('group', { name: 'Time cap (facultatif)' }));
    expect(cap.getByRole('textbox', { name: 'Minutes' })).toBeEnabled();
    within(screen.getByRole('group', { name: 'Type du WOD' }))
      .getAllByRole('radio')
      .forEach((radio) => expect(radio).toBeEnabled());
    expect(screen.getByLabelText('Jour')).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Supprimer le WOD' })).toBeInTheDocument();
    expect(screen.queryByText(/Un résultat de ce WOD compte déjà/)).not.toBeInTheDocument();
  });

  it('locks the variant and duration of a scored EMOM, still sent', async () => {
    const emom: WOD = {
      ...wod('6', '2026-12-06', true),
      format: 'emom',
      variant: 'cumulative_time',
      duration_seconds: 1200,
    };
    const sent = open(`${programPath}/${emom.id}/edit`, challenge, [...wods, emom]);
    const variants = within(await screen.findByRole('group', { name: 'Variante' }));
    const chosen = variants.getByRole('radio', { name: 'Temps cumulé' });
    expect(chosen).toBeChecked();
    expect(chosen).toBeDisabled();
    const duration = screen.getByRole('textbox', { name: 'Durée' });
    expect(duration).toBeDisabled();
    expect(duration).toHaveValue('20');
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(sent).toHaveBeenCalled());
    const settings = { format: 'emom', variant: 'cumulative_time', duration_seconds: 1200 };
    expect(sent).toHaveBeenCalledWith({ wodId: emom.id, body: expect.objectContaining(settings) });
  });

  it('locks the variant of a scored Tabata, still sent', async () => {
    const tabata: WOD = {
      ...wod('6', '2026-12-06', true),
      format: 'tabata',
      variant: 'lowest_interval',
    };
    const sent = open(`${programPath}/${tabata.id}/edit`, challenge, [...wods, tabata]);
    const variants = within(await screen.findByRole('group', { name: 'Variante' }));
    const chosen = variants.getByRole('radio', { name: 'Pire intervalle' });
    expect(chosen).toBeChecked();
    expect(chosen).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(sent).toHaveBeenCalled());
    const settings = { format: 'tabata', variant: 'lowest_interval' };
    expect(sent).toHaveBeenCalledWith({
      wodId: tabata.id,
      body: expect.objectContaining(settings),
    });
  });

  it('deletes a WOD once confirmed, then opens its week without it nor a leave warning', async () => {
    open(`${programPath}/${later.id}/edit`);
    const removed = vi.fn();
    server.use(
      http.delete('*/api/v1/challenges/:challengeId/wods/:wodId', ({ params }) => {
        removed(params.wodId);
        return new HttpResponse(null, { status: 204 });
      }),
      http.get('*/api/v1/challenges/:challengeId/wods', () =>
        HttpResponse.json({
          wods: wods.filter((entry) => !removed.mock.calls.length || entry !== later),
        }),
      ),
    );
    const title = await screen.findByRole('textbox', { name: 'Nom du WOD (facultatif)' });
    fireEvent.change(title, { target: { value: 'Grace' } });
    const button = screen.getByRole('button', { name: 'Supprimer le WOD' });
    fireEvent.click(button);
    let dialog = await screen.findByRole('dialog', { name: 'Supprimer ce WOD\u00a0?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(removed).not.toHaveBeenCalled();
    fireEvent.click(button);
    dialog = await screen.findByRole('dialog', { name: 'Supprimer ce WOD\u00a0?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Supprimer le WOD' }));
    await waitFor(() => expect(opened.state.location.pathname).toBe(programPath));
    expect(opened.state.location.state).toEqual({ week: 2 });
    expect(removed).toHaveBeenCalledWith(later.id);
    const program = await screen.findByRole('region', { name: 'Programme · Semaine 2' });
    expect(within(program).getByText('Fran 1')).toBeInTheDocument();
    expect(within(program).queryByText('Fran 2')).not.toBeInTheDocument();
  });

  it('reads the activities of the challenge again once a WOD is deleted', async () => {
    // As in the app, a list read a moment ago is not read again by itself.
    const queryClient = createTestQueryClient();
    queryClient.setDefaultOptions({ queries: { retry: false, staleTime: staleTimes.default } });
    open(`/challenges/${summary.id}/activities`, challenge, wods, queryClient);
    const read = vi.fn();
    server.use(
      http.get('*/api/v1/challenges/:challengeId/activities', () => {
        read();
        return HttpResponse.json({ items: [], next_cursor: null });
      }),
      http.delete(
        '*/api/v1/challenges/:challengeId/wods/:wodId',
        () => new HttpResponse(null, { status: 204 }),
      ),
    );
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1));

    await act(() => opened.navigate(`${programPath}/${later.id}/edit`));
    fireEvent.click(await screen.findByRole('button', { name: 'Supprimer le WOD' }));
    const dialog = await screen.findByRole('dialog', { name: 'Supprimer ce WOD\u00a0?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Supprimer le WOD' }));
    await waitFor(() => expect(opened.state.location.pathname).toBe(programPath));
    expect(read).toHaveBeenCalledTimes(1);

    await act(() => opened.navigate(`/challenges/${summary.id}/activities`));
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
  });

  it('refuses to delete the WOD scored meanwhile, and says why', async () => {
    open(`${programPath}/${later.id}/edit`);
    const button = await screen.findByRole('button', { name: 'Supprimer le WOD' });
    const reloaded = wods.map((entry) => (entry === later ? wod('2', later.day, true) : entry));
    const challengeLoaded = vi.fn();
    server.use(
      http.delete('*/api/v1/challenges/:challengeId/wods/:wodId', () =>
        HttpResponse.json({ error: { code: 'wod_scored', message: '' } }, { status: 422 }),
      ),
      http.get('*/api/v1/challenges/:challengeId/wods', () =>
        HttpResponse.json({ wods: reloaded }),
      ),
      http.get('*/api/v1/challenges/:challengeId', () => {
        challengeLoaded();
        return HttpResponse.json(challenge);
      }),
    );
    fireEvent.click(button);
    const dialog = await screen.findByRole('dialog', { name: 'Supprimer ce WOD\u00a0?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Supprimer le WOD' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Un résultat de ce WOD compte déjà : il ne se supprime plus.',
    );
    expect(
      await screen.findByText(/Un résultat de ce WOD compte déjà : il ne se supprime plus/),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Supprimer/ })).not.toBeInTheDocument();
    expect(challengeLoaded).not.toHaveBeenCalled();
  });

  it.each([
    ['delete', 'Supprimer le WOD'],
    ['patch', 'Enregistrer'],
  ] as const)(
    'reloads the challenge after a %s refused by a week locked meanwhile',
    async (method, buttonName) => {
      open(`${programPath}/${later.id}/edit`);
      const button = await screen.findByRole('button', { name: buttonName });
      const reloaded = wods.map((entry) =>
        entry === later ? { ...later, editable: false } : entry,
      );
      let release = () => {};
      const released = new Promise<void>((resolve) => (release = resolve));
      server.use(
        http[method]('*/api/v1/challenges/:challengeId/wods/:wodId', () =>
          HttpResponse.json({ error: { code: 'week_locked', message: '' } }, { status: 422 }),
        ),
        http.get('*/api/v1/challenges/:challengeId/wods', () =>
          HttpResponse.json({ wods: reloaded }),
        ),
        http.get('*/api/v1/challenges/:challengeId', async () => {
          await released;
          return HttpResponse.json(challenge);
        }),
      );
      // Its week locks (Monday 7 a.m. in Montréal) while the page is open.
      vi.setSystemTime(new Date('2026-12-07T12:01:00Z'));
      fireEvent.click(button);
      if (method === 'delete') {
        const dialog = await screen.findByRole('dialog', { name: 'Supprimer ce WOD\u00a0?' });
        fireEvent.click(within(dialog).getByRole('button', { name: buttonName }));
      }
      // Its week locked, the WOD never reads as scored, challenge back or not.
      await expect(
        screen.findByText(/Un résultat de ce WOD compte déjà/, {}, { timeout: 300 }),
      ).rejects.toThrow();
      release();
      expect(
        await screen.findByText('Ce WOD ne peut plus être modifié : sa semaine est terminée.'),
      ).toBeInTheDocument();
      expect(screen.queryByText(/Un résultat de ce WOD compte déjà/)).not.toBeInTheDocument();
    },
  );

  it('never links a participant to the change of a WOD', async () => {
    open(programPath, { ...challenge, my_role: 'participant' });
    expect(await screen.findByText('Fran 1')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Modifier/ })).not.toBeInTheDocument();
  });

  const max: WOD = {
    ...wod('6', '2026-12-03', true),
    format: 'max',
    scoring: 'max',
    max_unit: 'kg',
  };

  it('links the change of a Max, its card saying its unit', async () => {
    open(programPath, challenge, [max]);
    expect(await screen.findByRole('heading', { name: 'Max · kg' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Modifier le WOD Fran 6' })).toBeInTheDocument();
  });

  it('opens a Max with its unit, greyed with the type once a result counts, and sends it', async () => {
    const parts = [
      { rounds: 5, exercises: [{ code: 'deadlift', unit: 'reps' as const, quantity: { men: 3 } }] },
    ];
    const sent = open(`${programPath}/${max.id}/edit`, challenge, [{ ...max, parts }]);
    const unit = await screen.findByRole('group', { name: 'Résultat en' });
    expect(within(unit).getByRole('radio', { name: 'kg' })).toBeChecked();
    const preview = screen.getByRole('region', { name: 'Aperçu dans le programme' });
    expect(within(preview).getByText('Max · kg')).toBeInTheDocument();
    within(unit)
      .getAllByRole('radio')
      .forEach((radio) => expect(radio).toBeDisabled());
    expect(screen.getByRole('radio', { name: 'Max' })).toBeDisabled();
    // Its exercise, sets and reps too (Q-AI).
    expect(
      within(screen.getByRole('group', { name: 'Exercice' })).getByText('Deadlifts'),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Retirer l'exercice/ })).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Séries' })).toBeDisabled();
    expect(screen.getByRole('textbox', { name: /^Reps/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(sent).toHaveBeenCalled());
    expect(sent.mock.calls[0]?.[0]).toMatchObject({
      body: { format: 'max', max_unit: 'kg', parts },
    });
    expect(sent.mock.calls[0]?.[0]).not.toHaveProperty('body.duration_seconds');
  });

  it('keeps the unit a Max was published with, its sets, reps and start (SC-WEB-464)', async () => {
    // Box jumps in kg, published before units followed the exercise.
    const jumps: WOD = {
      ...max,
      has_counting_result: false,
      my_result_activity_id: null,
      parts: [
        {
          rounds: 5,
          exercises: [{ code: 'box_jump', unit: 'reps', quantity: { men: 3, women: 2 } }],
        },
      ],
      start_interval_seconds: 120,
    };
    const sent = open(`${programPath}/${jumps.id}/edit`, challenge, [jumps]);
    expect(await screen.findByRole('textbox', { name: 'Séries' })).toHaveValue('5');
    expect(screen.getByRole('textbox', { name: /^Reps/ })).toHaveValue('3');
    // Its unit shown, checked, beside those of its exercise once its list is read.
    const unit = within(screen.getByRole('group', { name: 'Résultat en' }));
    await waitFor(() =>
      expect(unit.getAllByRole('radio').map((radio) => radio.getAttribute('value'))).toEqual([
        'in',
        'cm',
        'kg',
      ]),
    );
    expect(unit.getByRole('radio', { name: 'kg' })).toBeChecked();
    const start = within(screen.getByRole('group', { name: 'Départ toutes les (facultatif)' }));
    expect(start.getByRole('textbox', { name: 'Minutes' })).toHaveValue('2');
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(sent).toHaveBeenCalled());
    // The women's reps, never shown for a Max, go back as read.
    expect(sent.mock.calls[0]?.[0]).toMatchObject({
      body: {
        max_unit: 'kg',
        parts: [
          {
            rounds: 5,
            exercises: [{ code: 'box_jump', unit: 'reps', quantity: { men: 3, women: 2 } }],
          },
        ],
        start_interval_seconds: 120,
      },
    });
  });

  it('says once that the exercises could not load, and tries both lists again', async () => {
    let failing = true;
    const failed = () => (failing ? failure(500) : undefined);
    server.use(http.get('*/api/v1/exercises', failed), http.get('*/api/v1/me/exercises', failed));
    const part = {
      exercises: [{ code: 'back_squat', unit: 'reps' as const, quantity: { men: 5 } }],
    };
    const squats: WOD = { ...wod('7', '2026-12-04'), parts: [part, part] };
    open(`${programPath}/${squats.id}/edit`, challenge, [squats]);

    expect(await screen.findAllByRole('alert')).toHaveLength(1);
    const firstPart = within(screen.getByRole('region', { name: 'Partie 1' }));
    fireEvent.click(firstPart.getByRole('button', { name: /^1\. / }));
    expect(
      screen.queryByRole('textbox', { name: 'Charge, hommes, Back squats' }),
    ).not.toBeInTheDocument();

    failing = false;
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(
      await screen.findByRole('textbox', { name: 'Charge, hommes, Back squats' }),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  it('offers no other unit for a Max than its own while the exercises are missing', async () => {
    let failing = true;
    server.use(http.get('*/api/v1/exercises', () => (failing ? failure(500) : undefined)));
    const squats: WOD = {
      ...max,
      has_counting_result: false,
      parts: [{ exercises: [{ code: 'back_squat', unit: 'reps' }] }],
    };
    open(`${programPath}/${squats.id}/edit`, challenge, [squats]);
    const unit = within(await screen.findByRole('group', { name: 'Résultat en' }));
    const units = () => unit.getAllByRole('radio').map((radio) => radio.getAttribute('value'));

    const retry = await screen.findByRole('button', { name: 'Réessayer' });
    expect(units()).toEqual(['kg']);
    expect(unit.getByRole('radio', { name: 'kg' })).toBeChecked();

    failing = false;
    fireEvent.click(retry);
    await waitFor(() => expect(units()).toEqual(['lbs', 'kg']));
    expect(unit.getByRole('radio', { name: 'kg' })).toBeChecked();
  });

  it('shows no empty group of units while they are unknown', async () => {
    server.use(http.get('*/api/v1/exercises', () => failure(500)));
    const squats: WOD = {
      ...wod('8', '2026-12-04'),
      parts: [{ exercises: [{ code: 'back_squat', unit: 'reps' }] }],
    };
    open(`${programPath}/${squats.id}/edit`, challenge, [squats]);
    await screen.findByRole('button', { name: 'Réessayer' });

    fireEvent.click(screen.getByRole('radio', { name: /^Max/ }));

    expect(screen.getByRole('radio', { name: /^Max/ })).toBeChecked();
    expect(screen.queryByRole('group', { name: 'Résultat en' })).not.toBeInTheDocument();
  });

  it('drops a unit the opening exercise does not offer, once back to it', async () => {
    const squats: WOD = {
      ...max,
      has_counting_result: false,
      max_unit: 'lbs',
      parts: [{ exercises: [{ code: 'back_squat', unit: 'reps' }] }],
    };
    open(`${programPath}/${squats.id}/edit`, challenge, [squats]);
    const unit = within(await screen.findByRole('group', { name: 'Résultat en' }));
    const units = () => unit.getAllByRole('radio').map((radio) => radio.getAttribute('value'));
    const swap = async (from: string, to: string) => {
      fireEvent.click(screen.getByRole('button', { name: `Retirer l'exercice 1, ${from}` }));
      fireEvent.click(await screen.findByRole('button', { name: "Choisir l'exercice" }));
      fireEvent.click(await screen.findByRole('radio', { name: to }));
      fireEvent.click(screen.getByRole('button', { name: "Ajouter l'exercice" }));
      await screen.findByRole('button', { name: `Retirer l'exercice 1, ${to}` });
    };
    await waitFor(() => expect(units()).toEqual(['lbs', 'kg']));

    await swap('Back squats', 'Box jumps');
    expect(units()).toEqual(['in', 'cm']);
    fireEvent.click(unit.getByRole('radio', { name: 'in' }));
    await swap('Box jumps', 'Back squats');

    await waitFor(() => expect(units()).toEqual(['lbs', 'kg']));
    unit.getAllByRole('radio').forEach((radio) => expect(radio).not.toBeChecked());
  });

  it('reads back a For Time started every 3 min 30, without its time cap (SC-WEB-465)', async () => {
    const monday: WOD = {
      ...wod('7', '2026-12-03'),
      parts: [
        { rounds: 5, exercises: [{ code: 'thruster', unit: 'reps', quantity: { men: 21 } }] },
      ],
      start_interval_seconds: 210,
    };
    const sent = open(`${programPath}/${monday.id}/edit`, challenge, [monday]);
    expect(await screen.findByRole('textbox', { name: 'Nombre de séries' })).toHaveValue('5');
    const start = within(screen.getByRole('group', { name: 'Départ toutes les (facultatif)' }));
    expect(start.getByRole('textbox', { name: 'Minutes' })).toHaveValue('3');
    expect(start.getByRole('textbox', { name: 'Secondes' })).toHaveValue('30');
    expect(screen.queryByRole('group', { name: 'Time cap (facultatif)' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(sent).toHaveBeenCalled());
    expect(sent.mock.calls[0]?.[0]).toMatchObject({
      body: { start_interval_seconds: 210, parts: [{ rounds: 5 }] },
    });
    expect(sent.mock.calls[0]?.[0]).not.toHaveProperty('body.time_cap_seconds');
  });

  it('offers no start to a For Time of several parts, its time cap kept (Q-AH)', async () => {
    const part = {
      rounds: 5,
      exercises: [{ code: 'thruster', unit: 'reps' as const, quantity: { men: 21 } }],
    };
    const twoParts: WOD = { ...wod('8', '2026-12-03'), parts: [part, part] };
    open(`${programPath}/${twoParts.id}/edit`, challenge, [twoParts]);
    expect(await screen.findByRole('group', { name: 'Time cap (facultatif)' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Départ toutes les (facultatif)' })).toBeNull();
  });

  it('opens a Max with its time given, greyed with the unit once a result counts, and sends it', async () => {
    const timed: WOD = { ...max, duration_seconds: 600 };
    const sent = open(`${programPath}/${timed.id}/edit`, challenge, [timed]);
    const group = await screen.findByRole('group', { name: 'Temps imparti (facultatif)' });
    const minutes = within(group).getByRole('textbox', { name: 'Minutes' });
    expect(minutes).toHaveValue('10');
    expect(minutes).toBeDisabled();
    expect(within(group).getByRole('textbox', { name: 'Secondes' })).toBeDisabled();
    const preview = screen.getByRole('region', { name: 'Aperçu dans le programme' });
    expect(within(preview).getByText(/^Max 10.min · kg$/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(sent).toHaveBeenCalled());
    expect(sent.mock.calls[0]?.[0]).toMatchObject({
      body: { format: 'max', max_unit: 'kg', duration_seconds: 600 },
    });
  });

  it('opens the WOD filled in, its past day kept, never another past day', async () => {
    const sent = open(`${programPath}/${past.id}/edit`);
    expect(await screen.findByRole('heading', { name: 'Modifier le WOD' })).toBeInTheDocument();
    const day = await screen.findByLabelText('Jour');
    expect(day).toHaveValue('2026-12-01');
    expect(
      within(day)
        .getAllByRole<HTMLOptionElement>('option')
        .map(({ value }) => value),
      // The days of other WODs too: a day takes several.
    ).toEqual(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
    expect(screen.getByRole('textbox', { name: 'Nom du WOD (facultatif)' })).toHaveValue('Fran 1');
    expect(screen.getByRole('radio', { name: 'For Time' })).toBeChecked();
    fireEvent.change(day, { target: { value: '2026-12-03' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(opened.state.location.pathname).toBe(programPath));
    expect(opened.state.location.state).toEqual({ week: 2 });
    expect(sent).toHaveBeenCalledWith({
      wodId: past.id,
      body: {
        format: 'for_time',
        day: '2026-12-03',
        title: 'Fran 1',
        parts: thrusters,
      },
    });
  });

  it('saves the WOD with its name emptied, none sent: it takes its type and day (Q-AB)', async () => {
    const sent = open(`${programPath}/${later.id}/edit`);
    const name = await screen.findByRole('textbox', { name: 'Nom du WOD (facultatif)' });
    fireEvent.change(name, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(sent).toHaveBeenCalled());
    expect(sent.mock.calls[0]?.[0]).not.toHaveProperty('body.title');
  });

  it('refuses the WOD scored meanwhile, its fields left to undo the change', async () => {
    open(`${programPath}/${later.id}/edit`);
    const button = await screen.findByRole('button', { name: 'Enregistrer' });
    const reloaded = wods.map((entry) => (entry === later ? wod('2', later.day, true) : entry));
    const challengeLoaded = vi.fn();
    server.use(
      http.patch('*/api/v1/challenges/:challengeId/wods/:wodId', () =>
        HttpResponse.json({ error: { code: 'wod_scored', message: '' } }, { status: 422 }),
      ),
      http.get('*/api/v1/challenges/:challengeId/wods', () =>
        HttpResponse.json({ wods: reloaded }),
      ),
      http.get('*/api/v1/challenges/:challengeId', () => {
        challengeLoaded();
        return HttpResponse.json(challenge);
      }),
    );
    fireEvent.click(button);
    expect(
      await screen.findByText(/^Un résultat de ce WOD compte déjà : il ne change plus de semaine/),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Jour')).toBeEnabled();
    expect(challengeLoaded).not.toHaveBeenCalled();
  });

  it('says the WOD deleted meanwhile is gone, then leaves without a warning', async () => {
    open(`${programPath}/${later.id}/edit`);
    const title = await screen.findByRole('textbox', { name: 'Nom du WOD (facultatif)' });
    server.use(
      http.patch('*/api/v1/challenges/:challengeId/wods/:wodId', () =>
        HttpResponse.json({ error: { code: 'wod_not_found', message: '' } }, { status: 404 }),
      ),
      http.get('*/api/v1/challenges/:challengeId/wods', () =>
        HttpResponse.json({ wods: wods.filter((entry) => entry !== later) }),
      ),
    );
    fireEvent.change(title, { target: { value: 'Grace' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    // The refusal says the same: the form is gone.
    await waitFor(() => expect(screen.queryByLabelText('Jour')).not.toBeInTheDocument());
    expect(screen.getByText("Ce WOD n'existe plus.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: summary.title }));
    await waitFor(() => expect(opened.state.location.pathname).toBe(`/challenges/${summary.id}`));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('asks first to leave a changed WOD only', async () => {
    open(`${programPath}/${later.id}/edit`);
    const title = await screen.findByRole('textbox', { name: 'Nom du WOD (facultatif)' });
    const [cancel] = screen.getAllByRole('link', { name: 'Annuler' });
    if (!cancel) throw new Error('No cancel link');
    fireEvent.change(title, { target: { value: 'Grace' } });
    fireEvent.click(cancel);
    const dialog = await screen.findByRole('dialog', { name: /^Quitter la saisie du WOD/ });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Continuer la saisie' }));
    // Back to its own values: nothing left to lose.
    fireEvent.change(title, { target: { value: 'Fran 2' } });
    fireEvent.click(cancel);
    await waitFor(() => expect(opened.state.location.pathname).toBe(programPath));
  });

  // A WOD of the next week, not the current one.
  const nextWeek = {
    number: 3,
    starts_at: '2026-12-07T05:00:00Z',
    ends_at: '2026-12-14T05:00:00Z',
    locks_at: '2026-12-14T12:00:00Z',
  };
  const coming = wod('6', '2026-12-09');
  it.each([
    ['the cross of a phone', 0],
    ['the cancel link of the web', 1],
    ['the way back to the challenge', 2],
  ])('opens the week of the WOD left unsaved by %s', async (_exit, index) => {
    open(
      `${programPath}/${coming.id}/edit`,
      { ...challenge, weeks: [...challenge.weeks, nextWeek] },
      [...wods, coming],
    );
    await screen.findByLabelText('Jour');
    const exits = [
      ...screen.getAllByRole('link', { name: 'Annuler' }),
      screen.getByRole('link', { name: challenge.title }),
    ];
    const exit = exits[index];
    if (!exit) throw new Error('No exit link');
    fireEvent.click(exit);
    await waitFor(() => expect(opened.state.location.pathname).toBe(programPath));
    expect(opened.state.location.state).toEqual({ week: 3 });
    // Scoped to the program: the form's preview, still mounted until React
    // commits the new page, shows the same WOD name (SC-WEB-478).
    const program = await screen.findByRole('region', { name: 'Programme · Semaine 3' });
    expect(within(program).getByText('Fran 6')).toBeInTheDocument();
  });

  it('opens again the week a WOD was being added from, once left', async () => {
    open(programPath);
    await screen.findByText('Fran 1');
    fireEvent.click(screen.getByRole('button', { name: 'S1' }));
    fireEvent.click(await screen.findByRole('link', { name: 'Ajouter un WOD' }));
    await screen.findByLabelText('Jour');
    const [cancel] = screen.getAllByRole('link', { name: 'Annuler' });
    if (!cancel) throw new Error('No cancel link');
    fireEvent.click(cancel);
    await waitFor(() => expect(opened.state.location.pathname).toBe(programPath));
    expect(opened.state.location.state).toEqual({ week: 1 });
    const program = await screen.findByRole('region', { name: 'Programme · Semaine 1' });
    expect(within(program).getByText('Fran 5')).toBeInTheDocument();
  });

  it.each([
    ['a missing WOD', '00000000-0000-4000-8000-000000000009', "Ce WOD n'existe plus."],
    [
      'a WOD of a locked week',
      locked.id,
      'Ce WOD ne peut plus être modifié : sa semaine est terminée.',
    ],
  ])('refuses %s, the title kept', async (_case, id, message) => {
    open(`${programPath}/${id}/edit`);
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Modifier le WOD');
    expect(screen.queryByLabelText('Jour')).not.toBeInTheDocument();
  });

  it('speaks English', async () => {
    server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language: 'en' })));
    open(`${programPath}/${counted.id}/edit`);
    expect(await screen.findByRole('heading', { name: 'Edit the WOD' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Save' })).toBeInTheDocument();
    expect(screen.getByText(/the day can't change anymore/)).toBeInTheDocument();
    expect(screen.getByText(/it can't be deleted anymore/)).toBeInTheDocument();
    expect(screen.getByText(/^A result of this WOD already counts: its type/)).toBeInTheDocument();
  });

  it('names the link in English', async () => {
    server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language: 'en' })));
    open(programPath);
    expect(await screen.findByRole('link', { name: 'Edit the WOD Fran 1' })).toHaveTextContent(
      'Edit',
    );
  });
});
