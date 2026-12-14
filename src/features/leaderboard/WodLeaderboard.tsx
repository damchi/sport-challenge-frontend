import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import {
  useLeaderboard,
  useWodLeaderboard,
  type LeaderboardEntry,
  type WodDivision,
} from '../../api/hooks/useChallenges';
import { useFetchAllPages } from '../../api/hooks/useFetchAllPages';
import { useMe } from '../../api/hooks/useMe';
import { LoadMore } from '../../components/LoadMore';
import { PageSizeChoice } from '../../components/PageSizeChoice';
import { Segmented } from '../../components/Segmented';
import { EmptyState } from '../../components/states/EmptyState';
import { ErrorState } from '../../components/states/ErrorState';
import { LoadingState } from '../../components/states/LoadingState';
import {
  challengeInstant,
  challengeTime,
  otherTimeZoneName,
} from '../../domain/format/challengeDates';
import { sharedRanks } from '../../domain/format/rank';
import type { PageSize } from '../../domain/pageSize';
import { deviceTimeZone } from '../../domain/timeZones';
import { usePageSize } from '../../lib/pageSize';
import { RxBadge } from '../activities/WodResultBox';
import { wodResultValue, type WodResult } from '../activities/wodResultValue';
import {
  LeaderboardRow,
  MY_ROW,
  OFFSCREEN_ROW,
  PodiumCard,
  UnscoredRow,
} from './LeaderboardEntries';
import { shownDivision, WOD_DIVISIONS } from './shownCategory';
import { useDivisionName } from './useDivisionName';

// How the WOD counts, as the server gives it with its ranking.
type Counting = Pick<WodResult, 'scoring' | 'variant' | 'max_unit'>;

/**
 * The rankings of a WOD, one at a time among men, women and scratch
 * (`division`, else the user's in the WOD, else the scratch), as the
 * leaderboard tab: its podium, whole on every page, then 10, 50 or every
 * line (kept on the device), each with its rank, result, Rx or Scaled, and
 * points, in the server's order (a For Time not finished after the finished
 * ones, Q-D). The result is the server's to give: members and admins only
 * (Q-J). Computed before the `lock` of the WOD's week, the points are said
 * provisional. Under it, those without a result yet, until the lock, as the
 * server lists them.
 */
export function WodLeaderboard({
  challengeId,
  wodId,
  division: asked,
  onDivision,
  lock,
}: {
  challengeId: string;
  wodId: string;
  /** The ranking chosen; null before any choice. */
  division: WodDivision | null;
  onDivision: (division: WodDivision) => void;
  /** The lock of the WOD's week, and the challenge's time zone. */
  lock?: { at: string; timeZone: string };
}) {
  const { t } = useTranslation();
  const divisionName = useDivisionName();
  const [size, setSize] = usePageSize('wodRanking');
  // The user's ranking of the WOD, with a result or not (shared with the leaderboard).
  const overall = useLeaderboard(challengeId);
  // Until it is known, none is shown, so that it does not change on screen.
  if (asked === null && overall.isPending) {
    return (
      <div className="mt-4">
        <LoadingState />
      </div>
    );
  }
  // Without the WOD's leaderboard, the user's division is unknown: never a
  // wrong one. A failed reload keeps the leaderboard loaded, and the ranking.
  if (asked === null && overall.data === undefined) {
    return (
      <div className="mt-4">
        <ErrorState error={overall.error} onRetry={() => void overall.refetch()} />
      </div>
    );
  }
  const division = shownDivision(overall.data?.categories ?? [], asked);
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
      <DivisionRanking
        // Its restarts on a stale cursor belong to one ranking.
        key={division}
        challengeId={challengeId}
        wodId={wodId}
        division={division}
        size={size}
        onSize={setSize}
        lock={lock}
      />
    </>
  );
}

/**
 * One ranking of the WOD: its podium, the rest by page, and the user's line
 * (`me`) while the page that holds it is not loaded yet (never twice).
 */
