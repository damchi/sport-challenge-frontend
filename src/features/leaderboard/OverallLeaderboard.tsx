import { useTranslation } from 'react-i18next';
import { useOverallLeaderboard } from '../../api/hooks/useChallenges';
import { useFetchAllPages } from '../../api/hooks/useFetchAllPages';
import { LoadMore } from '../../components/LoadMore';
import { PageSizeChoice } from '../../components/PageSizeChoice';
import { EmptyState } from '../../components/states/EmptyState';
import { ErrorState } from '../../components/states/ErrorState';
import { LoadingState } from '../../components/states/LoadingState';
import { sharedRanks } from '../../domain/format/rank';
import type { PageSize } from '../../domain/pageSize';
import { MY_ROW, OFFSCREEN_ROW, OutRow, OverallPodiumCard, OverallRow } from './LeaderboardEntries';

/**
 * The overall ranking, by medals (README §2): its podium (the server's ranks
 * 1 to 3 with a medal, ties included), then every other participant with
 * their rank and medals, as the server orders them (medallists, then those
 * without a medal, tied), page by page like a category, the user's line on
 * screen even before its page is loaded, and apart, without a rank, those
 * who abandoned.
 */
export function OverallLeaderboard({
  challengeId,
  linked,
  myId,
  size,
  onSize,
}: {
  challengeId: string;
  /** Whether the user may open a participant's activities. */
  linked: boolean;
  myId: string | undefined;
  size: PageSize;
  onSize: (size: PageSize) => void;
}) {
  const { t } = useTranslation();
  const ranking = useOverallLeaderboard(challengeId, size);
  useFetchAllPages(ranking, size === 'all');

  const pages = ranking.data?.pages;
  const first = pages?.[0];
  // Medallists only (openapi.yaml): never one who abandoned, who has no medal.
  const podium = first?.podium ?? [];
  const loaded = [...podium, ...(pages?.flatMap((page) => page.entries) ?? [])];
  const mine = first?.me ?? null;
  // Not loaded yet: shown after the loaded lines, until its page is.
  const lines =
    mine && !loaded.some((entry) => entry.user.id === mine.user.id) ? [...loaded, mine] : loaded;
  const ranked = lines.filter((entry) => !entry.abandoned);
  const rest = ranked.filter((entry) => !podium.includes(entry));
  const out = lines.filter((entry) => entry.abandoned);
  const ties = sharedRanks(ranked.map((entry) => entry.rank));
  const rowProps = (userId: string) => ({
    me: userId === myId,
    href: linked ? `/challenges/${challengeId}/participants/${userId}` : undefined,
  });

  const empty = first !== undefined && lines.length === 0;
  return (
    <>
      {/* Kept while the ranking reloads in its new size (the focus stays on
          it); hidden when it failed or ranks no one. */}
      {(ranking.isPending || (first && !empty)) && (
        <div className="mt-4">
          <PageSizeChoice size={size} onChange={onSize} />
        </div>
      )}

      {ranking.isPending ? (
        <LoadingState />
      ) : !first ? (
        // Nothing loaded: the ranking failed (a failed "load more" keeps it).
        <div className="mt-4">
          <ErrorState error={ranking.error} onRetry={() => void ranking.refetch()} />
        </div>
      ) : empty ? (
        <div className="mt-4">
          <EmptyState message={t('leaderboard.empty')} />
        </div>
      ) : (
        <>
          {podium.length > 0 && (
            <section aria-labelledby="leaderboard-podium" className="mt-5">
              <h3 id="leaderboard-podium" className="text-sm font-bold text-muted uppercase">
                {t('leaderboard.podium')}
              </h3>
              {/* Three cards side by side at 360 px; ties add more, on a new row. */}
              <ol className="mt-2 grid grid-cols-3 gap-2">
                {podium.map((entry) => (
                  <li key={entry.user.id} className="flex min-w-0">
                    <OverallPodiumCard
                      entry={entry}
                      tied={ties.has(entry.rank ?? 0)}
                      {...rowProps(entry.user.id)}
                    />
                  </li>
                ))}
              </ol>
            </section>
          )}

          {rest.length > 0 && (
            <section aria-labelledby="leaderboard-ranking" className="mt-6">
              <h3 id="leaderboard-ranking" className="text-sm font-bold text-muted uppercase">
                {t('leaderboard.ranking')}
              </h3>
              <ol className="mt-2 grid grid-cols-1 gap-2">
                {rest.map((entry) => {
                  const props = rowProps(entry.user.id);
                  return (
                    <li key={entry.user.id} className={props.me ? MY_ROW : OFFSCREEN_ROW}>
                      <OverallRow entry={entry} tied={ties.has(entry.rank ?? 0)} {...props} />
                    </li>
                  );
                })}
              </ol>
            </section>
          )}

          {out.length > 0 && (
            <section aria-labelledby="leaderboard-out" className="mt-6">
              <h3 id="leaderboard-out" className="text-sm font-bold text-muted uppercase">
                {t('leaderboard.overall.out')}
              </h3>
              <ul className="mt-2 grid grid-cols-1 gap-2">
                {out.map((entry) => (
                  <li key={entry.user.id} className={OFFSCREEN_ROW}>
                    <OutRow entry={entry} {...rowProps(entry.user.id)} />
                  </li>
                ))}
              </ul>
            </section>
          )}

          <LoadMore
            hasMore={ranking.hasNextPage}
            loading={ranking.isFetchingNextPage}
            // While every page is read, a failed reload also stops the reading.
            failed={ranking.isFetchNextPageError || (size === 'all' && ranking.isError)}
            auto={size === 'all'}
            onLoadMore={() => void ranking.fetchNextPage()}
          />
        </>
      )}
    </>
  );
}
