import { useEffect } from 'react';
import { useOutletContext } from 'react-router';

/** Tells the challenge page when the rows on screen were computed; undefined without any. */
export type TellComputedAt = (computedAt: string | undefined) => void;

/** For a ranking shown in the challenge page, whose banner says its time. */
export function useTellComputedAt(computedAt: string | undefined): void {
  const tell = useOutletContext<TellComputedAt | undefined>();
  useEffect(() => {
    tell?.(computedAt);
    return () => tell?.(undefined);
  }, [tell, computedAt]);
}
