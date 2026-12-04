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
  timezone: 'America/Montreal',
  weeks: [
    { number: 1, starts_at: '2026-11-23T05:00:00Z', ends_at: '2026-11-30T05:00:00Z' },
    { number: 2, starts_at: '2026-11-30T05:00:00Z', ends_at: '2026-12-07T05:00:00Z' },
  ],
};
const part = (editable: boolean): WOD['parts'][number] => ({
  id: crypto.randomUUID(),
  position: 1,
  description: '21-15-9',
  score_type: 'time',
  time_cap_seconds: 600,
  load_unit: null,
  editable,
});
const wod = (id: string, day: string, editable = true): WOD => ({
  id: `00000000-0000-4000-8000-00000000000${id}`,
  day,
  title: `Fran ${id}`,
  description: 'Pour le temps',
  parts: [part(editable)],
});
// A past day of this week, a later one, one with a part no longer editable.
const wods = [wod('1', '2026-12-01'), wod('2', '2026-12-04'), wod('3', '2026-12-05', false)];
const [past, later, scored] = wods;
if (!past || !later || !scored) throw new Error('No mock WOD');

let opened: ReturnType<typeof createMemoryRouter>;
function open(path: string, shown = challenge) {
  const sent = vi.fn((body: unknown) => body);
  server.use(
    http.get('*/api/v1/challenges/:challengeId', () => HttpResponse.json(shown)),
    http.get('*/api/v1/challenges/:challengeId/wods', () => HttpResponse.json({ wods })),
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

  it('links its creators to the change of each WOD still editable', async () => {
    open(programPath);
    const links = await screen.findAllByRole('link', { name: /^Modifier le WOD du/ });
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Modifier', `${programPath}/${past.id}/edit`],
      ['Modifier', `${programPath}/${later.id}/edit`],
    ]);
    expect(links[0]).toHaveAccessibleName('Modifier le WOD du mardi 1 déc.');
    // Its part already scored: shown, never changed.
    expect(screen.getByText('Fran 3')).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Modifier le WOD du samedi 5 déc.' }),
    ).not.toBeInTheDocument();
  });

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
    expect(screen.getByRole('radio', { name: 'Temps' })).toBeChecked();
    fireEvent.change(day, { target: { value: '2026-12-03' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(opened.state.location.pathname).toBe(programPath));
    expect(opened.state.location.state).toEqual({ week: 2 });
    expect(sent).toHaveBeenCalledWith({
      wodId: past.id,
      body: {
        day: '2026-12-03',
        title: 'Fran 1',
        description: 'Pour le temps',
        parts: [{ description: '21-15-9', score_type: 'time', time_cap_seconds: 600 }],
      },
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

  it('refuses the WOD scored meanwhile, the program reloaded', async () => {
    open(`${programPath}/${later.id}/edit`);
    const button = await screen.findByRole('button', { name: 'Enregistrer' });
    const reloaded = wods.map((entry) => (entry === later ? wod('2', later.day, false) : entry));
    server.use(
      http.patch('*/api/v1/challenges/:challengeId/wods/:wodId', () =>
        HttpResponse.json({ error: { code: 'wod_scored', message: '' } }, { status: 409 }),
      ),
      http.get('*/api/v1/challenges/:challengeId/wods', () =>
        HttpResponse.json({ wods: reloaded }),
      ),
    );
    fireEvent.click(button);
    expect(await screen.findByText(/Ce WOD ne peut plus être modifié/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Modifier le WOD');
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

  it.each([
    ['a missing WOD', '00000000-0000-4000-8000-000000000009', "Ce WOD n'existe plus."],
    ['a WOD no longer editable', scored.id, /Ce WOD ne peut plus être modifié/],
  ])('refuses %s, the title kept', async (_case, id, message) => {
    open(`${programPath}/${id}/edit`);
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Modifier le WOD');
    expect(screen.queryByLabelText('Jour')).not.toBeInTheDocument();
  });

  it('speaks English', async () => {
    server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language: 'en' })));
    open(`${programPath}/${later.id}/edit`);
    expect(await screen.findByRole('heading', { name: 'Edit the WOD' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Save' })).toBeInTheDocument();
  });

  it('names the link in English', async () => {
    server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language: 'en' })));
    open(programPath);
    expect(
      await screen.findByRole('link', { name: 'Edit the WOD for Tuesday, Dec 1' }),
    ).toHaveTextContent('Edit');
  });
});
