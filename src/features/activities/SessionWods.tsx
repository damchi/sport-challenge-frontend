import { useTranslation } from 'react-i18next';
import { useChallenge, type ChallengeSummary } from '../../api/hooks/useChallenges';
import { ErrorState } from '../../components/states/ErrorState';
import { LoadingState } from '../../components/states/LoadingState';
import { crossfitChallengesAt, weekAt } from '../../domain/activity';
import { challengeDay, otherTimeZoneName } from '../../domain/format/challengeDates';
import { useAllMyChallenges } from './useActivityTimeZone';

/**
 * The CrossFit challenges a session started at `start` counts in, each with
 * its week that holds the start. Nothing without such a challenge. `timeZone`
 * is the one the start is entered in.
 */
export function SessionWods({ start, timeZone }: { start: Date; timeZone: string }) {
  const { t } = useTranslation();
  const mine = useAllMyChallenges(undefined);
  const challenges = crossfitChallengesAt(mine.challenges, start);
  const loaded = !mine.isPending && !mine.isError;
  if (loaded && challenges.length === 0) return null;
  return (
    <section aria-labelledby="session-wods-title">
      <h2 id="session-wods-title" className="mb-3 font-display text-lg font-bold">
        {t('sessionWods.title')}
      </h2>
      {mine.isPending && <LoadingState />}
      {mine.isError && <ErrorState error={mine.error} onRetry={mine.refetch} />}
      {loaded && (
        <ul className="flex flex-col gap-6">
          {challenges.map((challenge) => (
            <SessionChallenge
              key={challenge.id}
              challenge={challenge}
              start={start}
              timeZone={timeZone}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

/** One challenge: its week, from the server, in its own time zone, named when it is not `timeZone`. */
function SessionChallenge({
  challenge,
  start,
  timeZone,
}: {
  challenge: ChallengeSummary;
  start: Date;
  timeZone: string;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? 'fr';
  const detail = useChallenge(challenge.id);
  const week = detail.data && weekAt(detail.data.weeks, start);
  const zone = otherTimeZoneName(challenge.timezone, timeZone, locale);
  return (
    <li>
      <h3 className="text-xs font-bold tracking-[0.6px] [overflow-wrap:anywhere] text-muted uppercase">
        {challenge.title}
      </h3>
      {detail.isPending && <LoadingState />}
      {!detail.data && detail.isError && (
        <ErrorState error={detail.error} onRetry={() => void detail.refetch()} />
      )}
      {week && (
        <p className="mt-1 text-sm text-muted">
          {t('activities.weekOf', {
            day: challengeDay(week.starts_at, challenge.timezone, locale),
          })}
          {zone && <span className="block">{zone}</span>}
        </p>
      )}
    </li>
  );
}
