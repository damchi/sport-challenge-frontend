import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  type ChallengeDetail,
  type OverallEntry,
  useOverallLeaderboard,
} from '../../api/hooks/useChallenges';
import { useFetchAllPages } from '../../api/hooks/useFetchAllPages';
import { LoadMore } from '../../components/LoadMore';
import { PageSizeChoice } from '../../components/PageSizeChoice';
import { EmptyState } from '../../components/states/EmptyState';
import { ErrorState } from '../../components/states/ErrorState';
import { LoadingState } from '../../components/states/LoadingState';
import { sharedRanks } from '../../domain/format/rank';
import type { PageSize } from '../../domain/pageSize';
import {
  EmptyPodium,
  MedalCounts,
  MY_ROW,
  OFFSCREEN_ROW,
  OutRow,
  OverallPodiumCard,
  OverallRow,
} from './LeaderboardEntries';
import { MedalsBreakdownSheet, type MedalsParticipant } from './MedalsBreakdown';
import { hasMedal, MEDAL_COLUMN } from './medals';
import { useTellComputedAt } from './rowsComputedAt';

/** The title of those without a medal: with medallists or not, tied or not. */
const NO_MEDAL_TITLES = {
  medallists: { alone: 'leaderboard.overall.noMedal', tied: 'leaderboard.overall.noMedalTied' },
  nobody: { alone: 'leaderboard.overall.everyone', tied: 'leaderboard.overall.everyoneTied' },
} as const;

/**
 * The overall ranking, by medals (README §2): its podium (the server's ranks
 * 1 to 3 with a medal, ties included), then the other medallists with their
 * rank and medals, then apart those without a medal, tied, as the server
 * orders them, page by page like a category, the user's line on screen in
 * its section even before its page is loaded, and apart, without a rank,
 * those who abandoned. An entry opens where its medals come from, and the
 * participant's activities from there (like the grand prix).
 */