function DivisionRanking({
  challengeId,
  wodId,
  division,
  size,
  onSize,
  lock,
}: {
  challengeId: string;
  wodId: string;
  division: WodDivision;
  size: PageSize;
  onSize: (size: PageSize) => void;
  lock: { at: string; timeZone: string } | undefined;
}) {
  const { t, i18n } = useTranslation();
  const headingId = useId();
  const me = useMe();
  const ranking = useWodLeaderboard(challengeId, wodId, division, size);
  useFetchAllPages(ranking, size === 'all');

  const pages = ranking.data?.pages;
  const first = pages?.[0];
  const podium = first?.podium ?? [];
  const lines = pages?.flatMap((page) => page.entries) ?? [];
  const mine = first?.me ?? null;
  const apart =
    mine && ![...podium, ...lines].some((entry) => entry.user.id === mine.user.id) ? mine : null;
  const rest = apart ? [...lines, apart] : lines;
  const empty = first !== undefined && podium.length === 0 && rest.length === 0;
  const ties = sharedRanks([...podium, ...rest].map(({ rank }) => rank));
  const locale = i18n.resolvedLanguage ?? 'fr';
  const provisional =
    lock && first && Date.parse(first.computed_at) < Date.parse(lock.at) ? lock : undefined;
  const zone = lock && otherTimeZoneName(lock.timeZone, deviceTimeZone(), locale);
  // Whole on every page; empty once no result can be entered.
  const unscored = first?.unscored ?? [];
  const until = lock && challengeTime(lock.at, lock.timeZone, locale);

  // A podium card centres the score; a row puts it on the right.
  const entryProps = (entry: LeaderboardEntry, inPodium: boolean) => ({
    entry,
    type: 'wod' as const,
    me: entry.user.id === me.data?.id,
    href: undefined,
    tied: ties.has(entry.rank ?? 0),
    score: entry.score && first && (
      <WodScore counting={first.wod} score={entry.score} podium={inPodium} />
    ),
  });

  return (
    <>
      {/* Kept while the ranking reloads in its new size; hidden when it
          failed or ranks no one. */}
      {(ranking.isPending || (first && !empty)) && (
        <div className="mt-4">
          <PageSizeChoice size={size} onChange={onSize} />
        </div>
      )}
      {ranking.isPending ? (
        <div className="mt-4">
          <LoadingState />
        </div>
      ) : !first ? (
        // Nothing loaded: the ranking failed (a failed "load more" keeps it).
        <div className="mt-4">
          <ErrorState error={ranking.error} onRetry={() => void ranking.refetch()} />
        </div>
      ) : empty ? (
        <div className="mt-4">
          <EmptyState message={t('wodRanking.empty')} />
        </div>
      ) : (
        <>
          {podium.length > 0 && (
            <section aria-labelledby={`${headingId}-podium`} className="mt-5">
              <div className="flex items-baseline justify-between gap-3">
                <h2 id={`${headingId}-podium`} className="text-sm font-bold text-muted uppercase">
                  {t('leaderboard.podium')}
                </h2>
                {provisional && (
                  <span className="text-sm text-muted">{t('wodRanking.provisional')}</span>
                )}
              </div>
              <ol className="mt-2 grid grid-cols-3 gap-2">
                {podium.map((entry) => (
                  // Three cards side by side at 360 px; ties add more, on a new row.
                  <li key={entry.user.id} className="flex min-w-0">
                    <PodiumCard {...entryProps(entry, true)} />
                  </li>
                ))}
              </ol>
            </section>
          )}
          {rest.length > 0 && (
            <section aria-labelledby={`${headingId}-ranking`} className="mt-6">
              <h2 id={`${headingId}-ranking`} className="text-sm font-bold text-muted uppercase">
                {t('leaderboard.ranking')}
              </h2>
              <ol className="mt-2 grid grid-cols-1 gap-2">
                {rest.map((entry) => {
                  const props = entryProps(entry, false);
                  return (
                    <li key={entry.user.id} className={props.me ? MY_ROW : OFFSCREEN_ROW}>
                      <LeaderboardRow {...props} />
                    </li>
                  );
                })}
              </ol>
            </section>
          )}
          <LoadMore
            hasMore={ranking.hasNextPage}
            loading={ranking.isFetchingNextPage}
            // While every page is read, a failed reload also stops the reading.
            failed={ranking.isFetchNextPageError || (size === 'all' && ranking.isError)}
            auto={size === 'all'}
            onLoadMore={() => void ranking.fetchNextPage()}
          />
          {provisional && (
            <p className="mt-3 text-sm text-muted">
              {t('wodRanking.finalAt', {
                date: challengeInstant(provisional.at, provisional.timeZone, locale),
              })}
              {zone && <span className="block">{zone}</span>}
            </p>
          )}
        </>
      )}
      {unscored.length > 0 && (
        <section aria-labelledby={`${headingId}-unscored`} className="mt-6">
          <h2 id={`${headingId}-unscored`} className="text-sm font-bold text-muted uppercase">
            {t('wodRanking.unscored')}
          </h2>
          <ul className="mt-2 grid grid-cols-1 gap-2">
            {unscored.map((user) => (
              <li key={user.id}>
                <UnscoredRow user={user} me={user.id === me.data?.id} until={until} />
              </li>
            ))}
          </ul>
          {/* Named once: the note on the points above gives it when shown. */}
          {until && zone && (!provisional || empty) && (
            <p className="mt-3 text-sm text-muted">{zone}</p>
          )}
        </section>
      )}
    </>
  );
}

/** A result of the ranking, with Rx or Scaled, read out as on an activity card. */
function WodScore({
  counting,
  score,
  podium,
}: {
  counting: Counting;
  score: NonNullable<LeaderboardEntry['score']>;
  podium: boolean;
}) {
  const { t } = useTranslation();
  const { written, spoken } = wodResultValue({ ...counting, ...score }, t);
  return (
    // A long result wraps in a podium card, three across at 360 px.
    <span
      className={`flex flex-col gap-1 ${podium ? 'max-w-full min-w-0 items-center text-sm break-words' : 'shrink-0 items-end'}`}
    >
      <span className="font-bold tabular-nums">
        <span className="sr-only">{t('wodRanking.score')} </span>
        {/* The written value, hidden when a phrase reads it out instead. */}
        <span aria-hidden={spoken !== undefined || undefined}>{written}</span>
        {spoken !== undefined && <span className="sr-only">{spoken}</span>}
      </span>
      {score.rx !== null && <RxBadge rx={score.rx} />}
    </span>
  );
}
