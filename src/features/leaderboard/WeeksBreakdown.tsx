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
import { formatSignedKm } from '../../domain/format/distance';
import { deviceTimeZone } from '../../domain/timeZones';
import { EliminationWeekDetail } from './EliminationWeekDetail';
import type { PointsParticipant } from './PointsBreakdown';
import { useEntryValue } from './useEntryValue';
import type { WeeksCategory } from './weeksCategory';

/**
 * The value of a participant in each week of a category, in a sheet over the
 * leaderboard: the total, then every week given by the server with its dates
 * in the challenge's time zone, the one not locked yet marked « en cours ».
 * In the elimination ranked by progress, the total is the total progress
 * (none once eliminated). Everything is the server's: nothing is added up here.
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
  const locale = i18n.resolvedLanguage ?? 'fr';
  const progressTotal =
    category === 'elimination' && challenge.elimination_ranking === 'total_progress';
  const given = weeks.data?.total ?? null;
  const entryTotal = useEntryValue(category, given);
  const total = progressTotal && given !== null ? formatSignedKm(given / 1000, locale) : entryTotal;

  if (weeks.isPending) return <LoadingState />;
  if (!weeks.data) {
    return <ErrorState error={weeks.error} onRetry={() => void weeks.refetch()} />;
  }
  const shown = weeks.data.weeks;
  const zone = otherTimeZoneName(challenge.timezone, deviceTimeZone(), locale);

  return (
    <div className="flex flex-col gap-5">
      <div>
        {total && (
          <>
            <p className="text-sm font-bold text-muted uppercase">
              {t(progressTotal ? 'weeksBreakdown.elimination.total' : 'weeksBreakdown.total')}
            </p>
            <p className="font-display text-2xl font-bold tabular-nums">{total}</p>
          </>
        )}
        {zone && shown.length > 0 && (
          <p className="mt-1 text-sm text-muted">{t('pointsBreakdown.zone', { zone })}</p>
        )}
      </div>

      {shown.length === 0 ? (
        <EmptyState message={t('weeksBreakdown.empty')} />
      ) : (
        <ol className="grid grid-cols-1 gap-2">
          {shown.map((week) => (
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

/**
 * « Semaine 2 », its dates and « en cours » until it locks, then its value;
 * in the elimination, its outcome, minimum and progress under them.
 */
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
        {week.elimination && (
          <EliminationWeekDetail elimination={week.elimination} challenge={challenge} />
        )}
      </span>
      <span className="shrink-0 font-bold tabular-nums">{value}</span>
    </li>
  );
}
