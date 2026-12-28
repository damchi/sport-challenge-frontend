import { useEffect, useState } from 'react';

/**
 * The current time, read again when the user comes back to the page ("today"
 * may have changed). Tests may give a fixed one.
 */
export function useNow(givenNow?: Date): Date {
  const [now, setNow] = useState(() => givenNow ?? new Date());
  useEffect(() => {
    if (givenNow) return;
    const reread = () => {
      if (document.visibilityState === 'visible') setNow(new Date());
    };
    document.addEventListener('visibilitychange', reread);
    return () => document.removeEventListener('visibilitychange', reread);
  }, [givenNow]);
  return now;
}

/** The clock, read again every 30 s: a countdown in minutes, a deadline that passes on screen. */
export function useTickingNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}
