import { useTranslation } from 'react-i18next';
import { ErrorState } from '../../components/states/ErrorState';
import { LoadingState } from '../../components/states/LoadingState';
import { crossfitChallengesAt } from '../../domain/activity';
import { useAllMyChallenges } from './useActivityTimeZone';

/**
 * The CrossFit challenges a session started at `start` counts in, whose WODs
 * it may hold. Nothing without such a challenge.
 */
export function SessionWods({ start }: { start: Date }) {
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
          {challenges.map(({ id, title }) => (
            <li key={id}>
              <h3 className="text-xs font-bold tracking-[0.6px] [overflow-wrap:anywhere] text-muted uppercase">
                {title}
              </h3>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
