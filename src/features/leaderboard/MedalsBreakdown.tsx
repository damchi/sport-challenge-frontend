import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { OverallEntry } from '../../api/hooks/useChallenges';
import { Sheet } from '../../components/Sheet';
import { EmptyState } from '../../components/states/EmptyState';
import { useCategoryName } from '../challenges/detail/categoryNames';
import { MEDAL_COLORS } from './medals';

/** The participant whose medals are detailed, as the overall ranking names them. */
export interface MedalsParticipant {
  name: string;
  /** The signed-in user: « Tes médailles ». */
  me: boolean;
  /** Address of the participant's activities, for those who may open them. */
  href: string | undefined;
  medals: OverallEntry['medals'];
}

/**
 * Where the medals of a participant of the overall ranking come from, in a
 * sheet over the leaderboard: each medal's place and the category of its
 * podium, in the server's order. Nothing is ranked again here.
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
  return (
    <div className="flex flex-col gap-5">
      {participant.medals.length === 0 ? (
        <EmptyState message={t('leaderboard.overall.none')} />
      ) : (
        <ul className="grid grid-cols-1 gap-2">
          {/* One medal per category: the category keys it. */}
          {participant.medals.map((medal) => (
            <li
              key={medal.category}
              className="flex min-h-11 items-center gap-3 rounded-row border border-border px-3 py-2"
            >
              <span className="min-w-0 flex-1 font-semibold">{categoryName(medal.category)}</span>
              {/* The place in words: the color only decorates it. */}
              <span className="flex shrink-0 items-center gap-2 font-bold">
                <span
                  aria-hidden="true"
                  className={`size-2.5 rounded-full ${MEDAL_COLORS[medal.place]}`}
                />
                {t(`medalsBreakdown.places.${medal.place}`)}
              </span>
            </li>
          ))}
        </ul>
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
