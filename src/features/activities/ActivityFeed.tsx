import type { InfiniteData, UseInfiniteQueryResult } from '@tanstack/react-query';
import type { ComponentProps, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../../api/errors';
import { useFetchAllPages } from '../../api/hooks/useFetchAllPages';
import { LoadMore } from '../../components/LoadMore';
import { PageSizeChoice } from '../../components/PageSizeChoice';
import { EmptyState } from '../../components/states/EmptyState';
import { ErrorState } from '../../components/states/ErrorState';
import { LoadingState } from '../../components/states/LoadingState';
import { otherTimeZoneName } from '../../domain/format/challengeDates';
import type { PageSize } from '../../domain/pageSize';
import { deviceTimeZone } from '../../domain/timeZones';
import { ActivitiesByChallengeWeek } from './ActivitiesByChallengeWeek';

type FeedActivity = ComponentProps<typeof ActivitiesByChallengeWeek>['activities'][number];

/**
 * A list of a challenge's activities, page by page (`size`, all of them read
 * one after the other), under the week the API gives each one, their starts
 * in the challenge's time zone (named when it is not the device's).
 */
export function ActivityFeed({
  activities,
  size,
  onSize,
  label,
  heading,
  empty,
  notFound,
  timeZone,
  currentWeek,
}: {
  activities: UseInfiniteQueryResult<InfiniteData<{ items: FeedActivity[] }>>;
  size: PageSize;
  onSize: (size: PageSize) => void;
  label: string;
  /** Above the list, whatever its state but not found. */
  heading?: ReactNode;
  empty: string;
  /** In place of all of it, once the API answers 404. */
  notFound: ReactNode;
  timeZone: string;
  /** Null before the start and after the end: no week is then "current". */
  currentWeek: number | null;
}) {
  const { t, i18n } = useTranslation();
  useFetchAllPages(activities, size === 'all');

  // Not a participant, or no longer visible: the API answers the same 404,
  // and so does the page, even when a refresh finds it so after a first load.
  if (activities.error instanceof ApiError && activities.error.status === 404) return notFound;
  const items = activities.data?.pages.flatMap((page) => page.items);
  if (items?.length === 0) {
    return (
      <>
        {heading}
        <EmptyState message={empty} />
      </>
    );
  }

  const zone = otherTimeZoneName(timeZone, deviceTimeZone(), i18n.resolvedLanguage ?? 'fr');
  return (
    <section aria-label={label}>
      {heading}
      {/* Kept while the list reloads in its new size (the focus stays on it);
          hidden when the list failed. */}
      {(items || activities.isPending) && (
        <div className="mb-4">
          <PageSizeChoice size={size} onChange={onSize} />
        </div>
      )}
      {activities.isPending ? (
        <LoadingState />
      ) : !items ? (
        // Nothing loaded: the whole list failed (a failed "load more" keeps it).
        <ErrorState error={activities.error} onRetry={() => void activities.refetch()} />
      ) : (
        <>
          {zone && <p className="mb-3 text-sm text-muted">{t('activities.timeZone', { zone })}</p>}
          <ActivitiesByChallengeWeek
            activities={items}
            timeZone={timeZone}
            currentWeek={currentWeek}
          />
          <LoadMore
            hasMore={activities.hasNextPage}
            loading={activities.isFetchingNextPage}
            // While every page is read, a failed reload also stops the reading.
            failed={activities.isFetchNextPageError || (size === 'all' && activities.isError)}
            auto={size === 'all'}
            onLoadMore={() => void activities.fetchNextPage()}
          />
        </>
      )}
    </section>
  );
}
