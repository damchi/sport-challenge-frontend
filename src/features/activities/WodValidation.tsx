import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { ApiError } from '../../api/errors';
import { useChallenge, useWods } from '../../api/hooks/useChallenges';
import { DocumentTitle } from '../../components/DocumentTitle';
import { ErrorState } from '../../components/states/ErrorState';
import { LoadingState } from '../../components/states/LoadingState';
import { isChallengeId, weekToValidate } from '../../domain/challenge';
import { isUuid } from '../../domain/uuid';
import { ActivityForm } from './ActivityForm';
import { ActivityPageHeader } from './ActivityPageHeader';
import type { WodEntry } from './SessionWods';
import { useEntryOrigin } from './useEntryOrigin';

/**
 * « Valider un WOD » (`/activities/new?from=<challenge>&wod=<wod>`): the
 * entry of a session prefilled for that WOD. An address that cannot be one,
 * a WOD unknown, of another challenge, of a week not open or already
 * entered: the usual entry, saying so. Tests give `now` and the device's
 * time zone.
 */
export function WodValidation({
  now = () => new Date(),
  deviceTimeZone,
}: {
  now?: () => Date;
  deviceTimeZone?: string;
}) {
  const [searchParams] = useSearchParams();
  const challengeId = searchParams.get('from');
  const wodId = searchParams.get('wod');
  if (!isChallengeId(challengeId) || !isUuid(wodId))
    return <UnavailableWod now={now} deviceTimeZone={deviceTimeZone} />;
  return (
    <LoadedWod
      key={`${challengeId}/${wodId}`}
      challengeId={challengeId}
      wodId={wodId}
      now={now}
      deviceTimeZone={deviceTimeZone}
    />
  );
}

function LoadedWod({
  challengeId,
  wodId,
  now,
  deviceTimeZone,
}: {
  challengeId: string;
  wodId: string;
  now: () => Date;
  deviceTimeZone?: string;
}) {
  const { t } = useTranslation();
  const back = useEntryOrigin();
  const challenge = useChallenge(challengeId);
  const wods = useWods(challengeId);
  // Decided once, on what is loaded: the reloads that follow, the recording's
  // included, do not take the entry away, and the server judges what is sent.
  // Null: this WOD cannot be validated.
  const [entry, setEntry] = useState<WodEntry | null>();
  const queries = [challenge, wods];
  const failed = queries.filter((query) => !query.data && query.isError);
  if (entry === undefined) {
    const wod = wods.data?.find(({ id }) => id === wodId);
    const week = challenge.data && wod && weekToValidate(challenge.data, wod, now());
    if (challenge.data && wod && week) setEntry({ challenge: challenge.data, wod, week });
    // Not found: said once the queries are settled, not while they reload.
    else if (
      failed.some(({ error }) => error instanceof ApiError && error.status === 404) ||
      queries.every((query) => query.data && !query.isFetching)
    )
      setEntry(null);
  }
  if (entry === null) return <UnavailableWod now={now} deviceTimeZone={deviceTimeZone} />;
  return (
    <>
      <DocumentTitle title={`${t('wodValidation.title')} · ${t('home.title')}`} />
      <ActivityPageHeader title={t('wodValidation.title')} back={back} />
      {entry ? (
        <ActivityForm now={now} deviceTimeZone={deviceTimeZone} back={back} wodEntry={entry} />
      ) : failed[0] ? (
        <ErrorState
          error={failed[0].error}
          onRetry={() => failed.forEach((query) => void query.refetch())}
        />
      ) : (
        <LoadingState />
      )}
    </>
  );
}

function UnavailableWod({ now, deviceTimeZone }: { now: () => Date; deviceTimeZone?: string }) {
  const { t } = useTranslation();
  const back = useEntryOrigin();
  return (
    <>
      <ActivityPageHeader title={t('activityForm.title')} back={back} />
      <p role="status" className="mt-4 max-w-2xl rounded-row bg-segment p-4">
        {t('wodValidation.unavailable')}
      </p>
      <ActivityForm now={now} deviceTimeZone={deviceTimeZone} back={back} />
    </>
  );
}
