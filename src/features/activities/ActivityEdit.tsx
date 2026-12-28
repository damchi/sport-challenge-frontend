import { Lock } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { ApiError } from '../../api/errors';
import { useMyActivity, useUpdateActivity, type Activity } from '../../api/hooks/useActivities';
import { ErrorState } from '../../components/states/ErrorState';
import { LoadingState } from '../../components/states/LoadingState';
import { isActivityId, resultsToKeep } from '../../domain/activity';
import { activityFormValues, type ActivityCreateValues } from '../../domain/schemas/activity';
import { ActivityFormFields } from './ActivityForm';
import { ActivitySaved } from './ActivitySaved';
import { useActivityFormData } from './useActivityFormData';
import { useWodRemoval } from './useWodRemoval';
import { myWodSource } from './wodSource';

/**
 * Change of an activity of the address. An id that cannot be one is not
 * looked for. Tests give `now` and the device's time zone.
 */
export function ActivityEdit({
  now,
  deviceTimeZone,
}: {
  now?: () => Date;
  deviceTimeZone?: string;
}) {
  const { activityId } = useParams();
  if (!isActivityId(activityId)) return <ActivityNotFound />;
  return <ActivityEditContent activityId={activityId} now={now} deviceTimeZone={deviceTimeZone} />;
}

/**
 * The activity opens in the entry form while the server says it is not
 * locked; a locked one is read only and says why. Once changed, the
 * challenges where it now counts are shown. A recorded WOD the change no
 * longer allows is removed only once the user agrees.
 */
function ActivityEditContent({
  activityId,
  now,
  deviceTimeZone,
}: {
  activityId: string;
  now?: () => Date;
  deviceTimeZone?: string;
}) {
  const { t, i18n } = useTranslation();
  const query = useMyActivity(activityId);
  const updateActivity = useUpdateActivity();
  const [saved, setSaved] = useState<Activity>();
  const { sendKeepingWod, dialog } = useWodRemoval('activityEdit.removeWod');
  const loaded = useActivityFormData(deviceTimeZone, saved !== undefined);

  if (saved) {
    return <ActivitySaved title={t('activityEdit.saved')} contributions={saved.contributions} />;
  }
  if (query.isPending) return <LoadingState />;
  // Deleted meanwhile: said even with the one read before.
  if (query.error instanceof ApiError && query.error.code === 'activity_not_found') {
    return <ActivityNotFound />;
  }
  if (!query.data) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  const activity = query.data;
  if (activity.locked) {
    return (
      <p className="mt-6 flex max-w-md items-start gap-2 text-muted">
        <Lock aria-hidden="true" size={18} strokeWidth={2} className="mt-0.5 shrink-0" />
        {t('activities.locked')}
      </p>
    );
  }
  if (loaded.state !== 'ready') return loaded.view;

  const replace = async (values: ActivityCreateValues, wodChallenges: readonly string[]) => {
    // Results left out are removed: those of a challenge whose WOD is not
    // shown (another sport, another window, loading) go back as recorded,
    // the API judges.
    const kept = (activity.wod_results ?? []).filter(
      ({ challenge_id }) => !wodChallenges.includes(challenge_id),
    );
    const keptResults = resultsToKeep(kept);
    await sendKeepingWod(
      async (removed) => {
        const results = [
          ...(values.wod_results ?? []),
          ...keptResults.filter(({ wod_id: wodId }) => !removed.has(wodId)),
        ];
        setSaved(
          await updateActivity.mutateAsync({
            activityId,
            activity: { ...values, ...(results.length > 0 && { wod_results: results }) },
          }),
        );
      },
      kept,
      activity.contributions,
    );
  };

  return (
    <>
      <ActivityFormFields
        sports={loaded.sports}
        timeZone={loaded.timeZone}
        challengeTimeZone={loaded.challengeTimeZone}
        now={now ?? (() => new Date())}
        initialValues={activityFormValues(activity, loaded.timeZone, i18n.resolvedLanguage ?? 'fr')}
        submitKey="activityEdit.submit"
        busy={updateActivity.isPending}
        save={replace}
        weekLockedKey="activityEdit.weekLocked"
        wodSource={myWodSource}
        edited={activity}
      />
      {dialog}
    </>
  );
}

/** No activity of the user with this id: never existed, or deleted. */
function ActivityNotFound() {
  const { t } = useTranslation();
  return <p className="mt-6 text-muted">{t('errors.activity_not_found')}</p>;
}
