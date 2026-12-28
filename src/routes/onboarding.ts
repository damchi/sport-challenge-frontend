import { matchPath, type Location } from 'react-router';
import { safeReturnTo } from '../lib/auth/auth';
import { HOME_PATH } from '../lib/paths';

export const ONBOARDING = '/onboarding';
const INVITE = '/invite';

/** Whether the router opens the onboarding there: /onboarding/ and /Onboarding too. */
export const isOnboarding = (pathname: string) => matchPath(ONBOARDING, pathname) !== null;

/**
 * Where a profile just completed goes: the home page, whatever page was first
 * asked for, unless onboarding broke into an invitation, which opens again
 * (its token in the fragment) to be accepted. The page asked for (`returnTo`
 * of the navigation's state) stays within the app either way.
 */
export function afterOnboarding(state: unknown): string {
  const returnTo =
    typeof state === 'object' && state !== null && 'returnTo' in state ? state.returnTo : undefined;
  const origin = window.location.origin;
  const target = safeReturnTo(returnTo, origin);
  return new URL(target, origin).pathname === INVITE ? target : HOME_PATH;
}

/**
 * The page a sign-in started from `location` comes back to: this one, but for
 * an onboarding that broke into an invitation. The state that holds the
 * invitation does not survive the redirect: the invitation itself is asked
 * for, and leads to the onboarding again.
 */
export function signInReturnTo({
  pathname,
  search,
  hash,
  state,
}: Pick<Location<unknown>, 'pathname' | 'search' | 'hash' | 'state'>): string {
  const next = isOnboarding(pathname) ? afterOnboarding(state) : HOME_PATH;
  return next === HOME_PATH ? `${pathname}${search}${hash}` : next;
}
