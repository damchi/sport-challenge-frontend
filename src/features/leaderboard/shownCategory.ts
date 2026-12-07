import type { ChallengeDetail, Leaderboard, LeaderboardEntry } from '../../api/hooks/useChallenges';

type CategoryRanking = Leaderboard['categories'][number];

/**
 * The category the leaderboard shows: the one of the address (?category=)
 * when the challenge has it, else the first one.
 */
export function shownCategory<Category extends { type: string }>(
  categories: readonly Category[],
  asked: string | null,
): Category | undefined {
  return categories.find((category) => category.type === asked) ?? categories[0];
}

/**
 * The ranking the leaderboard shows: the one of the address (?category=)
 * when the challenge has it, else the overall one when the challenge has one
 * (`hasOverall`, none in CrossFit) and it opens by default, else the first
 * category (decision of 2026-12-07).
 */
export function shownRanking<Category extends { type: string }>(
  categories: readonly Category[],
  asked: string | null,
  hasOverall: boolean,
  overallByDefault: boolean,
): Category | 'overall' | undefined {
  if (
    hasOverall &&
    (asked === 'overall' ||
      (overallByDefault && !categories.some((category) => category.type === asked)))
  ) {
    return 'overall';
  }
  return shownCategory(categories, asked);
}

/**
 * Whether the page shows « Où tu en es »: to an active participant (the
 * server's my_status) of a challenge started (the server's status). Its
 * cards then choose the leaderboard's category.
 */
export function hasStandings(challenge: ChallengeDetail): boolean {
  return challenge.my_status === 'active' && challenge.status !== 'upcoming';
}

/** The user's line in each category that has one, in the categories' order. */
export function myLines(
  categories: readonly CategoryRanking[],
  myId: string | undefined,
): { category: CategoryRanking; entry: LeaderboardEntry }[] {
  return categories.flatMap((category) => {
    const entry = category.entries.find((candidate) => candidate.user.id === myId);
    return entry ? [{ category, entry }] : [];
  });
}
