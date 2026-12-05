import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { Leaderboard, LeaderboardEntry } from '../../api/hooks/useChallenges';
import { Avatar } from '../../components/Avatar';
import { displayName } from '../../domain/displayName';
import { EliminationProgress } from './EliminationProgress';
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
   * Opens where the participant's points come from (grand prix), with the
   * name the entry shows: the entry is then a button.
   */
  onOpen?: ((name: string) => void) | undefined;
}

interface RankedProps extends EntryProps {
  /** Another participant holds the same rank. */
  tied: boolean;
  /** The sport the cumulative distance is brought back to; none for a WOD. */
  referenceSport?: string;
  /** What the participant did, before the points (a part of a WOD). */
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

/** A card of the podium: the rank as an ordinal ("1er"), noted when shared. */
export function PodiumCard({
  entry,
  type,
  me,
  href,
  onOpen,
  tied,
  referenceSport,
  score,
}: RankedProps) {
  const { t } = useTranslation();
  const name = useEntryName(entry.user, me);
  const value = useEntryValue(type, entry.value, referenceSport);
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
      {score}
      <span className="text-sm font-bold tabular-nums">
        {value}
        <ProvisionalPoints points={entry.provisional_points} />
      </span>
    </EntryBox>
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
  referenceSport,
  score,
}: RankedProps) {
  const { t } = useTranslation();
  const name = useEntryName(entry.user, me);
  const value = useEntryValue(type, entry.value, referenceSport);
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
        {entry.elimination && <EliminationProgress progress={entry.elimination} />}
      </span>
      {score}
      <span className="shrink-0 text-right font-bold tabular-nums">
        {value}
        <ProvisionalPoints points={entry.provisional_points} />
      </span>
    </EntryBox>
  );
}

/**
 * A participant out of the ranking, who abandoned or was eliminated from the
 * elimination: dashed and muted, without a rank nor a value (design.md).
 */
export function OutRow({ entry, me, href, onOpen }: EntryProps) {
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
    </EntryBox>
  );
}

/**
 * A participant without a score in a part of a WOD yet, dashed as out of the
 * ranking, with until when the score can be entered (`until`, written).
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
