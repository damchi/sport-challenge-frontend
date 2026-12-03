import { useTranslation } from 'react-i18next';
import type { Activity } from '../../api/hooks/useActivities';
import { challengeStartDay } from '../../domain/format/challengeDates';
import { partLetter } from '../../domain/format/wodScore';
import { spokenWodScoreValue, wodScoreValue } from './wodScoreValue';

/**
 * The WOD scores of an activity in a challenge: the WOD's title, else its day
 * ("WOD du mardi 1 déc."), then each part's letter, value and Rx or Scaled;
 * a time and a cap are read out as phrases (`spokenWodScoreValue`).
 * Nothing without a score. The lists of a challenge give its WOD's scores
 * only, and an activity does one WOD at most a day in a challenge. With
 * `challengeTitle`, the title of the WOD's challenge follows its own; its
 * heading is of `level`: 3 by default, 4 under the sport's heading of a row.
 */
export function WodScores({
  scores,
  challengeTitle,
  level = 3,
}: {
  scores: NonNullable<Activity['scores']>;
  challengeTitle?: string;
  level?: 3 | 4;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? 'fr';
  const [first] = scores;
  if (!first) return null;
  const parts = [...scores].sort((left, right) => left.part_position - right.part_position);
  const Heading = level === 4 ? 'h4' : 'h3';
  return (
    <div className="mt-3 rounded-card bg-bg px-4 py-3 text-sm md:max-w-lg">
      <Heading className="font-bold [overflow-wrap:anywhere]">
        {first.wod_title ??
          // A calendar day, read as it is written.
          t('wodScores.untitled', { day: challengeStartDay(first.day, 'UTC', locale) })}
        {challengeTitle && <span className="font-normal text-muted"> · {challengeTitle}</span>}
      </Heading>
      <dl className="mt-1">
        {parts.map((score) => {
          const spoken = spokenWodScoreValue(score, score, t);
          return (
            <div key={score.part_id} className="flex min-h-8 items-center gap-3">
              <dt className="w-4 flex-none font-bold">{partLetter(score.part_position)}</dt>
              <dd className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-1">
                {/* The written value, hidden when a phrase reads it out instead. */}
                <span
                  aria-hidden={spoken !== undefined || undefined}
                  className="text-base font-semibold tabular-nums"
                >
                  {wodScoreValue(score, score, t, locale)}
                </span>
                {spoken !== undefined && <span className="sr-only">{spoken}</span>}
                <RxBadge rx={score.rx} />
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

/** Rx (as prescribed), filled, or Scaled, outlined. */
export function RxBadge({ rx }: { rx: boolean }) {
  const { t } = useTranslation();
  return (
    <span
      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${rx ? 'bg-segment' : 'border border-muted'}`}
    >
      {t(rx ? 'wodScores.rx' : 'wodScores.scaled')}
    </span>
  );
}
