import type { InfiniteData, UseInfiniteQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useFetchAllPages } from '../../api/hooks/useFetchAllPages';
import { LoadMore } from '../../components/LoadMore';
import { PageSizeChoice } from '../../components/PageSizeChoice';
import { EmptyState } from '../../components/states/EmptyState';
import { ErrorState } from '../../components/states/ErrorState';
import { LoadingState } from '../../components/states/LoadingState';
import type { PageSize } from '../../domain/pageSize';

/**
 * A ranking read page by page (`size`, all of them one after the other): its
 * loading, failed and empty states, then its lines (`children`) and the way
 * to more of them.
 */
export function RankingPages({
  ranking,
  size,
  onSize,
  empty,
  children,
}: {
  ranking: Omit<UseInfiniteQueryResult<InfiniteData<unknown>>, 'fetchNextPage'> & {
    fetchNextPage: () => Promise<unknown>;
  };
  size: PageSize;
  onSize: (size: PageSize) => void;
  /** What to say when it ranks no one, only then. */
  empty: string | false | undefined;
  children: ReactNode;
}) {
  useFetchAllPages(ranking, size === 'all');
  const loaded = ranking.data !== undefined;
  return (
    <>
      {/* Kept while the ranking reloads in its new size (the focus stays on
          it); hidden when it failed or ranks no one. */}
      {(ranking.isPending || (loaded && !empty)) && (
        <div className="mt-4">
          <PageSizeChoice size={size} onChange={onSize} />
        </div>
      )}
      {ranking.isPending ? (
        <div className="mt-4">
          <LoadingState />
        </div>
      ) : !loaded ? (
        // Nothing loaded: the ranking failed (a failed "load more" keeps it).
        <div className="mt-4">
          <ErrorState error={ranking.error} onRetry={() => void ranking.refetch()} />
        </div>
      ) : empty ? (
        <div className="mt-4">
          <EmptyState message={empty} />
        </div>
      ) : (
        <>
          {children}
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
