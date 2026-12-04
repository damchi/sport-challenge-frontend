import { Lock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { ApiError } from '../../api/errors';
import {
  useMyActivities,
  useUpdateActivity,
  type Activity,
  type ActivityCreate,
} from '../../api/hooks/useActivities';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { ErrorState } from '../../components/states/ErrorState';
import { LoadingState } from '../../components/states/LoadingState';
import { isActivityId, scoresToKeep } from '../../domain/activity';
import { activityFormValues, type ActivityCreateValues } from '../../domain/schemas/activity';
import { ActivityFormFields } from './ActivityForm';
import { ActivitySaved } from './ActivitySaved';
import { useActivityFormData } from './useActivityFormData';
import { myWodSource } from './wodSource';

// Refusals of a recorded WOD the change no longer allows: removing it lifts
// them (README backend §2.5, Q13).
const LOST_WOD = new Set(['scores_not_allowed', 'wod_other_week', 'wod_part_unavailable']);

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
 * The API gives an activity only in the user's list: it is looked for there,
 * page after page (one request per page for an old one, until the contract
 * offers a route for a single activity). It opens in the entry form while the server says it is
 * not locked; a locked one is read only and says why. Once changed, the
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
  // Every page in turn until the activity is found: by 100, whatever size
  // the list of activities shows.
  const activities = useMyActivities(undefined, 'all');
  const updateActivity = useUpdateActivity();
  const [saved, setSaved] = useState<Activity>();
  // The refusal of a recorded WOD, and the user's answer to its removal.
  const [removal, setRemoval] = useState<{ code: string; answer: (remove: boolean) => void }>();
  const loaded = useActivityFormData(deviceTimeZone, saved !== undefined);
  const activity = activities.data?.pages
    .flatMap((page) => page.items)
    .find((candidate) => candidate.id === activityId);
  const { hasNextPage, isFetchingNextPage, isError, fetchNextPage } = activities;
  const searching = !activity && hasNextPage && !isError;
  useEffect(() => {
    if (!saved && searching && !isFetchingNextPage) void fetchNextPage();
  }, [saved, searching, isFetchingNextPage, fetchNextPage]);

  if (saved) {
    return <ActivitySaved title={t('activityEdit.saved')} contributions={saved.contributions} />;
  }
  if (activities.isPending || searching) return <LoadingState />;
  if (!activity) {
    if (!activities.data || isError) {
      return <ErrorState error={activities.error} onRetry={() => void activities.refetch()} />;
    }
    return <ActivityNotFound />;
  }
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
    // Scores left out are removed: those of a challenge whose WOD is not shown
    // (another sport, another window, loading) go back as recorded, the API judges.
    const kept = scoresToKeep(
      (activity.scores ?? []).filter((score) => !wodChallenges.includes(score.challenge_id)),
    );
    const chosen = values.scores ?? [];
    const send = async (scores: NonNullable<ActivityCreate['scores']>) =>
      setSaved(
        await updateActivity.mutateAsync({
          activityId,
          activity: { ...values, ...(scores.length > 0 && { scores }) },
        }),
      );
    try {
      await send([...chosen, ...kept]);
    } catch (error) {
      // No recorded WOD sent back, nothing to remove: the refusal is another one.
      if (kept.length === 0 || !(error instanceof ApiError && LOST_WOD.has(error.code)))
        throw error;
      const { code } = error;
      const remove = await new Promise<boolean>((resolve) => setRemoval({ code, answer: resolve }));
      setRemoval(undefined);
      // Kept, the WOD is refused: the form says why and keeps the entry.
      if (!remove) throw error;
      await send(chosen);
    }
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
      <ConfirmDialog
        open={removal !== undefined}
        title={t('activityEdit.removeWod.title')}
        message={t(`activityEdit.removeWod.${removal?.code ?? 'wod_part_unavailable'}`)}
        details={<p className="mt-2">{t('activityEdit.removeWod.details')}</p>}
        confirmLabel={t('activityEdit.removeWod.confirm')}
        cancelLabel={t('activityEdit.removeWod.cancel')}
        onConfirm={() => removal?.answer(true)}
        onCancel={() => removal?.answer(false)}
        variant="danger"
      />
    </>
  );
}

/** No activity of the user with this id: never existed, or deleted. */
function ActivityNotFound() {
  const { t } = useTranslation();
  return <p className="mt-6 text-muted">{t('errors.activity_not_found')}</p>;
}
