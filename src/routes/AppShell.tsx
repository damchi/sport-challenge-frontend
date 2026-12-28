import { useEffect } from 'react';
import { matchPath, Outlet, useLocation, useMatches } from 'react-router';
import { MainNav } from '../components/MainNav';
import { Page } from '../components/Page';
import { LoadingState } from '../components/states/LoadingState';
import { inBackground } from '../lib/background';
import { isWithin, usePendingPath } from '../lib/pendingNavigation';
import { preloadPages } from './pages';
import { isRouteHandle, usePageKey } from './routeHandle';

/**
 * Pages of the signed-in app, with the main navigation first in the page
 * (keyboard order), shown at the top of a large screen and fixed at the
 * bottom of a phone. While the code of the next page loads (pages are
 * loaded on demand, and preloaded once signed in), the page gives way to the
 * loading state. Within a challenge, its sections swap below its header
 * instead (ChallengeDetailView): the page stays. The shell stays across
 * navigations; the page below starts afresh when another one opens (another
 * challenge too), not between its sections.
 */
export function AppShell() {
  const pending = usePendingPath();
  const page = usePageKey();
  const challenge = matchPath(
    { path: '/challenges/:challengeId', end: false },
    useLocation().pathname,
  );
  // Not from a page of its own below the challenge's address (a WOD's).
  const inSections = useMatches().some(
    ({ handle }) => isRouteHandle(handle) && handle.sections === true,
  );
  const loading =
    pending !== undefined &&
    !(inSections && challenge && isWithin(pending, challenge.pathnameBase));
  // Signed in, past the profile: the code of the other pages comes in the
  // background. A signed-out visitor, sent to sign in, downloads none of it,
  // only the code of the page asked for (loaded before RequireAuth renders).
  useEffect(() => inBackground(preloadPages), []);
  return (
    <div className="min-h-dvh">
      <MainNav />
      {/* Room for the fixed bottom bar on a phone. */}
      <div className="pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-0">
        {loading ? (
          <Page>
            <LoadingState />
          </Page>
        ) : (
          <Outlet key={page} />
        )}
      </div>
    </div>
  );
}
