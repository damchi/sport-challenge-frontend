import type { components } from '../api/generated/schema';

type Leaderboard = components['schemas']['Leaderboard'];
type CategoryRanking = Leaderboard['categories'][number];
type OverallEntry = components['schemas']['OverallEntry'];

/** A category's whole ranking, as the mocks and tests write it. */
export type FullRanking = Pick<CategoryRanking, 'type' | 'ranked_count' | 'entries'>;

type CutLine = { rank: number | null; user: { id: string }; abandoned: boolean };

/** A line of a category's podium: ranks 1 to 3, a value above 0, not abandoned. */
const onCategoryPodium = (entry: CategoryRanking['entries'][number]) =>
  !entry.abandoned && entry.rank !== null && entry.rank <= 3 && (entry.value ?? 0) > 0;

/** The medals of ranks 1, 2 and 3 of a category's podium. */
const PLACES = ['gold', 'silver', 'bronze'] as const;
type Place = (typeof PLACES)[number];
const placeOf = (rank: number | null): Place =>
  rank === 1 ? 'gold' : rank === 2 ? 'silver' : 'bronze';

const medalCount = (entry: OverallEntry) => entry.gold + entry.silver + entry.bronze;

/**
 * The overall ranking as the API computes it (scoring.Overall): a medal per
 * line of a category's podium (rank 1 gold, 2 silver, 3 bronze), most golds
 * first, then silvers, then bronzes, the same three counts sharing a rank;
 * those without a medal tie after, the abandoned last without rank (nor medal
 * here: the mocks give the final medals only).
 * Every category lists the same participants here.
 */
function overallOf(categories: readonly FullRanking[]): OverallEntry[] {
  const lines = (categories[0]?.entries ?? []).map((participant) => {
    // In category order: each medal with the category of its podium.
    const won = categories.flatMap((category) =>
      category.entries
        .filter((entry) => entry.user.id === participant.user.id && onCategoryPodium(entry))
        // shortcut: the final podiums only (week null), the mocks have no weekly rankings.
        .map((entry) => ({ category: category.type, week: null, place: placeOf(entry.rank) })),
    );
    const wonAt = (place: Place) => won.filter((medal) => medal.place === place);
    return {
      rank: null,
      user: participant.user,
      gold: wonAt('gold').length,
      silver: wonAt('silver').length,
      bronze: wonAt('bronze').length,
      // From gold to bronze, then in category order.
      medals: PLACES.flatMap(wonAt),
      abandoned: participant.abandoned,
    };
  });
  const ranked = lines
    .filter((line) => !line.abandoned)
    .sort(
      (first, second) =>
        second.gold - first.gold || second.silver - first.silver || second.bronze - first.bronze,
    );
  const same = (first: OverallEntry, second: OverallEntry) =>
    first.gold === second.gold && first.silver === second.silver && first.bronze === second.bronze;
  return [
    ...ranked.map((line) => ({
      ...line,
      rank: ranked.findIndex((other) => same(other, line)) + 1,
    })),
    ...lines.filter((line) => line.abandoned),
  ];
}

/**
 * A ranking cut as the API cuts it: without `limit`, every line; with it, the
 * podium, then `limit` lines after it from `cursor` (here the index of the
 * next line). `me` is the line of `myId`, wherever it is.
 */
function cut<Entry extends CutLine>(
  entries: Entry[],
  onPodium: (entry: Entry) => boolean,
  query: URLSearchParams,
  myId: string,
) {
  const me = entries.find((entry) => entry.user.id === myId) ?? null;
  const limit = query.get('limit');
  if (limit === null) return { podium: null, entries, me, next_cursor: null };
  const from = Number(query.get('cursor') ?? 0);
  const after = entries.filter((entry) => !onPodium(entry));
  const to = from + Number(limit);
  return {
    podium: entries.filter(onPodium),
    entries: after.slice(from, to),
    me,
    next_cursor: to < after.length ? String(to) : null,
  };
}

/**
 * The leaderboard as the API answers `query` (openapi.yaml): every category,
 * or the one of `category` alone, and the overall ranking by medals, given
 * with every category or alone with `category=overall` (null with another
 * category). Each ranking is cut (see `cut`); the overall podium holds the
 * ranks 1 to 3 with a medal.
 */
export function answerLeaderboard(
  computedAt: string,
  categories: readonly FullRanking[],
  query: URLSearchParams,
  myId: string,
): Leaderboard {
  const asked = query.get('category');
  const shown = asked ? categories.filter((category) => category.type === asked) : categories;
  const overall = overallOf(categories);
  return {
    computed_at: computedAt,
    week: null,
    categories: shown.map((category) => ({
      ...category,
      ...cut(category.entries, onCategoryPodium, query, myId),
    })),
    overall:
      asked === null || asked === 'overall'
        ? {
            ranked_count: overall.filter((line) => !line.abandoned).length,
            ...cut(
              overall,
              (line) => line.rank !== null && line.rank <= 3 && medalCount(line) > 0,
              query,
              myId,
            ),
          }
        : null,
  };
}
