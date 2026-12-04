import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import {
  useLeaderboard,
  useWodPartLeaderboard,
  type WODPart,
  type WodDivision,
} from '../../api/hooks/useChallenges';
import { useMe } from '../../api/hooks/useMe';
import { Segmented } from '../../components/Segmented';
import { EmptyState } from '../../components/states/EmptyState';
import { ErrorState } from '../../components/states/ErrorState';
import { LoadingState } from '../../components/states/LoadingState';
import { challengeInstant, otherTimeZoneName } from '../../domain/format/challengeDates';
import { sharedRanks } from '../../domain/format/rank';
import { deviceTimeZone } from '../../domain/timeZones';
import { RxBadge } from '../activities/WodScores';
import { wodScoreValue } from '../activities/wodScoreValue';
import { LeaderboardRow } from './LeaderboardEntries';
import { shownDivision, WOD_DIVISIONS } from './shownCategory';
import { useDivisionName } from './useDivisionName';

/**
 * The rankings of a part of a WOD, one at a time among men, women and scratch
 * (`division`, else the user's in the WOD, else the scratch): each line
 * with its rank, score, Rx or Scaled, and points, in the server's order. The
 * score is the server's to give: members and admins only (Q15). Computed
 * before the `lock` of the WOD's week, the points are said provisional.
 */
export function WodPartRanking({
  challengeId,
  wodId,
  part,
  division: asked,
  onDivision,
  lock,
}: {
  challengeId: string;
  wodId: string;
  part: Pick<WODPart, 'id' | 'score_type' | 'load_unit'>;
  /** The ranking chosen; null before any choice. */
  division: WodDivision | null;
  onDivision: (division: WodDivision) => void;
  /** The lock of the WOD's week, and the challenge's time zone. */
  lock?: { at: string; timeZone: string };
}) {
  const { t, i18n } = useTranslation();
  const me = useMe();
  const divisionName = useDivisionName();
  const headingId = useId();
  const ranking = useWodPartLeaderboard(challengeId, wodId, part.id);
  // The user's ranking of the WOD, scored on this part or not (shared with the leaderboard).
  const overall = useLeaderboard(challengeId);
  // Until it is known, none is shown, so that it does not change on screen.
  if (ranking.isPending || (asked === null && overall.isPending)) {
    return (
      <div className="mt-4">
        <LoadingState />
      </div>
    );
  }
  // Without the WOD's leaderboard, the user's division is unknown: never a wrong one.
  const failed = !ranking.data ? ranking : asked === null && overall.isError ? overall : null;
  if (!ranking.data || failed) {
    return (
      <div className="mt-4">
        <ErrorState error={failed?.error} onRetry={() => void failed?.refetch()} />
      </div>
    );
  }
  const division = shownDivision(overall.data?.categories ?? [], asked);
  // Without a page size, every line comes in `entries`.
  const lines =
    ranking.data.categories.find((ranked) => ranked.division === division)?.entries ?? [];
  const ties = sharedRanks(lines.map(({ rank }) => rank));
  const locale = i18n.resolvedLanguage ?? 'fr';
  const provisional =
    lock && Date.parse(ranking.data.computed_at) < Date.parse(lock.at) ? lock : undefined;
  const zone = provisional && otherTimeZoneName(provisional.timeZone, deviceTimeZone(), locale);
  return (
    <>
      <div className="mt-4">
        <Segmented
          legend={t('leaderboard.divisions')}
          hideLegend
          options={WOD_DIVISIONS}
          selected={division}
          onSelect={onDivision}
          label={divisionName}
        />
      </div>
      {lines.length === 0 ? (
        <div className="mt-4">
          <EmptyState message={t('wodRanking.empty')} />
        </div>
      ) : (
        <section aria-labelledby={headingId} className="mt-6">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id={headingId} className="text-sm font-bold text-muted uppercase">
              {t('wodRanking.heading')}
            </h2>
            {provisional && (
              <span className="text-sm text-muted">{t('wodRanking.provisional')}</span>
            )}
          </div>
          <ol className="mt-2 grid grid-cols-1 gap-2">
            {lines.map((entry) => (
              <li key={entry.user.id}>
                <LeaderboardRow
                  entry={entry}
                  type="wod"
                  me={entry.user.id === me.data?.id}
                  href={undefined}
                  tied={ties.has(entry.rank ?? 0)}
                  score={
                    entry.score && (
                      <span className="flex shrink-0 flex-col items-end gap-1">
                        <span className="font-bold tabular-nums">
                          <span className="sr-only">{t('wodRanking.score')} </span>
                          {wodScoreValue(part, entry.score, t, locale)}
                        </span>
                        <RxBadge rx={entry.score.rx} />
                      </span>
                    )
                  }
                />
              </li>
            ))}
          </ol>
          {provisional && (
            <p className="mt-3 text-sm text-muted">
              {t('wodRanking.finalAt', {
                date: challengeInstant(provisional.at, provisional.timeZone, locale),
              })}
              {zone && <span className="block">{zone}</span>}
            </p>
          )}
        </section>
      )}
    </>
  );
}
