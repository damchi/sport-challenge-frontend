import type { RouteObject } from 'react-router';
import { Page } from '../components/Page';
import { LoadingState } from '../components/states/LoadingState';
import { CallbackPage } from '../pages/CallbackPage';
import { HomePage } from '../pages/HomePage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { AdminPart } from './AdminPart';
import { AppShell } from './AppShell';
import { HOME_PATH } from '../lib/paths';
import { PageBoundary } from './PageBoundary';
import { pages } from './pages';
import { ProfileGate } from './ProfileGate';
import { RequireAdmin } from './RequireAdmin';
import { RequireAuth } from './RequireAuth';
import { RootLayout } from './RootLayout';
import { RouteError } from './RouteError';
import type { RouteHandle } from './routeHandle';

const title = (titleKey: string): RouteHandle => ({ titleKey });
// Its children are sections of one page: moving between them keeps it.
const sectioned = (titleKey: string): RouteHandle => ({ titleKey, sections: true });

export const routes: RouteObject[] = [
  {
    element: <RootLayout />,
    // A page whose code fails to load, outside the shell (the shell has its
    // own); rendering errors stay in the boundary of RootLayout or PageBoundary.
    errorElement: <RouteError />,
    // While the code of the page opened first loads.
    hydrateFallbackElement: (
      <Page>
        <LoadingState />
      </Page>
    ),
    children: [
      // Public: it finishes the sign-in.
      { path: '/callback', element: <CallbackPage />, handle: title('auth.callback.title') },
      // Public, for everyone: what the app is. The challenges are at /challenges.
      // Not in pages: the signed-in app does not preload it.
      {
        path: '/',
        lazy: () => import('../pages/LandingPage').then((m) => ({ Component: m.LandingPage })),
      },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <ProfileGate />,
            children: [
              {
                path: '/onboarding',
                lazy: pages.onboarding,
                handle: title('onboarding.title'),
              },
              {
                element: <AppShell />,
                children: [
                  {
                    // Inside the shell: the navigation stays above the error page,
                    // of a code that fails to load as of a rendering error.
                    errorElement: <RouteError />,
                    element: <PageBoundary />,
                    children: [
                      { path: HOME_PATH, element: <HomePage />, handle: title('nav.challenges') },
                      {
                        path: '/challenges/new',
                        lazy: pages.challengeCreate,
                        handle: title('challengeCreate.title'),
                      },
                      {
                        // Sections of the challenge: the leaderboard is its first page.
                        path: '/challenges/:challengeId',
                        lazy: pages.challenge,
                        handle: sectioned('challengeDetail.title'),
                        children: [
                          { index: true, lazy: pages.leaderboard },
                          { path: 'program', lazy: pages.program },
                          { path: 'participants', lazy: pages.participants },
                          { path: 'participants/:userId', lazy: pages.participantActivities },
                          { path: 'activities', lazy: pages.challengeActivities },
                        ],
                      },
                      {
                        path: '/challenges/:challengeId/program/new',
                        lazy: pages.wodCreate,
                        handle: title('wodForm.heading'),
                      },
                      {
                        path: '/challenges/:challengeId/program/:wodId/edit',
                        lazy: pages.wodCreate,
                        handle: title('wodForm.editHeading'),
                      },
                      {
                        path: '/challenges/:challengeId/program/:wodId/ranking',
                        lazy: pages.wodRanking,
                        handle: title('wodRanking.title'),
                      },
                      {
                        path: '/activities',
                        lazy: pages.activities,
                        handle: title('activities.title'),
                      },
                      {
                        path: '/activities/new',
                        lazy: pages.activityCreate,
                        handle: title('activityForm.title'),
                      },
                      {
                        path: '/activities/:activityId/edit',
                        lazy: pages.activityEdit,
                        handle: title('activityEdit.title'),
                      },
                      {
                        // The token is in the fragment: never sent to the host.
                        path: '/invite',
                        lazy: pages.invite,
                        handle: title('invitationPage.title'),
                      },
                      { path: '/me', lazy: pages.profile, handle: title('nav.profile') },
                      {
                        // Admins only. Not in pages: never preloaded, its code
                        // loads once the guard has let the admin in.
                        path: '/admin',
                        element: <RequireAdmin />,
                        // Its parts load on render, and a failed `lazy` cannot
                        // try again in place: the page is loaded again.
                        errorElement: <RouteError />,
                        handle: sectioned('admin.title'),
                        children: [
                          {
                            index: true,
                            element: <AdminPart name="dashboard" />,
                            handle: title('admin.nav.dashboard'),
                          },
                          {
                            path: 'challenges',
                            element: <AdminPart name="challenges" />,
                            handle: title('admin.nav.challenges'),
                          },
                          {
                            path: 'challenges/:challengeId',
                            element: <AdminPart name="challenge" />,
                            handle: title('admin.nav.challenges'),
                          },
                          {
                            path: 'challenges/:challengeId/settings',
                            element: <AdminPart name="challengeSettings" />,
                            handle: title('admin.nav.challenges'),
                          },
                          {
                            path: 'challenges/:challengeId/wods/new',
                            element: <AdminPart name="wodCreate" />,
                            handle: title('admin.nav.challenges'),
                          },
                          {
                            path: 'challenges/:challengeId/wods/:wodId/edit',
                            element: <AdminPart name="wodEdit" />,
                            handle: title('admin.nav.challenges'),
                          },
                          {
                            path: 'users',
                            element: <AdminPart name="users" />,
                            handle: title('admin.nav.users'),
                          },
                          {
                            path: 'users/:userId',
                            element: <AdminPart name="user" />,
                            handle: title('admin.nav.users'),
                          },
                          {
                            path: 'users/:userId/activities/new',
                            element: <AdminPart name="userActivity" />,
                            handle: title('admin.nav.users'),
                          },
                          {
                            path: 'users/:userId/activities/:activityId',
                            element: <AdminPart name="userActivity" />,
                            handle: title('admin.nav.users'),
                          },
                          {
                            path: 'journal',
                            element: <AdminPart name="journal" />,
                            handle: title('admin.nav.journal'),
                          },
                        ],
                      },
                      { path: '*', element: <NotFoundPage />, handle: title('notFound.title') },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
];
