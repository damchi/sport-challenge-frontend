import { Check, Dices, Timer, TriangleAlert, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ChallengeDetail } from '../../api/hooks/useChallenges';
import { StatusPill } from '../../components/StatusPill';
import { formatSignedKm } from '../../domain/format/distance';
import {
  eliminationLine,
  progressAsValue,
  STATUS_BARS,
  type LiveStatus,
  type Progress,
} from './eliminationWeek';
import { useEliminationAmount } from './useEntryValue';

// Never the colour alone: each status has its icon and its label (design.md).
const STATUSES: Record<LiveStatus, { Icon: LucideIcon; tone: 'ok' | 'risk' | 'neutral' }> = {
  reached: { Icon: Check, tone: 'ok' },
  at_risk: { Icon: TriangleAlert, tone: 'risk' },
  in_progress: { Icon: Timer, tone: 'neutral' },
};

/** The status of a survivor's week in the elimination: its icon and its label. */
export function EliminationStatusPill({
  status,
  narrow = false,
}: {
  status: LiveStatus;
  narrow?: boolean;
}) {
  const { t } = useTranslation();
  const { Icon, tone } = STATUSES[status];
  return (
    <StatusPill
      label={t(`leaderboard.elimination.${status}`)}
      Icon={Icon}
      tone={tone}
      narrow={narrow}
    />
  );
}

/** The mark of a double-or-nothing week, next to its usual status (design.md). */
export function DoubleOrNothingPill() {
  const { t } = useTranslation();
  return (
    <StatusPill
      label={t('leaderboard.elimination.doubleOrNothingBadge')}
      Icon={Dices}
      tone="raised"
    />
  );
}

/**
 * A survivor's total progress, the score that ranks them ("+43 km de
 * progression"), as the server gives it; nothing when it is null.
 */
export function TotalProgress({ meters }: { meters: number | null }) {
  const { t, i18n } = useTranslation();
  if (meters === null) return null;
  const progress = formatSignedKm(meters / 1000, i18n.resolvedLanguage ?? 'fr');
  return (
    <span className="w-full text-sm text-muted tabular-nums">
      {t('leaderboard.elimination.totalProgress', { progress })}
    </span>
  );
}

/**
 * Under a survivor's week: the cumulated km ("62,5 km au total") when the
 * total progress is its value, else that progress.
 */
function ProgressDetail({ progress, total }: { progress: Progress; total: number | null }) {
  const { t } = useTranslation();
  const amount = useEliminationAmount();
  if (progressAsValue(progress) === null) {
    return <TotalProgress meters={progress.progress_meters} />;
  }
  // The progress is already the value: nothing more without km.
  return total === null ? null : (
    <span className="w-full text-sm text-muted tabular-nums">
      {t('leaderboard.elimination.total', { distance: amount(total) })}
    </span>
  );
}

/**
 * The week of a survivor in the elimination: status, distance done in the
 * reference sport against the minimum of the week, a bar, then the
 * cumulated km `total` (or the progress, see ProgressDetail). A
 * double-or-nothing week adds its mark, against the doubled minimum. Every
 * value is the server's. `centered` in a podium card.
 */
export function EliminationProgress({
  progress,
  total,
  centered = false,
}: {
  progress: Progress;
  total: number | null;
  centered?: boolean;
}) {
  const { t } = useTranslation();
  const amount = useEliminationAmount();
  const line = eliminationLine(progress);
  if (line.kind !== 'live') {
    // Week 1 without a minimum: the detail alone, and no empty margin without it.
    return progress.progress_meters === null ? null : (
      <span className="mt-1 flex w-full">
        <ProgressDetail progress={progress} total={total} />
      </span>
    );
  }
  const { status, share } = line;
  return (
    <span className="mt-1 flex w-full flex-col gap-1">
      <span
        className={`flex flex-wrap items-center gap-x-2 gap-y-1 ${centered ? 'justify-center' : ''}`}
      >
        {line.double && <DoubleOrNothingPill />}
        <EliminationStatusPill status={status} narrow={centered} />
        <span className="text-sm text-muted tabular-nums">
          {t(
            line.double
              ? 'leaderboard.elimination.progressDouble'
              : 'leaderboard.elimination.progress',
            {
              done: amount(line.done),
              minimum: amount(line.minimum),
            },
          )}
        </span>
      </span>
      {/* The figures are written next to it. */}
      <span aria-hidden="true" className="block h-1.5 overflow-hidden rounded-full bg-track">
        <span
          className={`block h-full rounded-full ${STATUS_BARS[status]}`}
          style={{ width: `${share * 100}%` }}
        />
      </span>
      <ProgressDetail progress={progress} total={total} />
    </span>
  );
}

/**
 * Context of the elimination, above its ranking (the end of the week is in
 * the page's banner): in a week 1 that is not judged (no frozen minimum on
 * the challenge), when the first minimum applies, how the minimum moves
 * (the server applies it; only X is shown here), the double or nothing of a
 * first missed minimum, and how the survivors are ranked by total progress.
 */
export function EliminationContext({ challenge }: { challenge: ChallengeDetail }) {
  const { t } = useTranslation();
  const amount = useEliminationAmount();
  const params = challenge.categories.find((category) => category.type === 'elimination')?.params;
  // X in km.
  const step = params?.step_meters !== undefined && amount(params.step_meters);
  return (
    <div className="mt-4 grid gap-1 text-sm text-muted">
      {challenge.current_week === 1 && challenge.elimination_first_week_minimum_meters === null && (
        <p>{t('leaderboard.elimination.firstWeek')}</p>
      )}
      {step && (
        <>
          <p>{t('leaderboard.elimination.rule', { step })}</p>
          <p>{t('leaderboard.elimination.doubleOrNothing', { step })}</p>
        </>
      )}
      {challenge.elimination_ranking === 'total_progress' && (
        <p>{t('leaderboard.elimination.ranking')}</p>
      )}
    </div>
  );
}
