import { act, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { mockMe } from '../mocks/handlers';
import { server } from '../mocks/server';
import { AppProviders } from '../test/AppProviders';
import { createFakeAuth } from '../test/fakeAuth';
import { ProfileGate } from './ProfileGate';
import { RequireAdmin } from './RequireAdmin';
import { RootLayout } from './RootLayout';

// Counts the loads of the admin code, which arrives once `finish` is called.
const loaded = vi.hoisted(() => {
  let finish = () => {};
  const code = new Promise<void>((resolve) => (finish = resolve));
  return { count: 0, code, finish };
});
vi.mock('../pages/AdminPage', async () => {
  loaded.count += 1;
  await loaded.code;
  return { AdminPage: () => <p>Sections</p> };
});

function renderAdmin(from = '/admin') {
  const auth = createFakeAuth({ isAuthenticated: true, user: { id: 'auth0|1' } });
  const router = createMemoryRouter(
    [
      {
        element: <RootLayout />,
        children: [
          {
            element: <ProfileGate />,
            children: [
              { path: '/me', element: <h1>Profil</h1> },
              { path: '/admin', element: <RequireAdmin /> },
            ],
          },
        ],
      },
    ],
    { initialEntries: [from] },
  );
  render(
    <AppProviders auth={auth}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return router;
}

describe('RequireAdmin', () => {
  it('never loads the admin code for anyone else', async () => {
    renderAdmin();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Page introuvable' }),
    ).toBeInTheDocument();
    expect(loaded.count).toBe(0);
  });

  it('loads it for an admin, the focus on the title meanwhile and after', async () => {
    server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, is_admin: true })));
    const router = renderAdmin('/me');
    await screen.findByRole('heading', { level: 1, name: 'Profil' });
    await act(() => router.navigate('/admin'));

    const title = await screen.findByRole('heading', { level: 1, name: 'Administration' });
    expect(screen.getByText('Chargement…')).toBeInTheDocument();
    expect(title).toHaveFocus();
    loaded.finish();
    expect(await screen.findByText('Sections')).toBeInTheDocument();
    expect(title).toHaveFocus();
    expect(loaded.count).toBe(1);
  });
});
