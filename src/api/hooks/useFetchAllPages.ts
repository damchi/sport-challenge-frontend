import { useEffect } from 'react';

interface PagedQuery {
  data?: { pages: readonly unknown[] };
  hasNextPage: boolean;
  isFetching: boolean;
  isError: boolean;
  fetchNextPage: () => Promise<unknown>;
}

/**
 * Reads the pages of a list one after the other while `enabled`, until the
 * last one: the list fills page by page. A failed page stops there, the pages
 * already read staying, until `fetchNextPage` is called again (a retry).
 */
export function useFetchAllPages(query: PagedQuery, enabled: boolean) {
  const { hasNextPage, isFetching, isError, fetchNextPage } = query;
  // A quick answer can be rendered at once with its fetch: the count of the
  // pages read is what tells a new page has come.
  const pages = query.data?.pages.length ?? 0;
  useEffect(() => {
    if (enabled && hasNextPage && !isFetching && !isError) void fetchNextPage();
  }, [enabled, hasNextPage, isFetching, isError, fetchNextPage, pages]);
}

interface PagedList<Item> extends PagedQuery {
  data?: { pages: readonly { items: readonly Item[] }[] };
  isPending: boolean;
  error: unknown;
  refetch: () => Promise<unknown>;
}

/**
 * Every page of a list, read one after the other while `enabled`: the items
 * already read, and whether the list is whole. A failed refresh keeps them:
 * it fails only with nothing loaded, or a page still missing.
 */
export function useAllPages<Item>(query: PagedList<Item>, enabled: boolean) {
  useFetchAllPages(query, enabled);
  const { hasNextPage, isError } = query;
  const isPending = query.isPending || (hasNextPage && !isError);
  return {
    isPending,
    isError: !isPending && (!query.data || (isError && hasNextPage)),
    error: query.error,
    refetch: () => void query.refetch(),
    items: query.data?.pages.flatMap((page) => page.items) ?? [],
    whole: query.data !== undefined && !hasNextPage,
  };
}
