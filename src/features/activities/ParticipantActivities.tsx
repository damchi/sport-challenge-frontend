import { useTranslation } from 'react-i18next';
import { ChevronLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { useParticipantActivities } from '../../api/hooks/useActivities';
import { useChallenge, useLeaderboard } from '../../api/hooks/useChallenges';
import { useMe } from '../../api/hooks/useMe';
import { EmptyState } from '../../components/states/EmptyState';
import { canSeeParticipantActivities, isUserId } from '../../domain/challenge';
import { displayName } from '../../domain/displayName';
import { usePageSize } from '../../lib/pageSize';
import { ActivityFeed } from './ActivityFeed';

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
  const { t } = useTranslation();
  const [size, setSize] = usePageSize('participantActivities');
  const activities = useParticipantActivities(challengeId, userId, size);
  return (
    <ActivityFeed
      activities={activities}
      size={size}
      onSize={setSize}
      label={t('participantActivities.label')}
      heading={<ParticipantHeading challengeId={challengeId} userId={userId} />}
      empty={t('participantActivities.empty')}
      // The page says so with its own way back, untitled.
      notFound={<ParticipantActivitiesNotFound challengeId={challengeId} />}
      timeZone={timeZone}
      currentWeek={currentWeek}
    />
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
