import type { ChallengeDetail, OverallEntry } from '../../api/hooks/useChallenges';

/** Whether the participant has a medal of the overall ranking. */
export const hasMedal = (entry: OverallEntry) => entry.gold + entry.silver + entry.bronze > 0;

/**
 * The width of a medal's column in a row (a dot and up to two digits), the
 * same for its heading above the rows of « Suite du classement », which only
 * lines up with them while both keep it.
 */
export const MEDAL_COLUMN = 'w-8 justify-end text-right';

/** The color of a medal's dot (the place itself is always written too). */
export const MEDAL_COLORS = { gold: 'bg-gold', silver: 'bg-silver', bronze: 'bg-bronze' } as const;

type Medal = OverallEntry['medals'][number];

/** The medals of one week of the challenge, or of its final podium (`week` null). */
export interface MedalWeek {
  week: number | null;
  medals: Medal[];
}

/**
 * The medals grouped by week, the most recent first, the final ones last;
 * inside a week, in the server's order (from gold to bronze, then the order
 * of the categories). Nothing is counted again: only the display order changes.
 */
export function medalsByWeek(medals: readonly Medal[]): MedalWeek[] {
  const weeks = new Map<number | null, Medal[]>();
  for (const medal of medals) {
    const run = weeks.get(medal.week);
    if (run) run.push(medal);
    else weeks.set(medal.week, [medal]);
  }
  return [...weeks]
    .map(([week, weekMedals]) => ({ week, medals: weekMedals }))
    .sort((first, second) => {
      if (first.week === null) return 1;
      if (second.week === null) return -1;
      return second.week - first.week;
    });
}

/**
 * Whether the medals of a week (`week` null: the final ones) may still
 * change: the ranking was computed before the week locked, the final medals
 * staying open until the results freeze, when the last week locks (backend
 * README §2.3). Two instants of the server, never the device's clock.
 */
export function isProvisional(
  week: number | null,
  computedAt: string,
  weeks: ChallengeDetail['weeks'],
): boolean {
  const judged = week === null ? weeks.at(-1) : weeks.find((item) => item.number === week);
  return judged !== undefined && Date.parse(computedAt) < Date.parse(judged.locks_at);
}
