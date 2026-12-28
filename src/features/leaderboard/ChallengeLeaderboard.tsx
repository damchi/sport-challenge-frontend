import { Dices } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams, useSearchParams } from 'react-router';
import {
  useCategoryLeaderboard,
  useChallenge,
  useLeaderboard,
  type CategoryType,
  type ChallengeDetail,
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
import { canSeeParticipantActivities, hasProgram, startedWeeks } from '../../domain/challenge';
import {
  challengeInstant,
  challengePeriod,
  timeZoneName,
} from '../../domain/format/challengeDates';
import { sharedRanks } from '../../domain/format/rank';
import type { PageSize } from '../../domain/pageSize';
import { usePageSize } from '../../lib/pageSize';
import { inputClass } from '../challenges/create/fields';
import { useCategoryExplanation, useCategoryName } from '../challenges/detail/categoryNames';
import { isOut } from '../../domain/rankingChanges';
import { WeekPicker } from '../challenges/program/WeekPicker';
import { EliminationContext } from './EliminationProgress';
import { LeaderboardRow, MY_ROW, OFFSCREEN_ROW, OutRow, PodiumCard } from './LeaderboardEntries';
import { PointsBreakdownSheet, type PointsParticipant } from './PointsBreakdown';
import { OverallLeaderboard } from './OverallLeaderboard';
import { useTellComputedAt } from './rowsComputedAt';
import {
  askedDivision,
  hasStandings,
  myLines,
  shownDivision,
  shownRanking,
  shownWeek,
  WOD_DIVISIONS,
} from './shownCategory';
import { useDivisionName } from './useDivisionName';
import { WeekWods } from './WeekWods';
import { WeeksBreakdownSheet } from './WeeksBreakdown';
import { hasWeeks } from './weeksCategory';

const SEGMENT =
  'min-h-11 min-w-fit flex-1 rounded-tab px-2 py-1 text-sm leading-tight font-semibold';
const SEGMENT_ON = 'bg-segment-active text-ink shadow-[0_1px_3px_rgba(22,24,29,.12)]';
const SEGMENT_OFF = 'text-muted hover-ink';

/**
 * Leaderboard tab of a challenge: one ranking at a time, the overall one (by
 * medals, see OverallLeaderboard) when the challenge has it, or one of the 1
 * to 5 categories (the choice lives in the address, ?category=, set by
 * the cards of « Où tu en es »; without them, by a selector here, and no
 * choice with a single ranking). A category shows what it ranks, its podium (ranks 1
 * to 3, ties included, always whole), then the rest of its ranking, 10, 50 or
 * every line after the podium (one choice for every category, kept on the
 * device), and, apart, the participants who abandoned or, in the
 * elimination, were eliminated. The WOD has three rankings, men, women and
 * scratch (?division=, else the user's), overall or of a started week
 * (?week=, set by the week chips); its members may instead list the WODs of a
 * started week (?view=wods), each opening its ranking. Ranks, order and
 * statuses are the server's.
 * The user's row stands out and stays on screen, even before the page that
 * holds it is loaded. No live update in V1: the page's banner says when the
 * server computed it, or that the results are final.
 * The other categories also rank by week (?week=, their total without), except
 * a week to come, which the API refuses.
 * Rendered under the challenge page, which has already loaded the challenge.
 */
export function ChallengeLeaderboard() {
  const { challengeId = '' } = useParams();
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const challenge = useChallenge(challengeId);
  // The whole leaderboard of « Où tu en es » (shared with it): whether its cards show.
  const leaderboard = useLeaderboard(challengeId);
  const me = useMe();
  const [size, setSize] = usePageSize('leaderboard');
  // A hook comes before the early returns; the name is only read once the
  // challenge has loaded, so the fallback never shows.
  const categoryName = useCategoryName(challenge.data?.reference_sport ?? 'run');
  const explanation = useCategoryExplanation();
  const divisionName = useDivisionName();

  if (!challenge.data) return null;
  // The cards of « Où tu en es » and the user's division of the WOD are the
  // whole leaderboard's: the ranking shown waits for it.
  if (leaderboard.isPending) return <LoadingState />;
  const { categories, has_overall: hasOverall } = challenge.data;
  // The cards of « Où tu en es », when the page shows them, choose the ranking.
  const cardsChoose =
    hasStandings(challenge.data) && myLines(leaderboard.data?.categories ?? []).length > 0;
  // The overall ranking opens by default (decision of 2026-12-07).
  const shown = shownRanking(categories, params.get('category'), hasOverall);
  if (!shown) return <EmptyState message={t('leaderboard.empty')} />;
  const type = shown === 'overall' ? shown : shown.type;
  const types = [
    ...(hasOverall ? (['overall'] as const) : []),
    ...categories.map((item) => item.type),
  ];

  const weeks = type === 'wod' ? startedWeeks(challenge.data) : [];
  // The WOD ranks its started weeks only; another category says of a week to
  // come, by the challenge's current week (the server's), that it has not started.
  const week = shownWeek(type === 'wod' ? weeks : challenge.data.weeks, params.get('week'));
  const { status, current_week: currentWeek } = challenge.data;
  const upcoming =
    week !== undefined && status !== 'finished' && (currentWeek === null || week > currentWeek);
  // The one « Semaine » opens: the current week, the last once finished.
  const lastWeek = weeks.at(-1)?.number;
  // « Par WOD » reads the program: its members only (backend README §2.5, Q8).
  const byWod = type === 'wod' && hasProgram(challenge.data);
  const wodsWeek = byWod && params.get('view') === 'wods' ? (week ?? lastWeek) : undefined;
  const chosenWeek = wodsWeek ?? week;
  const period = wodsWeek !== undefined ? 'wods' : week === undefined ? 'general' : 'week';

  // Without a choice in the address, the whole leaderboard (loaded above) says
  // which ranking of the WOD is the user's; when it failed, an error, never a
  // wrong division (decision of 2026-12-08).
  // « Par WOD » shows no division.
  const divisionUnknown =
    type === 'wod' &&
    wodsWeek === undefined &&
    askedDivision(params.get('division')) === undefined &&
    leaderboard.data === undefined;
  const division =
    type === 'wod' && !divisionUnknown
      ? shownDivision(leaderboard.data?.categories ?? [], params.get('division'))
      : undefined;

  const choose = (changes: Partial<Record<'category' | 'division' | 'week' | 'view', string>>) => {
    const next = new URLSearchParams(params);
    for (const [param, value] of Object.entries(changes)) {
      if (value === undefined) next.delete(param);
      else next.set(param, value);
    }
    setParams(next, { replace: true });
  };

  return (
    <section
      aria-labelledby="leaderboard-title"
      className="rounded-card border border-border bg-surface p-3 md:p-4 lg:p-5"
    >
      {types.length > 1 && !cardsChoose && (
        <div
          role="group"
          aria-label={t('leaderboard.categories')}
          // The categories share a line, and wrap when the text is enlarged.
          className="mb-4 flex flex-wrap rounded-row bg-segment p-1"
        >
          {types.map((choice) => (
            <button
              key={choice}
              type="button"
              aria-pressed={choice === type}
              onClick={() => choose({ category: choice })}
              className={`${SEGMENT} ${choice === type ? SEGMENT_ON : SEGMENT_OFF}`}
            >
              {choice === 'overall' ? t('leaderboard.overall.name') : categoryName(choice)}
            </button>
          ))}
        </div>
      )}
      <h2 id="leaderboard-title" className="font-display text-lg font-bold">
        {t('leaderboard.title', {
          category: type === 'overall' ? t('leaderboard.overall.name') : categoryName(type),
        })}
      </h2>
      <p className="mt-1 text-sm text-muted">
        {type === 'overall'
          ? t('leaderboard.overall.explanation')
          : explanation(
              type,
              challenge.data.reference_sport,
              challenge.data.elimination_first_week_minimum_meters,
              challenge.data.elimination_ranking,
            )}
      </p>

      {division && (
        // Side by side on the web, the weeks under the period they belong to.
        <div className="mt-4 grid grid-cols-1 items-start gap-3 md:grid-cols-2">
          {lastWeek !== undefined && (
            <div className="grid grid-cols-1 gap-3">
              <Segmented
                legend={t('leaderboard.period')}
                hideLegend
                options={byWod ? ['general', 'week', 'wods'] : ['general', 'week']}
                selected={period}
                // A week chosen stays from « Semaine » to « Par WOD » and back.
                onSelect={(value) =>
                  choose({
                    week: value === 'general' ? undefined : String(chosenWeek ?? lastWeek),
                    view: value === 'wods' ? 'wods' : undefined,
                  })
                }
                label={(value) =>
                  value === 'week'
                    ? t('pointsBreakdown.week', { week: chosenWeek ?? lastWeek })
                    : t(value === 'wods' ? 'leaderboard.byWod' : 'leaderboard.general')
                }
              />
              {chosenWeek !== undefined && weeks.length > 1 && (
                <WeekPicker
                  weeks={weeks}
                  currentWeek={challenge.data.current_week}
                  selected={chosenWeek}
                  onSelect={(number) => choose({ week: String(number) })}
                />
              )}
            </div>
          )}
          {/* Each WOD's ranking has its own choice of division. */}
          {wodsWeek === undefined && (
            <Segmented
              legend={t('leaderboard.divisions')}
              hideLegend
              options={WOD_DIVISIONS}
              selected={division}
              onSelect={(value) => choose({ division: value })}
              label={divisionName}
            />
          )}
        </div>
      )}
      {divisionUnknown ? (
        <div className="mt-4">
          <ErrorState error={leaderboard.error} onRetry={() => void leaderboard.refetch()} />
        </div>
      ) : type === 'overall' ? (
        <OverallLeaderboard
          challengeId={challenge.data.id}
          referenceSport={challenge.data.reference_sport}
          currentWeek={challenge.data.current_week}
          weeks={challenge.data.weeks}
          linked={canSeeParticipantActivities(challenge.data.my_role)}
          myId={me.data?.id}
          size={size}
          onSize={setSize}
        />
      ) : wodsWeek !== undefined ? (
        <WeekWods challenge={challenge.data} week={wodsWeek} />
      ) : (
        <>
          {type !== 'wod' && (
            <WeekChoice
              challenge={challenge.data}
              week={week}
              onWeek={(choice) =>
                choose({ week: choice === undefined ? undefined : String(choice) })
              }
            />
          )}
          {upcoming ? (
            <div className="mt-4">
              <EmptyState message={t('leaderboard.weekUpcoming')} />
            </div>
          ) : (
            <CategoryLeaderboard
              // Its own state (the participant detailed) belongs to one ranking.
              key={division ?? type}
              challenge={challenge.data}
              type={type}
              division={division}
              week={week}
              myId={me.data?.id}
              size={size}
              onSize={setSize}
            />
          )}
        </>
      )}
    </section>
  );
}

/**
 * The total of a category or one of its weeks, the current one first (week 1
 * before the start, the last after the end), chosen among every week with its
 * days in the challenge's time zone.
 */
function WeekChoice({
  challenge,
  week,
  onWeek,
}: {
  challenge: ChallengeDetail;
  week: number | undefined;
  onWeek: (week: number | undefined) => void;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? 'fr';
  const firstWeek =
    challenge.current_week ?? (challenge.status === 'finished' ? challenge.week_count : 1);
  const views = [
    { label: t('leaderboard.total'), week: undefined, on: week === undefined },
    { label: t('leaderboard.byWeek'), week: firstWeek, on: week !== undefined },
  ];
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3">
      <div
        role="group"
        aria-label={t('leaderboard.view')}
        className="flex rounded-row bg-segment p-1"
      >
        {views.map((view) => (
          <button
            key={view.label}
            type="button"
            aria-pressed={view.on}
            onClick={() => !view.on && onWeek(view.week)}
            className={`${SEGMENT} px-4 ${view.on ? SEGMENT_ON : SEGMENT_OFF}`}
          >
            {view.label}
          </button>
        ))}
      </div>
      {week !== undefined && (
        <label className="flex items-center gap-2 text-sm font-semibold">
          {t('leaderboard.week')}
          <select
            value={week}
            onChange={(event) => onWeek(Number(event.target.value))}
            className={`${inputClass} mt-0 h-11 font-normal`}
          >
            {challenge.weeks.map((item) => (
              <option key={item.number} value={item.number}>
                {t('leaderboard.weekOption', {
                  week: item.number,
                  ...challengePeriod(item.starts_at, item.ends_at, challenge.timezone, locale),
                })}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}

/**
 * The ranking of one category, or of one division of the WOD, in total or of a
 * week: its podium, whole on every page, the lines after it page by page, and
 * the user's line, from `me`, while the page that
 * holds it is not loaded yet (never twice).
 */
function CategoryLeaderboard({
  challenge,
  type,
  division,
  week,
  myId,
  size,
  onSize,
}: {
  challenge: ChallengeDetail;
  type: CategoryType;
  division: WodDivision | undefined;
  /** A week of the challenge, else its total. */
  week: number | undefined;
  myId: string | undefined;
  size: PageSize;
  onSize: (size: PageSize) => void;
}) {
  const { t, i18n } = useTranslation();
  const ranking = useCategoryLeaderboard(challenge.id, type, size, division, week);
  useFetchAllPages(ranking, size === 'all');

  const pages = ranking.data?.pages;
  const first = pages?.[0];
  useTellComputedAt(first?.computed_at);
  const podiumLines = first?.podium ?? [];
  const lines = pages?.flatMap((page) => page.entries) ?? [];
  const empty = first !== undefined && podiumLines.length === 0 && lines.length === 0;

  // In the server's order: the survivors, those in a double-or-nothing week,
  // the eliminated, then the abandoned.
  const loaded = [...podiumLines, ...lines];
  const mine = first?.me ?? null;
  // Not loaded yet: shown after the loaded lines it comes after, until its page is.
  const apart = mine && !loaded.some((entry) => entry.user.id === mine.user.id) ? mine : null;
  // A double-or-nothing week ranks apart, between the survivors and the eliminated.
  const inDouble = (entry: LeaderboardEntry) =>
    !isOut(entry) && entry.elimination?.double_or_nothing === true;
  // An eliminated one keeps out of the podium, even at the end (decision of
  // 2026-11-20), and so does one in a double-or-nothing week.
  const survives = (entry: LeaderboardEntry) => !isOut(entry) && !inDouble(entry);
  const podium = podiumLines.filter(survives);
  const rest = [...lines.filter(survives), ...(apart && survives(apart) ? [apart] : [])];
  const doubles = [
    ...podiumLines.filter(inDouble),
    ...lines.filter(inDouble),
    ...(apart && inDouble(apart) ? [apart] : []),
  ];
  const out = [
    ...podiumLines.filter(isOut),
    ...lines.filter(isOut),
    ...(apart && isOut(apart) ? [apart] : []),
  ];
  // « ex æquo » among the loaded lines: a tie with a line not loaded yet is
  // noted once its page is (the rank itself is always the server's).
  const ties = sharedRanks([...podium, ...rest, ...doubles].map((entry) => entry.rank));
  const linked = canSeeParticipantActivities(challenge.my_role);
  // Grand prix, cumulative time, distance, elevation and elimination: an entry
  // opens its points or its weeks (the activities are reached from there);
  // another category of the leaderboard links to the activities.
  const [detailed, setDetailed] = useState<PointsParticipant | null>(null);
  const activitiesOf = (userId: string) =>
    linked ? `/challenges/${challenge.id}/participants/${userId}` : undefined;
  const rowProps = (entry: LeaderboardEntry) => {
    const userId = entry.user.id;
    const me = userId === myId;
    const href = activitiesOf(userId);
    const weekly = week !== undefined;
    if (type !== 'points' && !hasWeeks(type)) return { type, me, href, weekly };
    return {
      type,
      me,
      weekly,
      href: undefined,
      onOpen: (name: string) => setDetailed({ userId, name, me, href }),
    };
  };
  const locale = i18n.resolvedLanguage ?? 'fr';
  const zone = timeZoneName(challenge.timezone, locale);
  const lockedAt = challenge.weeks.find((item) => item.number === week)?.locks_at;
  const rankedRow = (entry: LeaderboardEntry) => {
    const props = rowProps(entry);
    return (
      <li key={entry.user.id} className={props.me ? MY_ROW : OFFSCREEN_ROW}>
        <LeaderboardRow entry={entry} tied={ties.has(entry.rank ?? 0)} {...props} />
      </li>
    );
  };

  return (
    <>
      {type === 'wod' && first?.week && (
        <p className="mt-4 text-sm text-muted">
          {t(first.week.locked ? 'leaderboard.wodWeekLocked' : 'leaderboard.wodWeekProvisional', {
            week: first.week.number,
            zone,
          })}
        </p>
      )}
      {type !== 'wod' && first?.week?.locked === false && lockedAt && (
        <p className="mt-4 text-sm text-muted">
          {t('leaderboard.weekProvisional', {
            date: challengeInstant(lockedAt, challenge.timezone, locale),
          })}
        </p>
      )}

      {/* While the server still gives provisional points: until the last
          week locks, after the challenge's end too. */}
      {(type === 'points' || type === 'wod') &&
        [...loaded, ...(mine ? [mine] : [])].some((entry) => entry.provisional_points !== null) && (
          <p className="mt-4 text-sm text-muted">{t('leaderboard.pointsRule', { zone })}</p>
        )}

      {/* Only during the weeks of the challenge: the minimum then applies. */}
      {type === 'elimination' && challenge.current_week !== null && (
        <EliminationContext challenge={challenge} />
      )}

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
          <EmptyState
            message={t(
              division
                ? 'leaderboard.emptyDivision'
                : week
                  ? 'leaderboard.weekEmpty'
                  : 'leaderboard.empty',
            )}
          />
        </div>
      ) : (
        <>
          {podium.length > 0 && (
            <section aria-labelledby="leaderboard-podium" className="mt-5">
              <h3 id="leaderboard-podium" className="text-sm font-bold text-muted uppercase">
                {t('leaderboard.podium')}
              </h3>
              <ol className="mt-2 grid grid-cols-3 gap-2">
                {podium.map((entry) => (
                  <li
                    key={entry.user.id}
                    // Three cards side by side at 360 px; ties add more, on a new row.
                    className="flex min-w-0"
                  >
                    <PodiumCard
                      entry={entry}
                      tied={ties.has(entry.rank ?? 0)}
                      {...rowProps(entry)}
                    />
                  </li>
                ))}
              </ol>
            </section>
          )}

          {rest.length > 0 && (
            <section aria-labelledby="leaderboard-ranking" className="mt-6">
              <h3 id="leaderboard-ranking" className="text-sm font-bold text-muted uppercase">
                {t('leaderboard.ranking')}
              </h3>
              <ol className="mt-2 grid grid-cols-1 gap-2">{rest.map(rankedRow)}</ol>
            </section>
          )}

          {doubles.length > 0 && (
            <section aria-labelledby="leaderboard-double" className="mt-6">
              <h3
                id="leaderboard-double"
                className="flex items-center gap-2 text-sm font-bold text-muted uppercase"
              >
                <Dices aria-hidden="true" size={16} strokeWidth={2} className="flex-none" />
                {t('leaderboard.double')}
              </h3>
              <p className="mt-1 text-sm text-muted">{t('leaderboard.doubleRule')}</p>
              <ol className="mt-2 grid grid-cols-1 gap-2">{doubles.map(rankedRow)}</ol>
            </section>
          )}

          {out.length > 0 && (
            <section aria-labelledby="leaderboard-out" className="mt-6">
              <h3 id="leaderboard-out" className="text-sm font-bold text-muted uppercase">
                {t('leaderboard.out')}
              </h3>
              <ul className="mt-2 grid grid-cols-1 gap-2">
                {out.map((entry) => (
                  <li key={entry.user.id} className={OFFSCREEN_ROW}>
                    <OutRow entry={entry} {...rowProps(entry)} />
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

          {type === 'points' && (
            <PointsBreakdownSheet
              challenge={challenge}
              participant={detailed}
              onClose={() => setDetailed(null)}
            />
          )}
          {hasWeeks(type) && (
            <WeeksBreakdownSheet
              challenge={challenge}
              category={type}
              participant={detailed}
              onClose={() => setDetailed(null)}
            />
          )}
        </>
      )}
    </>
  );
}
