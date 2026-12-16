import { Activity, CalendarDays, ChevronRight, Trophy, Users, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router';
import type { ChallengeDetail } from '../../../api/hooks/useChallenges';
import { canSeeParticipantActivities, hasProgram } from '../../../domain/challenge';
import { hasStandings } from '../../leaderboard/shownCategory';

const BUTTON =
  'flex min-h-11 w-full flex-wrap items-center justify-center gap-x-2 rounded-row px-4 py-2 font-semibold md:justify-start';
const BUTTON_ON = 'border-2 border-accent bg-accent-soft';
const BUTTON_OFF = 'border border-border bg-surface hover-border';

/**
 * Sections of a started challenge, one address each; the open one is
 * marked (aria-current, accent border), Participants also on a
 * participant's page. The « Où tu en es » cards lead back to the
 * leaderboard; without them (a visitor, one who abandoned), a Leaderboard
 * button comes first. Program for a CrossFit challenge only. No Activities
 * nor Program for a visitor, who may not read them (SC-WEB-432). Shown twice, one at a time: under the title on
 * a phone, at the top of « Détails » from `md` (`className`).
 */
export function ChallengeSections({
  challenge,
  className,
}: {
  challenge: ChallengeDetail;
  className: string;
}) {
  const { t } = useTranslation();
  const path = `/challenges/${challenge.id}`;
  return (
    <nav aria-label={t('challengeDetail.sections.label')} className={className}>
      <ul className="flex flex-wrap gap-2 md:flex-col">
        {!hasStandings(challenge) && (
          <Section to={path} Icon={Trophy} label={t('challengeDetail.sections.leaderboard')} />
        )}
        {hasProgram(challenge) && (
          <Section
            to={`${path}/program`}
            Icon={CalendarDays}
            label={t('challengeDetail.sections.program')}
          />
        )}
        {canSeeParticipantActivities(challenge.my_role) && (
          <Section
            to={`${path}/activities`}
            Icon={Activity}
            label={t('challengeDetail.sections.activities')}
          />
        )}
        <Section
          to={`${path}/participants`}
          Icon={Users}
          label={t('challengeDetail.sections.participants')}
          count={challenge.participant_count}
        />
      </ul>
    </nav>
  );
}

function Section({
  to,
  Icon,
  label,
  count,
}: {
  to: string;
  Icon: LucideIcon;
  label: string;
  count?: number;
}) {
  return (
    <li className="flex-1 basis-36 md:basis-auto">
      <NavLink
        to={to}
        // A participant's page stays under Participants.
        end={!to.endsWith('/participants')}
        className={({ isActive }) => `${BUTTON} ${isActive ? BUTTON_ON : BUTTON_OFF}`}
      >
        <Icon aria-hidden="true" size={18} strokeWidth={2} className="flex-none" />
        {/* Wraps, even inside the word, once the text is enlarged. */}
        <span className="min-w-0 break-words">
          {label}
          {/* One text with its count: « Participants 9 » for a screen reader. */}
          {count !== undefined && (
            <>
              {' '}
              <span className="font-normal text-muted">{count}</span>
            </>
          )}
        </span>
        <ChevronRight
          aria-hidden="true"
          size={18}
          strokeWidth={2}
          className="ml-auto hidden flex-none text-muted md:block"
        />
      </NavLink>
    </li>
  );
}
