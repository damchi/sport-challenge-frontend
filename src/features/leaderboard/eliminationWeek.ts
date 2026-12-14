import type { LeaderboardEntry } from '../../api/hooks/useChallenges';

export type Progress = NonNullable<LeaderboardEntry['elimination']>;
/** A survivor's status of the week, the server's. */
export type LiveStatus = Exclude<NonNullable<Progress['status']>, 'eliminated'>;

/** The bar's colour for each status of the week (design.md). */
export const STATUS_BARS: Record<LiveStatus, string> = {
  reached: 'bg-ok-bar',
  at_risk: 'bg-risk-bar',
  in_progress: 'bg-rank-bar',
};

/** Share of the week's minimum done, from 0 to 1 (a minimum of 0 is met). */
export function minimumShare(progress: Progress): number {
  const { distance_meters: done, minimum_meters: minimum } = progress;
  if (minimum === null) return 0;
  return minimum === 0 ? 1 : Math.min(done / minimum, 1);
}

/**
 * The total progress a survivor shows as its value in the leaderboard: the
 * server's, outside a double-or-nothing week; null otherwise (eliminated,
 * ranked by cumulated km, double or nothing), which keeps the km as value.
 */
export function progressAsValue(progress: Progress | null): number | null {
  return progress && !progress.double_or_nothing ? progress.progress_meters : null;
}

/** What a line of the elimination says of the user's week, read from the server's values. */
export type EliminationLine =
  /** Out of the ranking since that week. */
  | { kind: 'eliminated'; week: number }
  /**
   * A survivor's week against its minimum: status, meters and the bar's
   * share; `double` in a double-or-nothing week, whose minimum is the double.
   */
  | {
      kind: 'live';
      status: LiveStatus;
      done: number;
      minimum: number;
      share: number;
      double: boolean;
    }
  /** No minimum (not judged in week 1): the meters of the week alone. */
  | { kind: 'distance'; done: number };

/**
 * The line of the elimination for a participant: eliminated (the server's
 * eliminated_week), a live week (a status and a minimum), else the amount
 * of the week, the minimum being null for who is not judged in week 1. In meters, as the server
 * gives them.
 */
export function eliminationLine(progress: Progress): EliminationLine {
  if (progress.eliminated_week !== null) {
    return { kind: 'eliminated', week: progress.eliminated_week };
  }
  const status = progress.status;
  const { distance_meters: done, minimum_meters: minimum } = progress;
  if (status && status !== 'eliminated' && minimum !== null) {
    return {
      kind: 'live',
      status,
      done,
      minimum,
      share: minimumShare(progress),
      double: progress.double_or_nothing,
    };
  }
  return { kind: 'distance', done };
}
