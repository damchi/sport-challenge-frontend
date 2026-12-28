import { Trophy } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { ChallengeDetail, OverallEntry } from '../../api/hooks/useChallenges';
import { Sheet } from '../../components/Sheet';
import { EmptyState } from '../../components/states/EmptyState';
import { useCategoryName } from '../challenges/detail/categoryNames';
import { isProvisional, MEDAL_COLORS, medalsByWeek, type MedalWeek } from './medals';

/** The participant whose medals are detailed, as the overall ranking names them. */
export interface MedalsParticipant {
  name: string;
  /** The signed-in user: « Tes médailles ». */
  me: boolean;
  /** Address of the participant's activities, for those who may open them. */
  href: string | undefined;
  /** Their line of the overall ranking: rank, medal counts and medals. */
  entry: OverallEntry;
  /** When the server computed that line, kept with it: its medals are those of that instant. */
  computedAt: string;
}

type Medal = OverallEntry['medals'][number];

const PLACES = ['gold', 'silver', 'bronze'] as const;

/**
 * Where the medals of a participant of the overall ranking come from, in a
 * sheet over the leaderboard: their counts, then one line per week, the
 * most recent first (« en cours » for the challenge's current week,
 * « provisoire » for the others that may still change), the final medals
 * last, each medal with its place and the category of its podium. The totals
 * only add up what the server gives: no medal is worked out here.
 */
export function MedalsBreakdownSheet({
  participant,
  referenceSport,
  currentWeek,
  weeks,
  onClose,
}: {
  participant: MedalsParticipant | null;
  /** The sport the elimination is run in, which names it. */
  referenceSport: string;
  /** The challenge's current week; null before the start and after the end. */
  currentWeek: number | null;
  /** The challenge's weeks, whose locks end their provisional medals. */
  weeks: ChallengeDetail['weeks'];
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const title = participant
    ? participant.me
      ? t('medalsBreakdown.titleMine')
      : t('medalsBreakdown.title', { name: participant.name })
    : '';
  return (
    <Sheet open={participant !== null} title={title} onClose={onClose}>
      {participant && (
        <Breakdown
          participant={participant}
          referenceSport={referenceSport}
          currentWeek={currentWeek}
          weeks={weeks}
        />
      )}
    </Sheet>
  );
}

function Breakdown({
  participant,
  referenceSport,
  currentWeek,
  weeks,
}: {
  participant: MedalsParticipant;
  referenceSport: string;
  currentWeek: number | null;
  weeks: ChallengeDetail['weeks'];
}) {
  const { t } = useTranslation();
  const categoryName = useCategoryName(referenceSport);
  const { entry } = participant;
  const finals = entry.medals.filter((medal) => medal.week === null).length;
  const total = t('medalsBreakdown.total', { count: entry.gold + entry.silver + entry.bronze });
  const counted =
    finals > 0
      ? t('medalsBreakdown.withFinals', {
          total,
          finals: t('medalsBreakdown.finals', { count: finals }),
        })
      : total;
  // Someone who abandoned has medals but no rank.
  const summary =
    entry.rank === null
      ? counted
      : t('medalsBreakdown.withRank', {
          summary: counted,
          rank: t('medalsBreakdown.rank', {
            rank: t('leaderboard.rank', { count: entry.rank, ordinal: true }),
          }),
        });
  return (
    <div className="flex flex-col gap-5">
      {entry.medals.length === 0 ? (
        <EmptyState message={t('leaderboard.overall.none')} />
      ) : (
        <>
          <div>
            <dl className="grid grid-cols-3 gap-2">
              {PLACES.map((place) => (
                <div key={place} className="rounded-row border border-border px-3 py-2">
                  <dt className="flex items-center gap-1.5 text-xs font-bold text-muted uppercase sm:text-sm">
                    <span
                      aria-hidden="true"
                      className={`size-2.5 rounded-full ${MEDAL_COLORS[place]}`}
                    />
                    {t(`medalsBreakdown.places.${place}`)}
                  </dt>
                  <dd className="font-display text-3xl font-bold tabular-nums">{entry[place]}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-2 text-sm text-muted">{summary}</p>
          </div>
          <ul className="grid grid-cols-1 gap-2">
            {medalsByWeek(entry.medals).map((run) => (
              <WeekRow
                key={run.week ?? 'final'}
                run={run}
                current={run.week !== null && run.week === currentWeek}
                provisional={isProvisional(run.week, participant.computedAt, weeks)}
                categoryName={categoryName}
              />
            ))}
          </ul>
        </>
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
 * A week of medals (or the final ones, set apart): « Semaine 3 », « en cours »
 * or « provisoire » under it (the current week is provisional too, which
 * « en cours » says already), then each medal as a chip, its place written
 * next to its dot (never the color alone) and the category of its podium.
 */
function WeekRow({
  run,
  current,
  provisional,
  categoryName,
}: {
  run: MedalWeek;
  current: boolean;
  /** Whether its medals may still change, its week not locked yet. */
  provisional: boolean;
  categoryName: (category: Medal['category']) => string;
}) {
  const { t } = useTranslation();
  const final = run.week === null;
  return (
    <li
      className={`flex min-h-11 items-start gap-3 rounded-row px-3 py-2 ${
        final ? 'bg-accent-soft' : 'border border-border'
      }`}
    >
      <span className={`w-24 shrink-0 py-1 font-bold ${final ? 'text-accent' : ''}`}>
        <span className="flex items-center gap-2">
          {final && <Trophy aria-hidden="true" className="size-5" />}
          {final ? t('medalsBreakdown.final') : t('medalsBreakdown.week', { week: run.week })}
        </span>
        {current ? (
          <span className="block text-sm font-semibold text-accent">
            {t('medalsBreakdown.current')}
          </span>
        ) : (
          provisional && (
            <span className="block text-sm font-semibold text-muted">
              {t('medalsBreakdown.provisional')}
            </span>
          )
        )}
      </span>
      <ul className="flex min-w-0 flex-wrap gap-2">
        {/* A category gives one medal a week: with its place, it keys the chip. */}
        {run.medals.map((medal) => (
          <li
            key={`${medal.category}-${medal.place}`}
            className={`flex items-center gap-1.5 rounded-2xl px-3 py-1 text-sm font-medium ${
              final ? 'bg-surface' : 'bg-segment'
            }`}
          >
            <span
              aria-hidden="true"
              className={`size-2.5 shrink-0 rounded-full ${MEDAL_COLORS[medal.place]}`}
            />
            <span className="font-bold">{t(`medalsBreakdown.places.${medal.place}`)}</span>
            <span aria-hidden="true">·</span>
            {categoryName(medal.category)}
          </li>
        ))}
      </ul>
    </li>
  );
}
