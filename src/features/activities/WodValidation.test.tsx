import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import type { ActivityCreate } from '../../api/hooks/useActivities';
import {
  mockChallengeDetail,
  mockChallenges,
  mockCrossfitChallengeId,
  mockWods,
} from '../../mocks/handlers';
import { server } from '../../mocks/server';
import { AppProviders } from '../../test/AppProviders';
import { createFakeAuth } from '../../test/fakeAuth';
import { failure } from '../../test/refresh';
import { WodValidation } from './WodValidation';

const summary = mockChallenges.find(({ id }) => id === mockCrossfitChallengeId);
const fran = mockWods.find(({ title }) => title === 'Fran');
if (!summary || !fran) throw new Error('No mock CrossFit challenge');
const challenge = mockChallengeDetail(summary);

// Of the week of Monday 16 November, that of Fran, its lock on the 23rd at 7 am.
const boxJump = {
  ...fran,
  id: '00000000-0000-4000-8000-0000000000d1',
  day: '2026-11-16',
  title: 'Box jump',
  format: 'max' as const,
  time_cap_seconds: null,
  max_unit: 'in' as const,
  scoring: 'max' as const,
};
// Friday 20 November, 18:00 in Montréal.
const NOW = '2026-11-20T23:00:00Z';

function Program() {
  const { state } = useLocation() as { state: unknown };
  return <p>Programme {JSON.stringify(state)}</p>;
}

