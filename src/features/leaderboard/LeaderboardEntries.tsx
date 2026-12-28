import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { Leaderboard, LeaderboardEntry, OverallEntry } from '../../api/hooks/useChallenges';
import { Avatar } from '../../components/Avatar';
import { displayName } from '../../domain/displayName';
import { formatSignedKm } from '../../domain/format/distance';
import { EliminationProgress } from './EliminationProgress';
import { progressAsValue } from './eliminationWeek';
import { hasMedal, MEDAL_COLORS, MEDAL_COLUMN } from './medals';
import { ProvisionalPoints } from './ProvisionalPoints';
import { useEntryValue } from './useEntryValue';

type CategoryType = Leaderboard['categories'][number]['type'];

interface EntryProps {
  entry: LeaderboardEntry;
  type: CategoryType;
  /** The signed-in user's entry: highlighted, named "Toi". */
  me: boolean;
  /** Address of the participant's activities, for those who may open them. */
  href: string | undefined;
  /**
   * Opens the participant's detail (points of the grand prix, weeks of the
   * other categories), with the name the entry shows: the entry is then a button.
   */
  onOpen?: ((name: string) => void) | undefined;
  /** The ranking of one week: in the elimination, its value is the week's progress. */
  weekly?: boolean;
}

interface RankedProps extends EntryProps {
  /** Another participant holds the same rank. */
  tied: boolean;
  /** What the participant did, before the points (the result of a WOD). */
  score?: ReactNode;
}

// A long ranking (no cap on participants) stays fast: the browser skips the
// rendering of the rows off screen, which stay in the page (find, screen readers).
// It clips the painting to the row: 4 px of padding, taken back by the margin,
// keep the focus ring (2 px, 2 px away) whole.
export const OFFSCREEN_ROW =
  '-m-1 p-1 [content-visibility:auto] [contain-intrinsic-size:auto_4rem]';
/** The user's row stays on screen, above the phone's bottom bar. */
export const MY_ROW =
  'sticky top-2 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[1] md:bottom-4';

const BOX = 'rounded-row border';
const BOX_ON = 'border-2 border-accent bg-accent-soft';
const BOX_OFF = 'border-border bg-surface';
// Only a plain entry that opens something shows the hover: mine and one at risk keep their border.
const boxOff = (active: boolean) => (active ? `${BOX_OFF} hover-border` : BOX_OFF);
const BOX_RISK = 'border-2 border-risk-border bg-surface';
// Out of the ranking, or not in it yet: dashed.
const BOX_DASHED =
  'flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 rounded-row border border-dashed border-border-dashed px-3 py-2 text-left';

/**
 * The entry as a button that opens the participant's points, a link to their
 * activities, or plain text.
 */
function EntryBox({
  href,
  onOpen,
  className,
  children,
}: {
  href: string | undefined;
  onOpen: (() => void) | undefined;
  className: string;
  children: ReactNode;
}) {
  if (onOpen) {
    return (
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={onOpen}
        className={`w-full ${className}`}
      >
        {children}
      </button>
    );
  }
  return href ? (
    <Link to={href} className={className}>
      {children}
    </Link>
  ) : (
    <div className={className}>{children}</div>
  );
}

/** Name shown: "Toi" for the user, else the participant's, else a neutral one. */
function useEntryName(user: LeaderboardEntry['user'], me: boolean): string {
  const { t } = useTranslation();
  if (me) return t('leaderboard.you');
  return displayName(user) ?? t('challengeDetail.participants.unnamed');
}

/**
 * A card of the podium: the rank as an ordinal ("1er"), noted when shared,
 * the participant, then what ranks them (`children`).
 */
