import { render, screen } from '@testing-library/react';
import i18n from 'i18next';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { queryKeys } from '../api/queryKeys';
import { mockMe } from '../mocks/handlers';
import { AppProviders } from '../test/AppProviders';
import { createFakeAuth } from '../test/fakeAuth';
import { createTestQueryClient } from '../test/render';
import { MainNav } from './MainNav';

function renderAt(path: string, isAdmin = false) {
  // The profile gate above has loaded it: not read again.
  const queryClient = createTestQueryClient();
  queryClient.setQueryDefaults(queryKeys.me, { staleTime: Infinity });
  queryClient.setQueryData(queryKeys.me, { ...mockMe, is_admin: isAdmin });
  const router = createMemoryRouter([{ path: '*', element: <MainNav /> }], {
    initialEntries: [path],
  });
  render(
    <AppProviders
      auth={createFakeAuth({ isAuthenticated: true, user: { id: 'auth0|1' } })}
      queryClient={queryClient}
    >
      <RouterProvider router={router} />
    </AppProviders>,
  );
}

const activeTab = () =>
  screen
    .getAllByRole('link')
    .filter((link) => link.getAttribute('aria-current') === 'page')
    .map((link) => link.textContent);

describe('MainNav', () => {
  it.each([
    ['/challenges', 'nav.challenges'],
    ['/challenges/', 'nav.challenges'],
    ['/challenges/c1', 'nav.challenges'],
    ['/challenges/c1/participants', 'nav.challenges'],
    ['/challenges/new', 'nav.challenges'],
    ['/activities', 'nav.activities'],
    ['/activities/new', 'nav.activities'],
    ['/activities/a1/edit', 'nav.activities'],
    ['/me', 'nav.profile'],
  ])('marks one tab as the current page on %s', (path, labelKey) => {
    renderAt(path);
    expect(activeTab()).toEqual([i18n.t(labelKey)]);
  });

  it.each(['/admin', '/admin/users/u1'])('marks the profile tab on %s for an admin', (path) => {
    renderAt(path, true);
    expect(activeTab()).toEqual([i18n.t('nav.profile')]);
  });

  it.each(['/admin', '/admin/users/u1'])('marks no tab on %s for anyone else', (path) => {
    renderAt(path);
    expect(activeTab()).toEqual([]);
  });

  it.each(['/invite', '/challengesx', '/unknown'])('marks no tab on %s', (path) => {
    renderAt(path);
    expect(activeTab()).toEqual([]);
  });
});