function open({
  wod = boxJump.id,
  from = mockCrossfitChallengeId,
  now = NOW,
}: { wod?: string; from?: string; now?: string } = {}) {
  const router = createMemoryRouter(
    [
      {
        path: '/activities/new',
        element: <WodValidation now={() => new Date(now)} deviceTimeZone="America/Montreal" />,
      },
      { path: '/challenges/:challengeId/program', element: <Program /> },
    ],
    { initialEntries: [`/activities/new?from=${from}&wod=${wod}`] },
  );
  render(
    <AppProviders auth={createFakeAuth({ isAuthenticated: true, user: { id: 'auth0|1' } })}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
}

const field = (name: string | RegExp) => screen.getByRole('textbox', { name });
const type = (name: string | RegExp, value: string) => {
  fireEvent.change(field(name), { target: { value } });
  fireEvent.blur(field(name));
};
const start = () => [
  screen.getByLabelText<HTMLInputElement>('Date').value,
  (field('Heure de début') as HTMLInputElement).value,
  (field('Minutes de début') as HTMLInputElement).value,
];
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Valider le WOD' }));

/** Answers the recording with `respond`, keeping each request's body. */
function recordWith(respond: (body: ActivityCreate) => Response) {
  const sent: ActivityCreate[] = [];
  server.use(
    http.post('*/api/v1/activities', async ({ request }) => {
      const body = (await request.json()) as ActivityCreate;
      sent.push(body);
      return respond(body);
    }),
  );
  return sent;
}

describe('WodValidation', () => {
  beforeEach(() => {
    server.use(
      http.get('*/api/v1/challenges/:challengeId', () => HttpResponse.json(challenge)),
      http.get('*/api/v1/challenges/:challengeId/wods', () =>
        HttpResponse.json({ wods: [boxJump, fran] }),
      ),
    );
  });

  it('asks for the result and the duration only, then leads back to the week of the program', async () => {
    const sent = recordWith(() =>
      HttpResponse.json({ id: 'a1', contributions: [] }, { status: 201 }),
    );
    open();

    expect(await screen.findByRole('checkbox', { name: 'Box jump' })).toBeChecked();
    expect(screen.getByRole('heading', { level: 1, name: 'Valider un WOD' })).toBeInTheDocument();
    expect(document.title).toBe('Valider un WOD · Olympish');
    expect(screen.queryByRole('group', { name: 'Sport' })).toBeNull();
    // Today, another day than the WOD's.
    expect(start()).toEqual(['2026-11-20', '18', '00']);
    type(/^Valeur/, '36');
    type('Heures', '1');
    submit();

    expect(await screen.findByText('Programme {"week":3}')).toBeInTheDocument();
    expect(sent).toEqual([
      {
        sport_code: 'crossfit',
        started_at: '2026-11-20T22:00:00.000Z',
        duration_seconds: 3600,
        wod_results: [expect.objectContaining({ wod_id: boxJump.id })],
      },
    ]);
  });

  it('moves the start back by the duration until it is typed', async () => {
    open();
    await screen.findByRole('checkbox', { name: 'Box jump' });
    type('Heures', '1');
    type('Minutes', '15');
    expect(start()).toEqual(['2026-11-20', '16', '45']);
    type('Heure de début', '12');
    type('Heures', '2');
    expect(start()).toEqual(['2026-11-20', '12', '45']);
  });

  it('proposes the last day of a week over but not locked, its time to type', async () => {
    open({ now: '2026-11-23T11:00:00Z' });
    expect(await screen.findByRole('checkbox', { name: 'Box jump' })).toBeChecked();
    expect(start()).toEqual(['2026-11-22', '', '']);
    type('Heures', '1');
    expect(start()).toEqual(['2026-11-22', '', '']);
  });

  it('shows the other WODs of the week on demand, one checked staying shown', async () => {
    open();
    await screen.findByRole('checkbox', { name: 'Box jump' });
    const others = screen.getByRole('button', { name: 'Valider aussi un autre WOD de la semaine' });
    expect(others).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('checkbox', { name: 'Fran' })).toBeNull();
    fireEvent.click(others);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Fran' }));
    fireEvent.click(others);
    expect(screen.getByRole('checkbox', { name: 'Fran' })).toBeChecked();
  });

  it('does not send the WOD without its result', async () => {
    const sent = recordWith(() => failure(500));
    open();
    await screen.findByRole('checkbox', { name: 'Box jump' });
    type('Heures', '1');
    submit();
    expect(await screen.findByText(/^Saisis le résultat de chaque WOD/)).toBeInTheDocument();
    expect(sent).toEqual([]);
  });

  it('sends nothing while its WODs could not load, nor once all are unchecked', async () => {
    let fails = true;
    server.use(http.get('*/api/v1/me/activities', () => (fails ? failure(500) : undefined)));
    const sent = recordWith(() => failure(500));
    open();
    const retry = await screen.findByRole('button', { name: 'Réessayer' });
    type('Heures', '1');
    submit();
    const message = "Saisis le résultat d'au moins un WOD pour valider.";
    expect(await screen.findByText(message)).toHaveFocus();
    fails = false;
    fireEvent.click(retry);
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Box jump' }));
    await waitFor(() => expect(screen.queryByText(message)).toBeNull());
    submit();
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(sent).toEqual([]);
  });

  it('opens the usual entry for a WOD already entered', async () => {
    server.use(
      http.get('*/api/v1/challenges/:challengeId/wods', () =>
        HttpResponse.json({ wods: [{ ...boxJump, my_result_activity_id: fran.id }] }),
      ),
    );
    open();
    expect(await screen.findByText(/^Ce WOD ne peut pas être validé/)).toBeInTheDocument();
  });

  it('keeps the WOD when the start leaves its week, and says why it is refused', async () => {
    recordWith(() =>
      HttpResponse.json(
        { error: { code: 'wod_other_week', message: 'Refused', params: {} } },
        { status: 422 },
      ),
    );
    open();
    await screen.findByRole('checkbox', { name: 'Box jump' });
    type(/^Valeur/, '36');
    type('Heures', '1');
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-11-13' } });
    submit();
    const result = screen.getByRole('region', { name: 'Ton résultat' });
    expect(await within(result).findByRole('alert')).toHaveTextContent(/dans une autre semaine/);
    expect(field(/^Valeur/)).toHaveValue('36');
  });

  it.each([
    ['an unknown WOD', { wod: '00000000-0000-4000-8000-0000000000ff' }],
    ['a WOD that cannot be one', { wod: '../admin' }],
    ['a challenge that cannot be one', { from: 'javascript:alert(1)' }],
    ['a locked week', { now: '2026-11-23T12:00:00Z' }],
  ])('opens the usual entry, and says so, for %s', async (_case, address) => {
    open(address);
    expect(await screen.findByText(/^Ce WOD ne peut pas être validé/)).toBeInTheDocument();
    expect(await screen.findByRole('group', { name: 'Sport' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Ajouter une activité');
    expect(screen.queryByRole('radio', { checked: true })).toBeNull();
  });

  it('opens the usual entry for a challenge not shown, and retries another failure', async () => {
    let answer = () => failure(500);
    server.use(http.get('*/api/v1/challenges/:challengeId', () => answer()));
    open();
    const retry = await screen.findByRole('button', { name: 'Réessayer' });
    answer = () =>
      HttpResponse.json(
        { error: { code: 'challenge_not_found', message: 'Failed' } },
        { status: 404 },
      );
    fireEvent.click(retry);
    await waitFor(() =>
      expect(screen.getByText(/^Ce WOD ne peut pas être validé/)).toBeInTheDocument(),
    );
  });
});
