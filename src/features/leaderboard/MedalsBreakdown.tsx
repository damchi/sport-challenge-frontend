import { Trophy } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { OverallEntry } from '../../api/hooks/useChallenges';
import { Sheet } from '../../components/Sheet';
import { EmptyState } from '../../components/states/EmptyState';
import { CATEGORY_ICONS } from '../challenges/detail/categoryIcons';
import { useCategoryName } from '../challenges/detail/categoryNames';
import { MEDAL_COLORS } from './medals';

/** The participant whose medals are detailed, as the overall ranking names them. */
export interface MedalsParticipant {
  name: string;
  /** The signed-in user: « Tes médailles ». */
  me: boolean;
  /** Address of the participant's activities, for those who may open them. */
  href: string | undefined;
  /** Their line of the overall ranking: rank, medal counts and medals. */
  entry: OverallEntry;
}

type Medal = OverallEntry['medals'][number];

const PLACES = ['gold', 'silver', 'bronze'] as const;

/** The medals of a place, in runs of the same week (null: the final podium). */
interface PlaceGroup {
  place: Medal['place'];
  weeks: { week: Medal['week']; categories: Medal['category'][] }[];
}

/**
 * The server's medals (by place, then week, the final last, then category)
 * cut into runs of a place, then of a week, in its order: nothing is sorted.
 */
function byPlaceAndWeek(medals: readonly Medal[]): PlaceGroup[] {
  const groups: PlaceGroup[] = [];
  for (const medal of medals) {
    let group = groups.at(-1);
    if (group?.place !== medal.place) {
      group = { place: medal.place, weeks: [] };
      groups.push(group);
    }
    let run = group.weeks.at(-1);
    if (run?.week !== medal.week) {
      run = { week: medal.week, categories: [] };
      group.weeks.push(run);
    }
    run.categories.push(medal.category);
  }
  return groups;
}

/**
 * Where the medals of a participant of the overall ranking come from, in a
 * sheet over the leaderboard: their counts, then each medal's place, week
 * (or « Finale ») and the category of its podium, in the server's order.
 * Nothing is ranked again here.
 */
export function MedalsBreakdownSheet({
  participant,
  referenceSport,
  onClose,
}: {
  participant: MedalsParticipant | null;
  /** The sport the elimination is run in, which names it. */
  referenceSport: string;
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
      {participant && <Breakdown participant={participant} referenceSport={referenceSport} />}
    </Sheet>
  );
}

function Breakdown({
  participant,
  referenceSport,
}: {
  participant: MedalsParticipant;
  referenceSport: string;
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
          {byPlaceAndWeek(entry.medals).map((group, index) => (
            <PlaceSection
              key={`${group.place}-${index}`}
              group={group}
              categoryName={categoryName}
            />
          ))}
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

function PlaceSection({
  group,
  categoryName,
}: {
  group: PlaceGroup;
  categoryName: (category: Medal['category']) => string;
}) {
  const { t } = useTranslation();
  const headingId = useId();
  const count = group.weeks.reduce((total, run) => total + run.categories.length, 0);
  return (
    <section aria-labelledby={headingId}>
      <h3 id={headingId} className="flex items-center gap-2 text-sm font-bold">
        <span aria-hidden="true" className={`size-2.5 rounded-full ${MEDAL_COLORS[group.place]}`} />
        <span className="text-muted uppercase">{t(`medalsBreakdown.places.${group.place}`)}</span>
        {/* The space reads « Or · 3 », the gap draws it. */}
        <span className="tabular-nums">{` · ${count}`}</span>
      </h3>
      <ul className="mt-2 grid grid-cols-1 gap-2">
        {group.weeks.map((run, index) => {
          const final = run.week === null;
          return (
            <li
              key={`${run.week ?? 'final'}-${index}`}
              className={`flex min-h-11 items-start gap-3 rounded-row px-3 py-2 ${
                final ? 'bg-accent-soft' : 'border border-border'
              }`}
            >
              <span
                className={`flex w-24 shrink-0 items-center gap-2 py-1 font-bold ${
                  final ? 'text-accent' : ''
                }`}
              >
                {final && <Trophy aria-hidden="true" className="size-5" />}
                {final ? t('medalsBreakdown.final') : t('medalsBreakdown.week', { week: run.week })}
              </span>
              <ul className="flex min-w-0 flex-wrap gap-2">
                {run.categories.map((category, categoryIndex) => {
                  const Icon = CATEGORY_ICONS[category];
                  return (
                    <li
                      key={`${category}-${categoryIndex}`}
                      className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium ${
                        final ? 'bg-surface' : 'bg-segment'
                      }`}
                    >
                      <Icon aria-hidden="true" className="size-4 shrink-0" />
                      {categoryName(category)}
                    </li>
                  );
                })}
              </ul>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
