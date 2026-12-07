import type { OverallEntry } from '../../api/hooks/useChallenges';

/** Whether the participant has a medal of the overall ranking. */
export const hasMedal = (entry: OverallEntry) => entry.gold + entry.silver + entry.bronze > 0;

/**
 * The width of a medal's column in a row (a dot and up to two digits), the
 * same for its heading above the rows of « Suite du classement », which only
 * lines up with them while both keep it.
 */
export const MEDAL_COLUMN = 'w-8 justify-end text-right';
