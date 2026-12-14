import { ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useWods, type ChallengeDetail } from '../../api/hooks/useChallenges';
import { EmptyState } from '../../components/states/EmptyState';
import { ErrorState } from '../../components/states/ErrorState';
import { LoadingState } from '../../components/states/LoadingState';
import { weekOfDay } from '../../domain/challenge';
import { challengeStartDay } from '../../domain/format/challengeDates';
import { formatName } from '../challenges/program/useWodName';

/**
 * « Par WOD » of the leaderboard: the WODs of a started `week` of a CrossFit
 * challenge, by day, each opening its ranking.
 */
export function WeekWods({ challenge, week }: { challenge: ChallengeDetail; week: number }) {
  const { t, i18n } = useTranslation();
  const wods = useWods(challenge.id);

  if (wods.isPending) return <LoadingState />;
  if (!wods.data) {
    return (
      <div className="mt-4">
        <ErrorState error={wods.error} onRetry={() => void wods.refetch()} />
      </div>
    );
  }
  const shown = wods.data.filter((wod) => weekOfDay(challenge, wod.day) === week);
  if (shown.length === 0) {
    return (
      <div className="mt-4">
        <EmptyState message={t('leaderboard.noWod', { week })} />
      </div>
    );
  }
  const locale = i18n.resolvedLanguage ?? 'fr';
  return (
    <ul className="mt-4 grid grid-cols-1 gap-2">
      {shown.map((wod) => (
        <li key={wod.id}>
          <Link
            to={`/challenges/${challenge.id}/program/${wod.id}/ranking`}
            className="flex min-h-14 items-center gap-3 rounded-row border border-border bg-surface px-3 py-2 hover-border"
          >
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-semibold first-letter:uppercase">
                {/* A calendar day, read as it is written. */}
                {challengeStartDay(wod.day, 'UTC', locale)}
              </span>
              {/* Its title, else its type: the day is just above. */}
              <span className="text-sm text-muted [overflow-wrap:anywhere]">
                {wod.title ?? formatName(wod.format, wod.duration_seconds, t, locale)}
              </span>
            </span>
            <ChevronRight
              aria-hidden="true"
              size={20}
              strokeWidth={2}
              className="flex-none text-muted"
            />
          </Link>
        </li>
      ))}
    </ul>
  );
}
