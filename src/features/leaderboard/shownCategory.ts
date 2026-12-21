import type {
  ChallengeDetail,
  Leaderboard,
  LeaderboardEntry,
  WodDivision,
} from '../../api/hooks/useChallenges';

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

/** The rankings of the WOD, in the server's order. */
export const WOD_DIVISIONS: readonly WodDivision[] = ['men', 'women', 'scratch'];

/** The ranking of the WOD the address asks for (?division=), if it is one. */
export function askedDivision(asked: string | null): WodDivision | undefined {
  return WOD_DIVISIONS.find((division) => division === asked);
}

/**
 * The ranking of the WOD shown: the one of the address (?division=), else the
 * first one with the user's line (`me`): their division, or the scratch
 * without one. The scratch for someone in none of them.
 */
export function shownDivision(
  categories: readonly Pick<CategoryRanking, 'type' | 'division' | 'me'>[],
  asked: string | null,
): WodDivision {
  return (
    askedDivision(asked) ??
    categories.find((category) => category.type === 'wod' && category.me)?.division ??
    'scratch'
  );
}

/**
 * The week ranked: the one of the address (?week=) when it is one of `weeks`
 * (the started ones for the WOD), else none, for the ranking in total.
 */
export function shownWeek(
  weeks: readonly { number: number }[],
  asked: string | null,
): number | undefined {
  return weeks.find(({ number }) => String(number) === asked)?.number;
}

/**
 * The ranking the leaderboard shows: the one of the address (?category=)
 * when the challenge has it, else the overall one when the challenge has one
 * (`hasOverall`, none in CrossFit), else the first category (decision of
 * 2026-12-07).
 */
export function shownRanking<Category extends { type: string }>(
  categories: readonly Category[],
  asked: string | null,
  hasOverall: boolean,
): Category | 'overall' | undefined {
  if (hasOverall && !categories.some((category) => category.type === asked)) return 'overall';
  return shownCategory(categories, asked);
}

/**
 * Whether the page shows « Où tu en es »: to an active participant (the
 * server's my_status) of a challenge started (the server's status). Its
 * cards then choose the leaderboard's ranking.
 */
export function hasStandings(challenge: ChallengeDetail): boolean {
  return challenge.my_status === 'active' && challenge.status !== 'upcoming';
}

/**
 * The user's line (`me`, given by the server) in each category that has one,
 * in the categories' order.
 */
export function myLines<Category extends { me: LeaderboardEntry | null }>(
  categories: readonly Category[],
): { category: Category; entry: LeaderboardEntry }[] {
  return categories.flatMap((category) => (category.me ? [{ category, entry: category.me }] : []));
}
