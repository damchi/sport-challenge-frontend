import { render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { queryKeys } from '../../api/queryKeys';
import { mockMe } from '../../mocks/handlers';
import { server } from '../../mocks/server';
import { AppProviders } from '../../test/AppProviders';
import { createFakeAuth } from '../../test/fakeAuth';
import { createTestQueryClient } from '../../test/render';
import { HomeHeader } from './HomeHeader';

describe('HomeHeader', () => {
  it.each([
    ['the first name', { first_name: 'Marie', pseudo: 'marie_92' }, 'Salut Marie'],
    ['the pseudo without a first name', { first_name: null, pseudo: 'marie_92' }, 'Salut marie_92'],
    ['no one without either', { first_name: null, pseudo: null }, ''],
  ])('greets %s', async (_case, names, greeting) => {
    server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, ...names })));
    const queryClient = createTestQueryClient();
    const router = createMemoryRouter([{ path: '*', element: <HomeHeader /> }]);
    render(
      <AppProviders
        auth={createFakeAuth({ isAuthenticated: true, user: { id: 'auth0|1' } })}
        queryClient={queryClient}
      >
        <RouterProvider router={router} />
      </AppProviders>,
    );
    await waitFor(() => expect(queryClient.getQueryState(queryKeys.me)?.status).toBe('success'));

    const title = screen.getByRole('heading', { level: 1, name: 'Défis' });
    await waitFor(() => expect(title.previousElementSibling).toHaveTextContent(greeting));
    if (!greeting) expect(title.previousElementSibling).toBeEmptyDOMElement();
  });
});
