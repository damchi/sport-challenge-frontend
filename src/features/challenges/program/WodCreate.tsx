import { ChevronLeft, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { ApiError } from '../../../api/errors';
import { useChallenge, useWods, type ChallengeDetail } from '../../../api/hooks/useChallenges';
import { PageTitle } from '../../../components/Page';
import { EmptyState } from '../../../components/states/EmptyState';
import { ErrorState } from '../../../components/states/ErrorState';
import { LoadingState } from '../../../components/states/LoadingState';
import { hasProgram, isChallengeId, wodDays } from '../../../domain/challenge';
import { ChallengeNotFound } from '../detail/ChallengeNotFound';
import { WodForm } from './WodForm';

/**
 * Page to add a WOD to a CrossFit challenge, for its creators only (the
 * server's role): nothing more is asked for anyone else.
 */
export function WodCreate() {
  const { challengeId } = useParams();
  if (!isChallengeId(challengeId)) return <ChallengeNotFound />;
  return <WodCreateAccess challengeId={challengeId} />;
}

function WodCreateAccess({ challengeId }: { challengeId: string }) {
  const { t } = useTranslation();
  const challenge = useChallenge(challengeId);
  if (challenge.isPending) return <LoadingState />;
  if (challenge.error instanceof ApiError && challenge.error.status === 404) {
    return <ChallengeNotFound />;
  }
  if (!challenge.data) {
    return <ErrorState error={challenge.error} onRetry={() => void challenge.refetch()} />;
  }
  if (challenge.data.my_role !== 'creator' || !hasProgram(challenge.data)) {
    return <EmptyState message={t('errors.forbidden')} />;
  }
  return <WodCreateContent challenge={challenge.data} />;
}

function WodCreateContent({ challenge }: { challenge: ChallengeDetail }) {
  const { t } = useTranslation();
  const wods = useWods(challenge.id);
  const program = `/challenges/${challenge.id}/program`;
  // No longer a member: the same words as the program, even after a first load.
  if (wods.error instanceof ApiError && wods.error.status === 404) {
    return <EmptyState message={t('challengeProgram.notFound')} />;
  }
  return (
    <>
      {/* Phone: a close cross left of the title; from md: "‹ challenge" above it. */}
      <div className="flex items-center gap-2 md:flex-col md:items-start md:gap-0">
        <Link
          to={program}
          aria-label={t('wodForm.cancel')}
          className="-ml-3 inline-flex size-11 flex-none items-center justify-center rounded-full hover-fill md:hidden"
        >
          <X aria-hidden="true" size={24} strokeWidth={2} />
        </Link>
        <Link
          to={program}
          className="-ml-2 hidden min-h-11 items-center gap-1 rounded-full px-2 font-semibold text-muted hover-fill md:inline-flex"
        >
          <ChevronLeft aria-hidden="true" size={22} strokeWidth={2} className="flex-none" />
          <span className="[overflow-wrap:anywhere]">{challenge.title}</span>
        </Link>
        <div className="min-w-0 md:mt-2">
          <PageTitle>{t('wodForm.heading')}</PageTitle>
          <p className="[overflow-wrap:anywhere] text-muted md:hidden">{challenge.title}</p>
        </div>
      </div>
      <div className="mt-6">
        {wods.isPending ? (
          <LoadingState />
        ) : !wods.data ? (
          <ErrorState error={wods.error} onRetry={() => void wods.refetch()} />
        ) : wodDays(challenge, wods.data, new Date()).length === 0 ? (
          <EmptyState message={t('wodForm.noDay')} />
        ) : (
          <WodForm challenge={challenge} wods={wods.data} program={program} />
        )}
      </div>
    </>
  );
}