export function OverallLeaderboard({
  challengeId,
  referenceSport,
  currentWeek,
  weeks,
  linked,
  myId,
  size,
  onSize,
}: {
  challengeId: string;
  /** The challenge's reference sport, which names its elimination. */
  referenceSport: string;
  /** The challenge's current week, said in the medals sheet; null outside the challenge. */
  currentWeek: number | null;
  /** The challenge's weeks, whose locks end the provisional medals of the sheet. */
  weeks: ChallengeDetail['weeks'];
  /** Whether the user may open a participant's activities. */
  linked: boolean;
  myId: string | undefined;
  size: PageSize;
  onSize: (size: PageSize) => void;
}) {
  const { t } = useTranslation();
  const ranking = useOverallLeaderboard(challengeId, size);
  const [detailed, setDetailed] = useState<MedalsParticipant | null>(null);
  useFetchAllPages(ranking, size === 'all');

  const pages = ranking.data?.pages;
  const first = pages?.[0];
  useTellComputedAt(first?.computed_at);
  // Ranked medallists only (openapi.yaml): never one who abandoned, even with medals.
  const podium = first?.podium ?? [];
  const loaded = [...podium, ...(pages?.flatMap((page) => page.entries) ?? [])];
  const mine = first?.me ?? null;
  // Not loaded yet: shown after the loaded lines, until its page is.
  const lines =
    mine && !loaded.some((entry) => entry.user.id === mine.user.id) ? [...loaded, mine] : loaded;
  const ranked = lines.filter((entry) => !entry.abandoned);
  const rest = ranked.filter((entry) => !podium.includes(entry));
  const medallists = rest.filter(hasMedal);
  const withoutMedal = rest.filter((entry) => !hasMedal(entry));
  const out = lines.filter((entry) => entry.abandoned);
  const ties = sharedRanks(ranked.map((entry) => entry.rank));
  // Tied as their rows say it: at least two loaded lines share their rank.
  const noMedalTied = ties.has(withoutMedal[0]?.rank ?? 0);
  // The podium holds the medallists only: empty, nobody has one.
  const noMedalTitle =
    NO_MEDAL_TITLES[podium.length > 0 ? 'medallists' : 'nobody'][noMedalTied ? 'tied' : 'alone'];
  const rowProps = (entry: OverallEntry) => {
    const me = entry.user.id === myId;
    const href = linked ? `/challenges/${challengeId}/participants/${entry.user.id}` : undefined;
    return {
      me,
      // Rows show once the first page is read. It is read first, the others
      // at that instant or later: a medal is never said final too early.
      onOpen: (name: string) =>
        first && setDetailed({ name, me, href, entry, computedAt: first.computed_at }),
    };
  };
  const rows = (entries: OverallEntry[]) => (
    <ol className="mt-2 grid grid-cols-1 gap-2">
      {entries.map((entry) => {
        const props = rowProps(entry);
        return (
          <li key={entry.user.id} className={props.me ? MY_ROW : OFFSCREEN_ROW}>
            <OverallRow entry={entry} tied={ties.has(entry.rank ?? 0)} {...props} />
          </li>
        );
      })}
    </ol>
  );

  const empty = first !== undefined && lines.length === 0;
  return (
    <>
      {/* Kept while the ranking reloads in its new size (the focus stays on
          it); hidden when it failed or ranks no one. */}
      {(ranking.isPending || (first && !empty)) && (
        <div className="mt-4">
          <PageSizeChoice size={size} onChange={onSize} />
        </div>
      )}

      {ranking.isPending ? (
        <LoadingState />
      ) : !first ? (
        // Nothing loaded: the ranking failed (a failed "load more" keeps it).
        <div className="mt-4">
          <ErrorState error={ranking.error} onRetry={() => void ranking.refetch()} />
        </div>
      ) : empty ? (
        <div className="mt-4">
          <EmptyState message={t('leaderboard.empty')} />
        </div>
      ) : (
        <>
          {ranked.length > 0 && (
            <section aria-labelledby="leaderboard-podium" className="mt-5">
              <h3 id="leaderboard-podium" className="text-sm font-bold text-muted uppercase">
                {t('leaderboard.podium')}
              </h3>
              {/* Medallists only: nobody yet, its three places stay empty. */}
              {podium.length === 0 ? (
                <>
                  <EmptyPodium />
                  <p className="mt-2 text-sm">{t('leaderboard.overall.emptyPodium')}</p>
                </>
              ) : (
                /* Three cards side by side at 360 px; ties add more, on a new row. */
                <ol className="mt-2 grid grid-cols-3 gap-2">
                  {podium.map((entry) => (
                    <li key={entry.user.id} className="flex min-w-0">
                      <OverallPodiumCard
                        entry={entry}
                        tied={ties.has(entry.rank ?? 0)}
                        {...rowProps(entry)}
                      />
                    </li>
                  ))}
                </ol>
              )}
            </section>
          )}

          {medallists.length > 0 && (
            <section aria-labelledby="leaderboard-ranking" className="mt-6">
              <div className="flex items-baseline justify-between gap-3">
                <h3 id="leaderboard-ranking" className="text-sm font-bold text-muted uppercase">
                  {t('leaderboard.ranking')}
                </h3>
                {/* Above the medals of the rows: their padding and border (1 px
                    off on a 1 px border); a screen reader reads each row's medals
                    already. */}
                <span
                  aria-hidden="true"
                  className="flex gap-3 pr-3.5 text-xs font-bold text-muted uppercase"
                >
                  <span className={MEDAL_COLUMN}>{t('leaderboard.overall.gold')}</span>
                  <span className={MEDAL_COLUMN}>{t('leaderboard.overall.silver')}</span>
                  <span className={MEDAL_COLUMN}>{t('leaderboard.overall.bronze')}</span>
                </span>
              </div>
              {rows(medallists)}
            </section>
          )}

          {withoutMedal.length > 0 && (
            <section aria-labelledby="leaderboard-no-medal" className="mt-6">
              <h3 id="leaderboard-no-medal" className="text-sm font-bold text-muted uppercase">
                {t(noMedalTitle)}
              </h3>
              {rows(withoutMedal)}
            </section>
          )}

          {out.length > 0 && (
            <section aria-labelledby="leaderboard-out" className="mt-6">
              <h3 id="leaderboard-out" className="text-sm font-bold text-muted uppercase">
                {t('leaderboard.overall.out')}
              </h3>
              <ul className="mt-2 grid grid-cols-1 gap-2">
                {out.map((entry) => (
                  <li key={entry.user.id} className={OFFSCREEN_ROW}>
                    <OutRow entry={entry} href={undefined} {...rowProps(entry)}>
                      {/* The medals of the weeks locked before they left, no rank. */}
                      {hasMedal(entry) && <MedalCounts entry={entry} />}
                    </OutRow>
                  </li>
                ))}
              </ul>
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

          <MedalsBreakdownSheet
            participant={detailed}
            referenceSport={referenceSport}
            currentWeek={currentWeek}
            weeks={weeks}
            onClose={() => setDetailed(null)}
          />
        </>
      )}
    </>
  );
}
