import { Check, Medal } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useMatch, useSearchParams } from 'react-router';
import {
  useLeaderboard,
  type ChallengeDetail,
  type Leaderboard,
  type LeaderboardEntry,
  type OverallEntry,
} from '../../api/hooks/useChallenges';
import { ErrorState } from '../../components/states/ErrorState';
import { formatKm, formatMeters } from '../../domain/format/distance';
import { formatDuration } from '../../domain/format/duration';
import { CATEGORY_ICONS } from '../challenges/detail/categoryIcons';
import { useCategoryName } from '../challenges/detail/categoryNames';
import { useSportName } from '../challenges/create/useSportName';
import { DoubleOrNothingPill, EliminationStatusPill, TotalProgress } from './EliminationProgress';
import { minimumShare, STATUS_BARS } from './eliminationWeek';
import { MedalCounts } from './LeaderboardEntries';
import { hasStandings, myLines, shownDivision, shownRanking } from './shownCategory';
import { useDivisionName } from './useDivisionName';
import { useEliminationAmount } from './useEntryValue';

type CategoryRanking = Leaderboard['categories'][number];

const CARD = 'relative flex h-full min-h-40 flex-col gap-1 rounded-card p-4';
const CARD_ON = 'border-2 border-accent bg-accent-soft';
const CARD_RISK = 'border-2 border-risk-border bg-surface';
const CARD_OFF = 'border border-border bg-surface hover-border';
// Leaves room for the check circle in the card's corner.
const LABEL = 'flex items-center gap-2 pr-6 text-xs font-bold tracking-wide text-muted uppercase';

/**
 * « Où tu en es »: the user's place in the overall ranking (none in
 * CrossFit), then their line in each category of a challenge, in their
 * order, for an active participant of a started challenge (hasStandings);
 * the WOD has a card per ranking, the user's division then the scratch.
 * Each card is a link to the leaderboard of its ranking; the one the
 * leaderboard shows stands out (aria-current), the overall one by default
 * (decision of 2026-12-07). Every figure is the server's: value, rank among
 * the ranked ones, the elimination's week and status, the provisional
 * points. All the cards show in a grid, each with a check circle, ticked on
 * the ranking shown (decision of 2026-12-14).
 */
