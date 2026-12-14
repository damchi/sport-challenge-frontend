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
 * challenge under their day, each opening its ranking.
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
  // The WODs of a day under it, in the order the server gives: that of their creation.
  const days = [...new Set(shown.map(({ day }) => day))];
  return (
    <ul className="mt-4 flex flex-col gap-3">
      {days.map((day) => (
        <li key={day}>
          <h3
            id={`wods-${day}`}
            className="text-sm font-semibold text-muted first-letter:uppercase"
          >
            {/* A calendar day, read as it is written. */}
            {challengeStartDay(day, 'UTC', locale)}
          </h3>
          <ul aria-labelledby={`wods-${day}`} className="mt-1 grid grid-cols-1 gap-2">
            {shown
              .filter((wod) => wod.day === day)
              .map((wod) => (
                <li key={wod.id}>
                  <Link
                    to={`/challenges/${challenge.id}/program/${wod.id}/ranking`}
                    className="flex min-h-14 items-center gap-3 rounded-row border border-border bg-surface px-3 py-2 hover-border"
                  >
                    {/* Its title, else its type: the day is its list's heading. */}
                    <span className="min-w-0 flex-1 font-semibold [overflow-wrap:anywhere]">
                      {wod.title ?? formatName(wod.format, wod.duration_seconds, t, locale)}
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
        </li>
      ))}
    </ul>
  );
}