function PodiumBox({
  entry,
  me,
  href,
  onOpen,
  tied,
  children,
}: Omit<EntryProps, 'entry' | 'type'> & {
  entry: Pick<LeaderboardEntry, 'rank' | 'user'>;
  tied: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const name = useEntryName(entry.user, me);
  return (
    <EntryBox
      href={href}
      onOpen={onOpen && (() => onOpen(name))}
      className={`flex w-full flex-col items-center gap-1 p-3 text-center ${BOX} ${me ? BOX_ON : boxOff(Boolean(href ?? onOpen))}`}
    >
      <span className="font-display text-lg font-bold">
        {t('leaderboard.rank', { count: entry.rank ?? 0, ordinal: true })}
        {tied && (
          <span className="block text-xs font-semibold text-muted">{t('leaderboard.tied')}</span>
        )}
      </span>
      <Avatar userId={entry.user.id} user={entry.user} />
      <span className="w-full truncate font-semibold" title={name}>
        {name}
      </span>
      {children}
    </EntryBox>
  );
}

/**
 * The three places of a podium nobody is on yet, in dashes: decoration only,
 * hidden from a screen reader, which reads the sentence below it instead.
 */
export function EmptyPodium() {
  const { t } = useTranslation();
  return (
    <ol aria-hidden="true" className="mt-2 grid grid-cols-3 gap-2">
      {[1, 2, 3].map((place) => (
        <li
          key={place}
          className="flex flex-col items-center gap-2 rounded-row border border-dashed border-border-dashed px-3 py-6 text-muted"
        >
          <span className="font-display text-xl font-bold">
            {t('leaderboard.rank', { count: place, ordinal: true })}
          </span>
          <span className="size-6 rounded-full border border-dashed border-border-dashed" />
        </li>
      ))}
    </ol>
  );
}

/**
 * A card of a category's podium, with the participant's value, and in the
 * elimination their week (status, minimum, bar) and the detail under it.
 */
export function PodiumCard({ entry, type, score, weekly, ...props }: RankedProps) {
  const value = useEntryValue(type, entry.value);
  return (
    <PodiumBox entry={entry} {...props}>
      {score}
      <span className="text-sm font-bold tabular-nums">
        <ProgressValue entry={entry} weekly={weekly && type === 'elimination'}>
          {value}
        </ProgressValue>
        <ProvisionalPoints points={entry.provisional_points} />
      </span>
      {entry.elimination && (
        <EliminationProgress progress={entry.elimination} total={entry.value} centered />
      )}
    </PodiumBox>
  );
}

/**
 * An entry's value: a survivor's total progress ("+2,5 km", "de
 * progression" under it), or the progress of the week (`weekly`, may be
 * below 0), which ranks them, else `children`, its value.
 */
function ProgressValue({
  entry,
  weekly,
  children,
}: {
  entry: LeaderboardEntry;
  weekly?: boolean | undefined;
  children: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const meters = weekly ? entry.value : progressAsValue(entry.elimination);
  if (meters === null) return children;
  return (
    <>
      <span className="font-display text-lg">
        {formatSignedKm(meters / 1000, i18n.resolvedLanguage ?? 'fr')}
      </span>{' '}
      <span className="block text-sm font-normal text-muted">
        {t('leaderboard.elimination.progressLabel')}
      </span>
    </>
  );
}

/**
 * A row of the full ranking: the rank written as text (1, 1, 3), as the
 * server gives it, and in the elimination the week of the participant.
 */
export function LeaderboardRow({
  entry,
  type,
  me,
  href,
  onOpen,
  tied,
  score,
  weekly,
}: RankedProps) {
  const { t } = useTranslation();
  const name = useEntryName(entry.user, me);
  const value = useEntryValue(type, entry.value);
  const atRisk = entry.elimination?.status === 'at_risk';
  return (
    <EntryBox
      href={href}
      onOpen={onOpen && (() => onOpen(name))}
      className={`flex min-h-14 items-center gap-3 px-3 py-2 text-left ${BOX} ${me ? BOX_ON : atRisk ? BOX_RISK : boxOff(Boolean(href ?? onOpen))}`}
    >
      <span className="min-w-[22px] shrink-0 text-center font-bold text-muted tabular-nums">
        {entry.rank}
        {tied && <span className="sr-only"> {t('leaderboard.tied')}</span>}
      </span>
      <Avatar userId={entry.user.id} user={entry.user} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-semibold" title={name}>
          {name}
        </span>
        {entry.elimination && (
          <EliminationProgress progress={entry.elimination} total={entry.value} />
        )}
      </span>
      {score}
      <span className="shrink-0 text-right font-bold tabular-nums">
        <ProgressValue entry={entry} weekly={weekly && type === 'elimination'}>
          {value}
        </ProgressValue>
        <ProvisionalPoints points={entry.provisional_points} />
      </span>
    </EntryBox>
  );
}

/** A line of a category, or of the overall ranking (no elimination there). */
interface OutLine {
  user: LeaderboardEntry['user'];
  abandoned: boolean;
  elimination?: LeaderboardEntry['elimination'];
}

/**
 * A participant out of the ranking, who abandoned or was eliminated from the
 * elimination: dashed and muted, without a rank nor a value (design.md).
 */
export function OutRow({
  entry,
  me,
  href,
  onOpen,
  children,
}: Omit<EntryProps, 'entry' | 'type'> & {
  entry: OutLine;
  /** After the status: the medals kept in the overall ranking. */
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const name = useEntryName(entry.user, me);
  const week = entry.elimination?.eliminated_week;
  return (
    <EntryBox
      href={href}
      onOpen={onOpen && (() => onOpen(name))}
      className={`${BOX_DASHED} text-muted ${href || onOpen ? 'hover-border' : ''}`}
    >
      <Avatar userId={entry.user.id} user={entry.user} muted />
      <span className="min-w-0 flex-1 truncate font-semibold" title={name}>
        {name}
      </span>
      <span className="ml-auto text-right text-sm">
        {entry.abandoned || !week
          ? t('leaderboard.abandoned')
          : t('leaderboard.eliminated', { week })}
      </span>
      {children}
    </EntryBox>
  );
}

/**
 * A participant without a result in a WOD yet, dashed as out of the ranking,
 * with until when the result can be entered (`until`, written).
 */
export function UnscoredRow({
  user,
  me,
  until,
}: {
  user: LeaderboardEntry['user'];
  me: boolean;
  until: string | undefined;
}) {
  const { t } = useTranslation();
  const name = useEntryName(user, me);
  return (
    <div className={BOX_DASHED}>
      <Avatar userId={user.id} user={user} />
      <span className="min-w-0 flex-1 truncate font-semibold" title={name}>
        {name}
      </span>
      {until && (
        <span className="ml-auto text-right text-sm text-muted">
          {t('wodRanking.until', { date: until })}
        </span>
      )}
    </div>
  );
}

const MEDALS = ['gold', 'silver', 'bronze'] as const;

const MEDAL_LAYOUTS = {
  row: 'gap-3',
  card: 'mt-1 gap-3 font-display text-3xl',
  podium: 'flex-col gap-0.5 text-sm md:flex-row md:gap-3',
};

/**
 * A participant's medals of the overall ranking, as the server counts them:
 * a dot of each color and its count, a count of 0 muted, read as text by a
 * screen reader (not by the color): in a row, large on a card of « Où tu en
 * es », stacked on a phone's podium card.
 */
export function MedalCounts({
  entry,
  variant = 'row',
}: {
  entry: OverallEntry;
  variant?: keyof typeof MEDAL_LAYOUTS;
}) {
  const { t } = useTranslation();
  return (
    <span className={`flex font-bold tabular-nums ${MEDAL_LAYOUTS[variant]}`}>
      <span className="sr-only">
        {t('leaderboard.overall.medals', {
          gold: entry.gold,
          silver: entry.silver,
          bronze: entry.bronze,
        })}
      </span>
      {MEDALS.map((medal) => (
        <span
          key={medal}
          aria-hidden="true"
          className={`flex items-center gap-1 ${variant === 'row' ? MEDAL_COLUMN : ''} ${entry[medal] === 0 ? 'font-normal text-muted' : ''}`}
        >
          <span
            className={`${variant === 'card' ? 'size-4' : 'size-2.5'} shrink-0 rounded-full ${MEDAL_COLORS[medal]}`}
          />
          {entry[medal]}
        </span>
      ))}
    </span>
  );
}

/** A row's medals: the counts, or « Aucune médaille » without one. */
function Medals({ entry }: { entry: OverallEntry }) {
  const { t } = useTranslation();
  if (!hasMedal(entry)) {
    return <span className="text-sm text-muted">{t('leaderboard.overall.none')}</span>;
  }
  return <MedalCounts entry={entry} />;
}

/** The props of an entry of the overall ranking, which opens where its medals come from. */
interface OverallProps {
  entry: OverallEntry;
  me: boolean;
  tied: boolean;
  onOpen: (name: string) => void;
}

/** A row of the overall ranking: the server's rank as text, then the medals. */
export function OverallRow({ entry, me, tied, onOpen }: OverallProps) {
  const { t } = useTranslation();
  const name = useEntryName(entry.user, me);
  return (
    <EntryBox
      href={undefined}
      onOpen={() => onOpen(name)}
      className={`flex min-h-14 items-center gap-3 px-3 py-2 text-left ${BOX} ${me ? BOX_ON : boxOff(true)}`}
    >
      <span className="min-w-[22px] shrink-0 text-center font-bold text-muted tabular-nums">
        {entry.rank}
        {tied && <span className="sr-only"> {t('leaderboard.tied')}</span>}
      </span>
      <Avatar userId={entry.user.id} user={entry.user} />
      <span className="min-w-0 flex-1 truncate font-semibold" title={name}>
        {name}
      </span>
      <Medals entry={entry} />
    </EntryBox>
  );
}

/** A card of the overall podium, with the participant's medals. */
export function OverallPodiumCard({ entry, ...props }: OverallProps) {
  return (
    <PodiumBox entry={entry} href={undefined} {...props}>
      <MedalCounts entry={entry} variant="podium" />
    </PodiumBox>
  );
}
