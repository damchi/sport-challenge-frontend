import { CircleX, Minus, TriangleAlert, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ChallengeDetail, ParticipantWeek } from '../../api/hooks/useChallenges';
import { StatusPill } from '../../components/StatusPill';
import { formatSignedKm } from '../../domain/format/distance';
import { EliminationStatusPill } from './EliminationProgress';
import { useEliminationAmount } from './useEntryValue';

type Outcome = NonNullable<ParticipantWeek['elimination']>['outcome'];

// Never the colour alone: each outcome has its icon and its label (design.md).
// « reached » is the leaderboard's pill; « in_progress » is the week's « en cours ».
const OUTCOMES: Partial<
  Record<Outcome, { Icon: LucideIcon; tone: 'risk' | 'out' | 'neutral'; label: string }>
> = {
  missed: { Icon: TriangleAlert, tone: 'risk', label: 'missed' },
  eliminated: { Icon: CircleX, tone: 'out', label: 'eliminated' },
  not_judged: { Icon: Minus, tone: 'neutral', label: 'notJudged' },
};

/**
 * Under a week of the elimination: its outcome, the minimum (none in a week
 * not judged), and its progress, or that it does not count. Every value is
 * the server's; no progress in a challenge ranked by cumulated km.
 */
export function EliminationWeekDetail({
  elimination,
  challenge,
}: {
  elimination: NonNullable<ParticipantWeek['elimination']>;
  challenge: ChallengeDetail;
}) {
  const { t, i18n } = useTranslation();
  const amount = useEliminationAmount();
  const { outcome, minimum_meters: minimum, progress_meters: progress, counts } = elimination;
  const pill = OUTCOMES[outcome];
  return (
    <span className="mt-1 flex flex-col gap-1 text-sm text-muted tabular-nums">
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {outcome === 'reached' && <EliminationStatusPill status="reached" />}
        {pill && (
          <StatusPill
            label={t(`weeksBreakdown.elimination.${pill.label}`)}
            Icon={pill.Icon}
            tone={pill.tone}
          />
        )}
        {minimum !== null && (
          <span>{t('weeksBreakdown.elimination.minimum', { minimum: amount(minimum) })}</span>
        )}
      </span>
      {challenge.elimination_ranking === 'total_progress' && (
        <span>
          {counts && progress !== null
            ? t('leaderboard.elimination.totalProgress', {
                progress: formatSignedKm(progress / 1000, i18n.resolvedLanguage ?? 'fr'),
              })
            : t('weeksBreakdown.elimination.notCounted')}
        </span>
      )}
    </span>
  );
}
