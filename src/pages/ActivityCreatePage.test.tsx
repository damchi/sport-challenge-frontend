import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { AppProviders } from '../test/AppProviders';
import { createFakeAuth } from '../test/fakeAuth';
import { ActivityCreatePage } from './ActivityCreatePage';

const CHALLENGE_ID = '00000000-0000-4000-8000-000000000005';

function renderAt(path: string) {
  const router = createMemoryRouter(
    [{ path: '/activities/new', element: <ActivityCreatePage /> }],
    {
      initialEntries: [path],
    },
  );
  render(
    <AppProviders auth={createFakeAuth({ isAuthenticated: true, user: { id: 'auth0|1' } })}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
}

describe('ActivityCreatePage', () => {
  it('goes back to « Mes activités » by default', () => {
    renderAt('/activities/new');
    expect(screen.getByRole('link', { name: 'Mes activités' })).toHaveAttribute(
      'href',
      '/activities',
    );
  });

  it('opens « Valider un WOD » for the address of a WOD', () => {
    renderAt(`/activities/new?from=${CHALLENGE_ID}&wod=${CHALLENGE_ID}`);
    // While it loads: what is found depends on the date (WodValidation.test).
    expect(screen.getByRole('heading', { level: 1, name: 'Valider un WOD' })).toBeInTheDocument();
  });

  it('falls back to the usual entry for an address that cannot be a WOD', async () => {
    renderAt(`/activities/new?from=${CHALLENGE_ID}&wod=nope`);
    expect(await screen.findByText(/^Ce WOD ne peut pas être validé/)).toBeInTheDocument();
  });

  it('goes back to the challenge it was opened from', () => {
    renderAt(`/activities/new?from=${CHALLENGE_ID}`);
    expect(screen.getByRole('link', { name: 'Retour au défi' })).toHaveAttribute(
      'href',
      `/challenges/${CHALLENGE_ID}`,
    );
  });

  it.each(['../admin', 'javascript:alert(1)', `${CHALLENGE_ID}/participants`])(
    'never uses a value that cannot be a challenge: %s',
    (from) => {
      renderAt(`/activities/new?from=${encodeURIComponent(from)}`);
      expect(screen.getByRole('link', { name: 'Mes activités' })).toHaveAttribute(
        'href',
        '/activities',
      );
      expect(screen.queryByRole('link', { name: 'Retour au défi' })).toBeNull();
    },
  );
});
