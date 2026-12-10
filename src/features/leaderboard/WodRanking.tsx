import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { ApiError } from '../../api/errors';
import { useChallenge, useWods, type ChallengeDetail } from '../../api/hooks/useChallenges';
import { PageTitle } from '../../components/Page';
import { EmptyState } from '../../components/states/EmptyState';
import { ErrorState } from '../../components/states/ErrorState';
import { LoadingState } from '../../components/states/LoadingState';
import { isChallengeId, weekOfDay } from '../../domain/challenge';
import { challengeStartDay } from '../../domain/format/challengeDates';
import { ChallengeNotFound } from '../challenges/detail/ChallengeNotFound';
import { BackLink } from '../challenges/program/WodCreate';
import { WodDetails } from '../challenges/program/WodDetails';

/**
 * Page of the ranking of a WOD (`wodId` of the path): its title, the way back
 * to its week of the program and its card.
 */
export function WodRanking() {
  const { challengeId } = useParams();
  if (!isChallengeId(challengeId)) return <ChallengeNotFound />;
  return <WodRankingAccess challengeId={challengeId} />;
}

function WodRankingAccess({ challengeId }: { challengeId: string }) {
  const challenge = useChallenge(challengeId);
  if (challenge.error instanceof ApiError && challenge.error.status === 404) {
    return <ChallengeNotFound />;
  }
  if (!challenge.data) {
    return (
      <Titled>
        {challenge.isPending ? (
          <LoadingState />
        ) : (
          <ErrorState error={challenge.error} onRetry={() => void challenge.refetch()} />
        )}
      </Titled>
    );
  }
  return <WodRankingContent challenge={challenge.data} />;
}

/** A state of the page under its title. */
function Titled({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <>
      <PageTitle>{t('wodRanking.title')}</PageTitle>
      <div className="mt-6">{children}</div>
    </>
  );
}

function WodRankingContent({ challenge }: { challenge: ChallengeDetail }) {
  const { t, i18n } = useTranslation();
  const { wodId } = useParams();
  const wods = useWods(challenge.id);
  const wod = wods.data?.find(({ id }) => id === wodId);
  const program = `/challenges/${challenge.id}/program`;
  if (!wod) {
    return (
      <>
        <BackLink to={program} title={challenge.title} className="mb-2 inline-flex" />
        <Titled>
          {wods.isPending ? (
            <LoadingState />
          ) : wods.error instanceof ApiError && wods.error.status === 404 ? (
            // No longer a member: the same words as the program.
            <EmptyState message={t('challengeProgram.notFound')} />
          ) : !wods.data ? (
            <ErrorState error={wods.error} onRetry={() => void wods.refetch()} />
          ) : (
            <EmptyState message={t('wodForm.notFound')} />
          )}
        </Titled>
      </>
    );
  }
  // A calendar day, read as it is written.
  const day = challengeStartDay(wod.day, 'UTC', i18n.resolvedLanguage ?? 'fr');
  const week = weekOfDay(challenge, wod.day);
  return (
    <>
      <BackLink
        to={program}
        state={{ week }}
        title={challenge.title}
        className="mb-2 inline-flex"
      />
      <PageTitle>{wod.title ?? t('wodScores.untitled', { day })}</PageTitle>
      <div className="mt-6 rounded-card border border-border bg-surface p-4 *:first:mt-0">
        {/* Its title is the page's. */}
        <WodDetails wod={{ ...wod, title: null }} />
      </div>
    </>
  );
}
