import { useTranslation } from 'react-i18next';
import { ChevronLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { ApiError } from '../../api/errors';
import { useParticipantActivities } from '../../api/hooks/useActivities';
import { useChallenge, useLeaderboard } from '../../api/hooks/useChallenges';
import { useFetchAllPages } from '../../api/hooks/useFetchAllPages';
import { useMe } from '../../api/hooks/useMe';
import { LoadMore } from '../../components/LoadMore';
import { PageSizeChoice } from '../../components/PageSizeChoice';
import { EmptyState } from '../../components/states/EmptyState';
import { ErrorState } from '../../components/states/ErrorState';
import { LoadingState } from '../../components/states/LoadingState';
import { canSeeParticipantActivities, isUserId } from '../../domain/challenge';
import { displayName } from '../../domain/displayName';
import { otherTimeZoneName } from '../../domain/format/challengeDates';
import { usePageSize } from '../../lib/pageSize';
import { ActivitiesByChallengeWeek } from './ActivitiesByChallengeWeek';
import { deviceTimeZone } from '../../domain/timeZones';

/**
 * Activities of a participant in a challenge, read only, most recent first,
 * under the week of the challenge the API gives each one,
 * 10, 50 or all of them (kept on the device), page by page, their starts in
 * the challenge's time zone (named when it is not the device's). Neither an id that cannot be one nor a user whose role
 * keeps them out (the API would answer 404) is sent to the API. Titled with
 * the participant's name, read from every category of the leaderboard (the
 * men's and women's WOD rankings leave some out; the activities route gives
 * no name), with a way back to the participants. Rendered under the challenge page, which has already loaded
 * the challenge.
 */
export function ParticipantActivities() {
  const { challengeId = '', userId } = useParams();
  const challenge = useChallenge(challengeId);
  if (!challenge.data) return null;
  if (!isUserId(userId) || !canSeeParticipantActivities(challenge.data.my_role)) {
    return <ParticipantActivitiesNotFound challengeId={challengeId} />;
  }
  return (
    <ParticipantActivitiesContent
      challengeId={challengeId}
      userId={userId}
      timeZone={challenge.data.timezone}
      currentWeek={challenge.data.current_week}
    />
  );
}

/**
 * The way back to the participants, then the title: "Tes activités" for the
 * user, "Activités de marie_92" for another, a neutral one while the name is
 * not known (leaderboard loading, or not in it).
 */
function ParticipantHeading({ challengeId, userId }: { challengeId: string; userId: string }) {
  const { t } = useTranslation();
  const leaderboard = useLeaderboard(challengeId);
  const me = useMe();
  const user = leaderboard.data?.categories
    .flatMap((category) => category.entries)
    .find((entry) => entry.user.id === userId)?.user;
  let title: ReactNode = t('participantActivities.label');
  if (userId === me.data?.id) title = t('participantActivities.mine');
  else if (user) {
    title = t('participantActivities.title', {
      name: displayName(user) ?? t('challengeDetail.participants.unnamed'),
    });
  }
  return (
    <div className="mb-4">
      <Link
        to={`/challenges/${challengeId}/participants`}
        className="-ml-2 inline-flex h-11 items-center gap-1 rounded-full px-2 text-sm font-semibold text-muted hover-fill"
      >
        <ChevronLeft aria-hidden="true" size={18} strokeWidth={2} />
        {t('participantActivities.toParticipants')}
      </Link>
      <h2 className="font-display text-lg font-bold break-words">{title}</h2>
    </div>
  );
}

function ParticipantActivitiesContent({
  challengeId,
  userId,
  timeZone,
  currentWeek,
}: {
  challengeId: string;
  userId: string;
  timeZone: string;
  /** Null before the start and after the end: no week is then "current". */
  currentWeek: number | null;
}) {
  const { t, i18n } = useTranslation();
  const [size, setSize] = usePageSize('participantActivities');
  const activities = useParticipantActivities(challengeId, userId, size);
  useFetchAllPages(activities, size === 'all');

  // Not found: the page says so with its own way back, untitled.
  const heading = <ParticipantHeading challengeId={challengeId} userId={userId} />;
  // Not a participant, or not one the user may see: the API answers the same
  // 404, and so does the page, even when a refresh finds it so after a first load.
  if (activities.error instanceof ApiError && activities.error.status === 404) {
    return <ParticipantActivitiesNotFound challengeId={challengeId} />;
  }
  const items = activities.data?.pages.flatMap((page) => page.items);
  if (items?.length === 0) {
    return (
      <>
        {heading}
        <EmptyState message={t('participantActivities.empty')} />
      </>
    );
  }

  const zone = otherTimeZoneName(timeZone, deviceTimeZone(), i18n.resolvedLanguage ?? 'fr');
  return (
    <section aria-label={t('participantActivities.label')}>
      {heading}
      {/* Kept while the list reloads in its new size (the focus stays on it);
          hidden when the list failed. */}
      {(items || activities.isPending) && (
        <div className="mb-4">
          <PageSizeChoice size={size} onChange={setSize} />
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

/**
 * No activities to show. The same words whether the user may not see them
 * or the participant never joined: the page never tells which.
 */
function ParticipantActivitiesNotFound({ challengeId }: { challengeId: string }) {
  const { t } = useTranslation();
  return (
    <EmptyState
      message={t('participantActivities.notFound')}
      action={
        <Link
          to={`/challenges/${challengeId}/participants`}
          className="inline-flex h-11 items-center font-bold text-accent underline underline-offset-4 hover-link"
        >
          {t('participantActivities.toParticipants')}
        </Link>
      }
    />
  );
}
