import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import {
  useParticipantWeeks,
  type ChallengeDetail,
  type ParticipantWeek,
} from '../../api/hooks/useChallenges';
import { Sheet } from '../../components/Sheet';
import { EmptyState } from '../../components/states/EmptyState';
import { ErrorState } from '../../components/states/ErrorState';
import { LoadingState } from '../../components/states/LoadingState';
import { challengePeriod, otherTimeZoneName } from '../../domain/format/challengeDates';
import { deviceTimeZone } from '../../domain/timeZones';
import type { PointsParticipant } from './PointsBreakdown';
import { useEntryValue } from './useEntryValue';

/** The categories whose weeks a participant's sheet details. */
export type WeeksCategory = 'cumulative_time';

/**
 * The value of a participant in each week of a category, in a sheet over the
 * leaderboard: the total, then every week given by the server with its dates
 * in the challenge's time zone, the one not locked yet marked « en cours ».
 * Everything is the server's: nothing is added up here.
 */
export function WeeksBreakdownSheet({
  challenge,
  category,
  participant,
  onClose,
}: {
  challenge: ChallengeDetail;
  category: WeeksCategory;
  participant: PointsParticipant | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const title = participant
    ? participant.me
      ? t(`weeksBreakdown.${category}.titleMine`)
      : t(`weeksBreakdown.${category}.title`, { name: participant.name })
    : '';
  return (
    <Sheet open={participant !== null} title={title} onClose={onClose}>
      {participant && (
        <Breakdown challenge={challenge} category={category} participant={participant} />
      )}
    </Sheet>
  );
}

function Breakdown({
  challenge,
  category,
  participant,
}: {
  challenge: ChallengeDetail;
  category: WeeksCategory;
  participant: PointsParticipant;
}) {
  const { t, i18n } = useTranslation();
  const weeks = useParticipantWeeks(challenge.id, participant.userId, category);
  const total = useEntryValue(category, weeks.data?.total ?? null);
  const locale = i18n.resolvedLanguage ?? 'fr';

  if (weeks.isPending) return <LoadingState />;
  if (!weeks.data) {
    return <ErrorState error={weeks.error} onRetry={() => void weeks.refetch()} />;
  }
  const given = weeks.data.weeks;
  const zone = otherTimeZoneName(challenge.timezone, deviceTimeZone(), locale);

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="text-sm font-bold text-muted uppercase">{t('weeksBreakdown.total')}</p>
        <p className="font-display text-2xl font-bold tabular-nums">{total}</p>
        {zone && given.length > 0 && (
          <p className="mt-1 text-sm text-muted">{t('pointsBreakdown.zone', { zone })}</p>
        )}
      </div>

      {given.length === 0 ? (
        <EmptyState message={t('weeksBreakdown.empty')} />
      ) : (
        <ol className="grid grid-cols-1 gap-2">
          {given.map((week) => (
            <Week key={week.number} week={week} challenge={challenge} category={category} />
          ))}
        </ol>
      )}

      {participant.href && (
        <Link
          to={participant.href}
          className="flex h-11 items-center justify-center rounded-full border border-border bg-surface px-5 font-bold hover-fill"
        >
          {t('pointsBreakdown.activities')}
        </Link>
      )}
    </div>
  );
}

/** « Semaine 2 », its dates and « en cours » until it locks, then its value. */
function Week({
  week,
  challenge,
  category,
}: {
  week: ParticipantWeek;
  challenge: ChallengeDetail;
  category: WeeksCategory;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? 'fr';
  const { start, end } = challengePeriod(week.starts_at, week.ends_at, challenge.timezone, locale);
  const value = useEntryValue(category, week.value);
  return (
    <li className="flex min-h-11 items-center gap-3 rounded-row border border-border px-3 py-2">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-semibold">{t('pointsBreakdown.week', { week: week.number })}</span>
        <span className="text-sm text-muted">{t('pointsBreakdown.weekDates', { start, end })}</span>
        {!week.locked && (
          <span className="text-sm font-semibold text-accent">{t('weeksBreakdown.current')}</span>
        )}
      </span>
      <span className="shrink-0 font-bold tabular-nums">{value}</span>
    </li>
  );
}
