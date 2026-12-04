import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { ApiError } from '../../api/errors';
import {
  useChallenge,
  useWods,
  type ChallengeDetail,
  type WOD,
  type WodDivision,
} from '../../api/hooks/useChallenges';
import { PageTitle } from '../../components/Page';
import { Segmented } from '../../components/Segmented';
import { EmptyState } from '../../components/states/EmptyState';
import { ErrorState } from '../../components/states/ErrorState';
import { LoadingState } from '../../components/states/LoadingState';
import { isChallengeId, weekOfDay } from '../../domain/challenge';
import { challengeStartDay } from '../../domain/format/challengeDates';
import { partLetter } from '../../domain/format/wodScore';
import { ChallengeNotFound } from '../challenges/detail/ChallengeNotFound';
import { BackLink } from '../challenges/program/WodCreate';
import { WodPartRanking } from './WodPartRanking';

/**
 * Page of the ranking of a WOD (`wodId` of the path): its title, the way back
 * to its week of the program, the choice of its part when it has several, and
 * the rankings of that part. The ranking chosen (men, women, scratch) is kept
 * from a part to the next.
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
  return (
    <>
      <BackLink
        to={program}
        state={{ week: weekOfDay(challenge, wod.day) }}
        title={challenge.title}
        className="mb-2 inline-flex"
      />
      <PageTitle>{wod.title ?? t('wodScores.untitled', { day })}</PageTitle>
      <Parts challengeId={challenge.id} wod={wod} />
    </>
  );
}

/** The choice of the part, when the WOD has several, then its rankings. */
function Parts({ challengeId, wod }: { challengeId: string; wod: WOD }) {
  const { t } = useTranslation();
  const [partId, setPartId] = useState(wod.parts[0]?.id);
  const [division, setDivision] = useState<WodDivision | null>(null);
  const part = wod.parts.find(({ id }) => id === partId) ?? wod.parts[0];
  if (!part) return null;
  const letters = new Map(wod.parts.map(({ id, position }) => [id, partLetter(position)]));
  return (
    <>
      {wod.parts.length > 1 && (
        <div className="mt-6">
          <Segmented
            legend={t('wodRanking.parts')}
            hideLegend
            options={wod.parts.map(({ id }) => id)}
            selected={part.id}
            onSelect={setPartId}
            label={(id) => t('wodRanking.part', { letter: letters.get(id) })}
          />
        </div>
      )}
      <WodPartRanking
        key={part.id}
        challengeId={challengeId}
        wodId={wod.id}
        part={part}
        division={division}
        onDivision={setDivision}
      />
    </>
  );
}
