import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { ChallengeDetail, WOD } from '../../../api/hooks/useChallenges';
import { mockChallengeDetail, mockChallenges, mockMe } from '../../../mocks/handlers';
import { server } from '../../../mocks/server';
import { routes } from '../../../routes/routes';
import { AppProviders } from '../../../test/AppProviders';
import { createFakeAuth } from '../../../test/fakeAuth';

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
const part = (editable: boolean): WOD['parts'][number] => ({
  id: crypto.randomUUID(),
  position: 1,
  description: '21-15-9',
  ...{ name: null, kind: null, coach_note: null },
  editable,
});
const wod = (id: string, day: string, countingResult = false): WOD => ({
  id: `00000000-0000-4000-8000-00000000000${id}`,
  day,
  title: `Fran ${id}`,
  description: 'Pour le temps',
  kind: null,
  coach_note: null,
  format: 'for_time',
  variant: null,
  duration_seconds: null,
  time_cap_seconds: null,
  scoring: 'time',
  parts: [part(true)],
  editable: true,
  has_counting_result: countingResult,
});
// Of this week: a past day, a later one, one with a result that counts, one of
// two parts with one too; and one with one of the first week, locked.
const twoParts: WOD = {
  ...wod('4', '2026-11-30', true),
  parts: [part(true), { ...part(true), position: 2, description: '50' }],
};
const wods = [
  wod('1', '2026-12-01'),
  wod('2', '2026-12-04'),
  wod('3', '2026-12-05', true),
  twoParts,
  // Its week locked: the server says it no longer changes.
  { ...wod('5', '2026-11-25', true), parts: [part(false)], editable: false },
];
const [past, later, scored, , locked] = wods;
if (!past || !later || !scored || !locked) throw new Error('No mock WOD');

let opened: ReturnType<typeof createMemoryRouter>;
function open(path: string, shown = challenge, listed = wods) {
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
    <AppProviders auth={createFakeAuth({ isAuthenticated: true, user: { id: 'auth0|1' } })}>
      <RouterProvider router={opened} />
    </AppProviders>,
  );
  return sent;
}

