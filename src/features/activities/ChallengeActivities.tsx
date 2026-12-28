import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { useChallengeActivities } from '../../api/hooks/useActivities';
import { useChallenge } from '../../api/hooks/useChallenges';
import { EmptyState } from '../../components/states/EmptyState';
import { canSeeParticipantActivities } from '../../domain/challenge';
import { usePageSize } from '../../lib/pageSize';
import { ActivityFeed } from './ActivityFeed';

/**
 * The Activities section of a challenge: every participant's activities
 * (abandoned ones included), each with its author, in the server's order
 * (most recent first), under the week of the challenge the API gives each
 * one, 10, 50 or all of them (kept on the device), page by page, their
 * starts in the challenge's time zone (named when it is not the device's).
 * Nothing in it is a link (decision of 2026-11-21). A role that keeps the
 * user out (the API would answer 404) sends nothing. Rendered under the challenge page, which has
 * already loaded the challenge.
 */
export function ChallengeActivities() {
  const { challengeId = '' } = useParams();
  const { t } = useTranslation();
  const challenge = useChallenge(challengeId);
  if (!challenge.data) return null;
  if (!canSeeParticipantActivities(challenge.data.my_role)) return <ChallengeActivitiesNotFound />;
  return (
    <>
      <h2 className="mb-3 font-display text-lg font-bold">{t('challengeActivities.label')}</h2>
      <ChallengeActivitiesContent
        challengeId={challengeId}
        timeZone={challenge.data.timezone}
        currentWeek={challenge.data.current_week}
      />
    </>
  );
}

function ChallengeActivitiesContent({
  challengeId,
  timeZone,
  currentWeek,
}: {
  challengeId: string;
  timeZone: string;
  /** Null before the start and after the end: no week is then "current". */
  currentWeek: number | null;
}) {
  const { t } = useTranslation();
  const [size, setSize] = usePageSize('challengeActivities');
  const activities = useChallengeActivities(challengeId, size);
  return (
    <ActivityFeed
      activities={activities}
      size={size}
      onSize={setSize}
      label={t('challengeActivities.label')}
      empty={t('challengeActivities.empty')}
      notFound={<ChallengeActivitiesNotFound />}
      timeZone={timeZone}
      currentWeek={currentWeek}
    />
  );
}

/** The same words whatever keeps the user out: the section never tells which. */
function ChallengeActivitiesNotFound() {
  const { t } = useTranslation();
  return <EmptyState message={t('challengeActivities.notFound')} />;
}
