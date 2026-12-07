import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { isChallengeId } from '../../domain/challenge';

/** Where leaving an activity's entry leads, and its words. */
export type BackLink = { to: string; label: string };

/**
 * The challenge an entry was opened from (`?from=<id>`): leaving the entry
 * leads back to it. A value that cannot be a challenge's id is never used:
 * the entry then leads back to « Mes activités » (undefined).
 */
export function useEntryOrigin(): BackLink | undefined {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const challengeId = searchParams.get('from');
  if (!isChallengeId(challengeId)) return undefined;
  return { to: `/challenges/${challengeId}`, label: t('activityForm.backToChallenge') };
}