describe('WodEdit', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-02T15:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('links its creators to the change of each WOD of this week, scored or not', async () => {
    open(programPath);
    const links = await screen.findAllByRole('link', { name: /^Modifier le WOD / });
    expect(links.map((link) => link.getAttribute('href'))).toEqual(
      [twoParts, past, later, scored].map(({ id }) => `${programPath}/${id}/edit`),
    );
    expect(links[1]).toHaveAccessibleName('Modifier le WOD Fran 1');
    expect(links[1]).toHaveTextContent('Modifier');
  });

  it('links no change to a WOD the server says no longer changes, whatever the time', async () => {
    // Of this week, before its locks_at: the server alone decides.
    open(programPath, challenge, [past, { ...later, editable: false }, scored, twoParts, locked]);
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

  it('locks the day, the parts and the format of a WOD with a result that counts', async () => {
    const sent = open(`${programPath}/${twoParts.id}/edit`);
    const day = await screen.findByLabelText('Jour');
    expect(day).toBeDisabled();
    expect(day).toHaveAccessibleDescription(
      /Un résultat de ce WOD compte déjà : le jour ne change plus/,
    );
    expect(
      screen.getByText(/les parties ne s'ajoutent et ne se retirent plus/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Ajouter une partie|Retirer/ }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Supprimer/ })).not.toBeInTheDocument();
    expect(
      screen.getByText(/Un résultat de ce WOD compte déjà : le WOD ne se/),
    ).toBeInTheDocument();
    const formats = screen.getByRole('group', { name: 'Type du WOD' });
    expect(formats).toHaveAccessibleDescription(
      /Un résultat de ce WOD compte déjà : son type ne change plus\.$/,
    );
    expect(within(formats).getByRole('radio', { name: 'For Time' })).toBeChecked();
    within(formats)
      .getAllByRole('radio')
      .forEach((radio) => expect(radio).toBeDisabled());
    const [first] = screen.getAllByRole('region', { name: /^Partie/ });
    if (!first) throw new Error('No part');
    // Its parts' texts and kind still change.
    const scoredFields = within(first);
    fireEvent.change(scoredFields.getByRole('textbox', { name: 'Description de la partie' }), {
      target: { value: '21-15-9 thrusters' },
    });
    fireEvent.change(scoredFields.getByRole('textbox', { name: 'Nom (facultatif)' }), {
      target: { value: ' Puis 5 tours ' },
    });
    fireEvent.click(scoredFields.getByRole('button', { name: 'Metcon' }));
    fireEvent.change(scoredFields.getByRole('textbox', { name: 'Note du coach (facultatif)' }), {
      target: { value: 'Garde un rythme\nrégulier.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(opened.state.location.pathname).toBe(programPath));
    expect(sent).toHaveBeenCalledWith({
      wodId: twoParts.id,
      body: {
        format: 'for_time',
        day: '2026-11-30',
        title: 'Fran 4',
        description: 'Pour le temps',
        parts: [
          {
            id: twoParts.parts[0]?.id,
            description: '21-15-9 thrusters',
            name: 'Puis 5 tours',
            kind: 'metcon',
            coach_note: 'Garde un rythme\nrégulier.',
          },
          { id: twoParts.parts[1]?.id, description: '50' },
        ],
      },
    });
  });

  it('opens a part with its name, kind and coach note, and sends none once emptied', async () => {
    const named: WOD = {
      ...later,
      parts: [
        {
          ...part(true),
          ...{ name: 'Minutes impaires', kind: 'strength_skill', coach_note: 'Charge lourde' },
        },
      ],
    };
    const sent = open(`${programPath}/${named.id}/edit`, challenge, [past, named]);
    const name = await screen.findByRole('textbox', { name: 'Nom (facultatif)' });
    expect(name).toHaveValue('Minutes impaires');
    const kind = screen.getByRole('button', { name: 'Strength / Skill' });
    expect(kind).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Metcon' })).toHaveAttribute('aria-pressed', 'false');
    const note = screen.getByRole('textbox', { name: 'Note du coach (facultatif)' });
    expect(note).toHaveValue('Charge lourde');
    fireEvent.change(name, { target: { value: ' ' } });
    // Pressed again, the kind is released: none chosen.
    fireEvent.click(kind);
    expect(kind).toHaveAttribute('aria-pressed', 'false');
    fireEvent.change(note, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(sent).toHaveBeenCalled());
    expect(sent.mock.calls[0]?.[0]).toMatchObject({
      body: { parts: [{ id: named.parts[0]?.id, description: '21-15-9' }] },
    });
  });

  it('says under each field of a part what the server refuses, the first one focused', async () => {
    open(`${programPath}/${later.id}/edit`);
    server.use(
      http.patch('*/api/v1/challenges/:challengeId/wods/:wodId', () =>
        HttpResponse.json(
          {
            error: {
              code: 'validation_failed',
              message: '',
              params: { fields: 'parts.0.kind,parts.0.coach_note' },
            },
          },
          { status: 400 },
        ),
      ),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Metcon' }));
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));

    const kinds = await screen.findByRole('group', { name: 'Nature (facultatif)' });
    await waitFor(() => expect(kinds).toHaveAccessibleDescription(/./));
    expect(within(kinds).getByRole('button', { name: 'Strength / Skill' })).toHaveFocus();
    expect(
      screen.getByRole('textbox', { name: 'Note du coach (facultatif)' }),
    ).toHaveAccessibleDescription(/./);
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
    expect(screen.getByRole('button', { name: 'Ajouter une partie' })).toBeInTheDocument();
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
    let dialog = await screen.findByRole('dialog', { name: 'Supprimer ce WOD ?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(removed).not.toHaveBeenCalled();
    fireEvent.click(button);
    dialog = await screen.findByRole('dialog', { name: 'Supprimer ce WOD ?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Supprimer le WOD' }));
    await waitFor(() => expect(opened.state.location.pathname).toBe(programPath));
    expect(opened.state.location.state).toEqual({ week: 2 });
    expect(removed).toHaveBeenCalledWith(later.id);
    expect(await screen.findByText('Fran 1')).toBeInTheDocument();
    expect(screen.queryByText('Fran 2')).not.toBeInTheDocument();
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
    const dialog = await screen.findByRole('dialog', { name: 'Supprimer ce WOD ?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Supprimer le WOD' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Un résultat de ce WOD compte déjà : il ne se supprime plus.',
    );
    expect(
      await screen.findByText(/Un résultat de ce WOD compte déjà : le WOD ne se/),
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
        entry === later ? { ...later, parts: [part(false)], editable: false } : entry,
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
        const dialog = await screen.findByRole('dialog', { name: 'Supprimer ce WOD ?' });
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

  it('opens the WOD filled in, its past day kept, never another past day', async () => {
    const sent = open(`${programPath}/${past.id}/edit`);
    expect(await screen.findByRole('heading', { name: 'Modifier le WOD' })).toBeInTheDocument();
    const day = await screen.findByLabelText('Jour');
    expect(day).toHaveValue('2026-12-01');
    expect(
      within(day)
        .getAllByRole<HTMLOptionElement>('option')
        .map(({ value }) => value),
    ).toEqual(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-06']);
    expect(screen.getByRole('textbox', { name: 'Nom du WOD (facultatif)' })).toHaveValue('Fran 1');
    expect(screen.getByRole('textbox', { name: 'Description de la partie' })).toHaveValue(
      '21-15-9',
    );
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
        description: 'Pour le temps',
        parts: [{ id: past.parts[0]?.id, description: '21-15-9' }],
      },
    });
  });

  it('sends the parts kept by their ids, a part added without one, a part removed not at all', async () => {
    const free: WOD = {
      ...wod('6', '2026-12-06'),
      parts: [part(true), { ...part(true), position: 2, description: '50' }],
    };
    const sent = open(`${programPath}/${free.id}/edit`, challenge, [...wods, free]);
    fireEvent.click(await screen.findByRole('button', { name: 'Retirer la partie A' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter une partie' }));
    const [, added] = screen.getAllByRole('region', { name: /^Partie/ });
    if (!added) throw new Error('No part added');
    fireEvent.change(within(added).getByRole('textbox', { name: 'Description de la partie' }), {
      target: { value: '30 burpees' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(sent).toHaveBeenCalled());
    expect(sent).toHaveBeenCalledWith({
      wodId: free.id,
      body: expect.objectContaining({
        parts: [{ id: free.parts[1]?.id, description: '50' }, { description: '30 burpees' }],
      }),
    });
  });

  it('removes the description once emptied, by sending none', async () => {
    const sent = open(`${programPath}/${later.id}/edit`);
    const description = await screen.findByRole('textbox', {
      name: 'Description du WOD (facultative)',
    });
    expect(description).toHaveValue('Pour le temps');
    fireEvent.change(description, { target: { value: ' ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(sent).toHaveBeenCalled());
    expect(sent.mock.calls[0]?.[0]).toMatchObject({ wodId: later.id, body: { title: 'Fran 2' } });
    expect(sent.mock.calls[0]?.[0]).not.toHaveProperty('body.description');
  });

  it('sends a part moved down with its id, in its new order', async () => {
    const free: WOD = {
      ...wod('6', '2026-12-06'),
      parts: [part(true), { ...part(true), position: 2, description: '50' }],
    };
    const sent = open(`${programPath}/${free.id}/edit`, challenge, [...wods, free]);
    fireEvent.click(await screen.findByRole('button', { name: 'Descendre la partie A' }));
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(sent).toHaveBeenCalled());
    expect(sent).toHaveBeenCalledWith({
      wodId: free.id,
      body: expect.objectContaining({
        parts: [
          expect.objectContaining({ id: free.parts[1]?.id, description: '50' }),
          expect.objectContaining({ id: free.parts[0]?.id, description: '21-15-9' }),
        ],
      }),
    });
  });

  it('moves a part of a WOD with a result that counts, found by its id', async () => {
    const sent = open(`${programPath}/${twoParts.id}/edit`);
    fireEvent.click(await screen.findByRole('button', { name: 'Descendre la partie A' }));
    expect(screen.getByRole('button', { name: 'Descendre la partie B' })).toHaveFocus();
    expect(await screen.findByText('Partie A devient la partie B.')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Ajouter une partie|Retirer/ }),
    ).not.toBeInTheDocument();
    const [, second] = screen.getAllByRole('region', { name: /^Partie/ });
    if (!second) throw new Error('No part');
    expect(within(second).getByRole('textbox', { name: 'Description de la partie' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(sent).toHaveBeenCalled());
    expect(sent).toHaveBeenCalledWith({
      wodId: twoParts.id,
      body: expect.objectContaining({
        parts: [
          { id: twoParts.parts[1]?.id, description: '50' },
          { id: twoParts.parts[0]?.id, description: '21-15-9' },
        ],
      }),
    });
  });

  it('shows the day taken meanwhile under the day', async () => {
    open(`${programPath}/${later.id}/edit`);
    server.use(
      http.patch('*/api/v1/challenges/:challengeId/wods/:wodId', () =>
        HttpResponse.json({ error: { code: 'wod_day_taken', message: '' } }, { status: 409 }),
      ),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Enregistrer' }));
    const day = screen.getByLabelText('Jour');
    await waitFor(() => expect(day).toHaveAccessibleDescription(/Ce jour a déjà un WOD/));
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
    expect(await screen.findByText('Fran 6')).toBeInTheDocument();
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
    expect(await screen.findByText('Fran 5')).toBeInTheDocument();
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
    open(`${programPath}/${twoParts.id}/edit`);
    expect(await screen.findByRole('heading', { name: 'Edit the WOD' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Save' })).toBeInTheDocument();
    expect(screen.getByText(/the day can't change anymore/)).toBeInTheDocument();
    expect(screen.getByText(/the WOD can't be deleted anymore/)).toBeInTheDocument();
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
