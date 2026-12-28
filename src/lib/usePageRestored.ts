import { useEffect, useEffectEvent } from 'react';

/**
 * Calls `onRestored` when the browser brings the page back from its cache (the
 * back button, from the sign-in page): its state is as it was left, a redirect
 * still under way.
 */
export function usePageRestored(onRestored: () => void): void {
  const restored = useEffectEvent((event: PageTransitionEvent) => {
    if (event.persisted) onRestored();
  });
  useEffect(() => {
    const listener = (event: PageTransitionEvent) => restored(event);
    window.addEventListener('pageshow', listener);
    return () => window.removeEventListener('pageshow', listener);
  }, []);
}