export function MyStandings({ challenge }: { challenge: ChallengeDetail }) {
  const { t } = useTranslation();
  const leaderboard = useLeaderboard(challenge.id);
  const [params] = useSearchParams();
  // The leaderboard is the challenge's first section, at its own address.
  const onLeaderboard = useMatch('/challenges/:challengeId') !== null;

  if (!hasStandings(challenge)) return null;
  if (!leaderboard.data) {
    // Loading, or failed above the leaderboard, which says so: nothing here.
    if (!leaderboard.isError || onLeaderboard) return null;
    return (
      <section aria-labelledby="my-standings" className="mt-6">
        <h2 id="my-standings" className="mb-3 font-display text-lg font-bold">
          {t('standings.title')}
        </h2>
        <ErrorState error={leaderboard.error} onRetry={() => void leaderboard.refetch()} />
      </section>
    );
  }
  const { categories } = leaderboard.data;
  const overall = leaderboard.data.overall;
  const ranking = onLeaderboard
    ? shownRanking(categories, params.get('category'), challenge.has_overall)
    : undefined;
  const shown = ranking === 'overall' ? ranking : ranking?.type;
  const division = shownDivision(categories, params.get('division'));
  const isShown = (category: CategoryRanking) =>
    category.type === shown && (category.type !== 'wod' || category.division === division);
  const cards = myLines(categories);
  if (cards.length === 0) return null;

  return (
    <section aria-labelledby="my-standings" className="mt-6">
      <h2 id="my-standings" className="font-display text-lg font-bold">
        {t('standings.title')}
      </h2>
      <p className="mt-1 text-sm text-muted">{t('standings.hint')}</p>
      {/* Two columns on a phone, one once the text is enlarged (rem). */}
      <ul className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(min(100%,9rem),1fr))] gap-3 md:grid-cols-3">
        {/* The user's overall line, as the server gives it (none in CrossFit). */}
        {challenge.has_overall && overall?.me && (
          <li>
            <Link
              to={`/challenges/${challenge.id}?category=overall`}
              aria-current={shown === 'overall' ? 'true' : undefined}
              className={`${CARD} ${shown === 'overall' ? CARD_ON : CARD_OFF}`}
            >
              <CheckCircle checked={shown === 'overall'} />
              <OverallCard
                entry={overall.me}
                rankedCount={overall.ranked_count}
                categoryCount={categories.length}
              />
            </Link>
          </li>
        )}
        {cards.map(({ category, entry }) => (
          <li key={`${category.type}-${category.division}`}>
            <Link
              to={`/challenges/${challenge.id}?category=${category.type}${
                category.division ? `&division=${category.division}` : ''
              }`}
              aria-current={isShown(category) ? 'true' : undefined}
              className={`${CARD} ${
                isShown(category)
                  ? CARD_ON
                  : entry.elimination?.status === 'at_risk'
                    ? CARD_RISK
                    : CARD_OFF
              }`}
            >
              <CheckCircle checked={isShown(category)} />
              <StandingCard
                category={category}
                entry={entry}
                referenceSport={challenge.reference_sport}
              />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Decorative: the link's aria-current says which card is chosen. */
function CheckCircle({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`absolute top-3.5 right-3.5 flex size-5 items-center justify-center rounded-full ${
        checked ? 'bg-accent text-on-accent' : 'border-2 border-border-dashed'
      }`}
    >
      {checked && <Check size={14} strokeWidth={3} />}
    </span>
  );
}

/**
 * The user's place in the overall ranking: their medals (a count of 0
 * shown too) and the server's rank among the ranked ones.
 */
function OverallCard({
  entry,
  rankedCount,
  categoryCount,
}: {
  entry: OverallEntry;
  rankedCount: number;
  categoryCount: number;
}) {
  const { t } = useTranslation();
  return (
    <>
      <span className={LABEL}>
        <Medal aria-hidden="true" size={16} strokeWidth={2} className="flex-none" />
        {t('leaderboard.overall.name')}
      </span>
      <MedalCounts entry={entry} variant="card" />
      <span className="text-sm text-muted">{t('standings.overall', { count: categoryCount })}</span>
      <span className="mt-auto pt-3 font-bold">
        {entry.rank !== null &&
          t('challenges.rank', {
            rank: t('leaderboard.rank', { count: entry.rank, ordinal: true }),
            count: rankedCount,
          })}
      </span>
    </>
  );
}

function StandingCard({
  category,
  entry,
  referenceSport,
}: {
  category: CategoryRanking;
  entry: LeaderboardEntry;
  referenceSport: string;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? 'fr';
  const categoryName = useCategoryName(referenceSport);
  const divisionName = useDivisionName();
  const sportName = useSportName();
  const amount = useEliminationAmount();
  // Inside a sentence: "en course, cette semaine".
  const sport = sportName(referenceSport).toLocaleLowerCase(locale);
  const Icon = CATEGORY_ICONS[category.type];
  const elimination = entry.elimination;
  const status =
    elimination?.status && elimination.status !== 'eliminated' ? elimination.status : null;
  const km = (meters: number) => formatKm(meters / 1000, locale);
  // A survivor's week with a minimum: its meters against it, and a bar.
  const minimum = status && elimination ? elimination.minimum_meters : null;

  let value = '';
  let detail: string | null = null;
  if (entry.value !== null) {
    if (category.type === 'cumulative_time') {
      value = formatDuration(entry.value);
      detail = t('standings.time');
    } else if (category.type === 'cumulative_distance') {
      value = km(entry.value);
      detail = t('standings.distance');
    } else if (category.type === 'cumulative_elevation') {
      value = formatMeters(entry.value, locale);
      detail = t('standings.elevation');
    } else if (category.type === 'points' || category.type === 'wod') {
      value = t('leaderboard.points', { count: entry.value });
      detail = entry.provisional_points
        ? t('leaderboard.provisional', { count: entry.provisional_points })
        : null;
    }
  }
  if (category.type === 'elimination' && elimination) {
    // During a week with a minimum, the amount of this week against it;
    // else (week 1, eliminated, after the end) the cumulative amount. The
    // survivors are ranked by their total progress (shown under it, as the
    // server gives it), or by this amount when the challenge ranks by
    // cumulative distance (no progress, as for the eliminated).
    value =
      minimum === null
        ? entry.value === null
          ? ''
          : amount(entry.value)
        : t('standings.eliminationValue', {
            done: amount(elimination.distance_meters),
            minimum: amount(minimum),
          });
    detail = t(
      minimum === null
        ? 'standings.elimination'
        : elimination.double_or_nothing
          ? 'standings.eliminationDouble'
          : 'standings.eliminationWeek',
      { sport },
    );
  }

  const eliminatedWeek = elimination?.eliminated_week ?? null;
  return (
    <>
      <span className={LABEL}>
        <Icon aria-hidden="true" size={16} strokeWidth={2} className="flex-none" />
        {categoryName(category.type)}
        {category.division && ` · ${divisionName(category.division)}`}
      </span>
      {minimum !== null && elimination?.double_or_nothing && (
        <span className="mt-1 flex">
          <DoubleOrNothingPill />
        </span>
      )}
      {/* No value only for one who abandoned, who has no cards: nothing shown. */}
      {value && <span className="mt-1 font-display text-3xl font-bold tabular-nums">{value}</span>}
      {detail && <span className="text-sm text-muted">{detail}</span>}
      {status && elimination && minimum !== null && (
        // The figures are written above.
        <span aria-hidden="true" className="mt-1 block h-2.5 overflow-hidden rounded-full bg-track">
          <span
            className={`block h-full rounded-full ${STATUS_BARS[status]}`}
            style={{ width: `${minimumShare(elimination.distance_meters, minimum) * 100}%` }}
          />
        </span>
      )}
      {elimination && <TotalProgress meters={elimination.progress_meters} />}
      <span className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3 font-bold">
        {eliminatedWeek !== null
          ? t('leaderboard.eliminated', { week: eliminatedWeek })
          : entry.rank !== null &&
            t('challenges.rank', {
              rank: t('leaderboard.rank', { count: entry.rank, ordinal: true }),
              count: category.ranked_count,
            })}
        {status && status !== 'in_progress' && <EliminationStatusPill status={status} />}
      </span>
    </>
  );
}
