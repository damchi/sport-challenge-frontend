import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet, useLocation, useParams } from 'react-router';
import { ApiError } from '../../../api/errors';
import { useChallenge } from '../../../api/hooks/useChallenges';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { ErrorState } from '../../../components/states/ErrorState';
import { LoadingState } from '../../../components/states/LoadingState';
import { isChallengeId } from '../../../domain/challenge';
import { isWithin, usePendingPath } from '../../../lib/pendingNavigation';
import { ChallengeInvite } from '../../invitations/ChallengeInvite';
import { ChallengeWeekBanner } from '../../leaderboard/ChallengeWeekBanner';
import { MyStandings } from '../../leaderboard/MyStandings';
import type { TellComputedAt } from '../../leaderboard/rowsComputedAt';
import { ChallengeDelete } from './ChallengeDelete';
import { ChallengeEdit } from './ChallengeEdit';
import { ChallengeHeader } from './ChallengeHeader';
import { ChallengeMenu, type MenuAction } from './ChallengeMenu';
import { ChallengeNotFound } from './ChallengeNotFound';
import { ChallengeParticipation } from './ChallengeParticipation';
import { ChallengeDetails } from './ChallengeDetails';
import { ChallengeSections } from './ChallengeSections';
import { HowToWin } from './HowToWin';
import { UpcomingChallenge } from './UpcomingChallenge';

/**
 * Page of a challenge: its header (invite, menu of the role's actions), where
 * it stands in time, « Où tu en es », its sections (nested routes, chosen
 * under the title on a phone, in its details from `md`), how it is won and
 * its details. Before the start, no sections: its participants,
 * how it is won and its details (UpcomingChallenge), whatever the address.
 * An id that cannot be one is not sent to the API.
 */
export function ChallengeDetailView() {
  const { challengeId } = useParams();
  if (!isChallengeId(challengeId)) return <ChallengeNotFound />;
  return <ChallengeDetailContent challengeId={challengeId} />;
}

function ChallengeDetailContent({ challengeId }: { challengeId: string }) {
  const { t } = useTranslation();
  const challenge = useChallenge(challengeId);
  // A section of this challenge whose code still loads.
  const pending = usePendingPath();
  const sectionLoading = pending !== undefined && isWithin(pending, `/challenges/${challengeId}`);
  // A section starts afresh at each address (another participant too); the
  // header above stays, with what its actions show (a link just created).
  const { pathname } = useLocation();
  // The action chosen in the header's menu; once done, the focus goes back
  // to the menu's button.
  const [action, setAction] = useState<MenuAction | null>(null);
  // The edition holds changes not saved: another action asks before it closes it.
  const [editChanged, setEditChanged] = useState(false);
  const [waitingAction, setWaitingAction] = useState<MenuAction | null>(null);
  const [rowsComputedAt, setRowsComputedAt] = useState<string>();
  const menuButton = useRef<HTMLButtonElement>(null);
  const chooseAction = (chosen: MenuAction) => {
    if (editChanged && chosen !== 'edit') {
      // The dialog gives the focus back where it was: not to the menu, closed.
      menuButton.current?.focus();
      setWaitingAction(chosen);
    } else setAction(chosen);
  };
  const closeAction = () => {
    setAction(null);
    menuButton.current?.focus();
  };

  if (challenge.isPending) {
    return (
      <>
        <h1 className="sr-only">{t('challengeDetail.title')}</h1>
        <LoadingState />
      </>
    );
  }
  // Missing, deleted or hidden: the API answers the same 404, and so does the
  // page, even when a refresh finds it gone after a first load.
  if (challenge.error instanceof ApiError && challenge.error.status === 404) {
    return <ChallengeNotFound />;
  }
  if (!challenge.data) {
    return (
      <>
        <h1 className="sr-only">{t('challengeDetail.title')}</h1>
        <ErrorState error={challenge.error} onRetry={() => void challenge.refetch()} />
      </>
    );
  }

  const upcoming = challenge.data.status === 'upcoming';
  return (
    <>
      <ChallengeHeader
        challenge={challenge.data}
        actions={
          <>
            <ChallengeInvite challenge={challenge.data} primary={upcoming} />
            <ChallengeMenu
              challenge={challenge.data}
              buttonRef={menuButton}
              onSelect={chooseAction}
            />
          </>
        }
      />
      <ChallengeEdit
        challenge={challenge.data}
        open={action === 'edit'}
        onClose={closeAction}
        onChanged={setEditChanged}
      />
      <ConfirmDialog
        open={waitingAction !== null}
        title={t('challengeDetail.edit.leave.title')}
        message={t('challengeDetail.edit.leave.message')}
        confirmLabel={t('challengeDetail.edit.leave.confirm')}
        cancelLabel={t('challengeDetail.edit.leave.cancel')}
        onConfirm={() => {
          setWaitingAction(null);
          setAction(waitingAction);
        }}
        onCancel={() => setWaitingAction(null)}
      />
      <ChallengeDelete
        challenge={challenge.data}
        open={action === 'delete'}
        onClose={closeAction}
      />
      <ChallengeParticipation
        challenge={challenge.data}
        abandoning={action === 'abandon'}
        onAbandonClose={closeAction}
      />
      {!upcoming && <ChallengeSections challenge={challenge.data} className="mt-4 md:hidden" />}
      <ChallengeWeekBanner challenge={challenge.data} rowsComputedAt={rowsComputedAt} />
      {/* Before the start, nothing is ranked: one page, no sections. */}
      {upcoming ? (
        <UpcomingChallenge challenge={challenge.data} onEdit={() => setAction('edit')} />
      ) : (
        <>
          <MyStandings challenge={challenge.data} />
          <div className="mt-6 flex flex-wrap items-start gap-6">
            <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-8">
              <div>
                {sectionLoading ? (
                  <LoadingState />
                ) : (
                  <Outlet key={pathname} context={setRowsComputedAt satisfies TellComputedAt} />
                )}
              </div>
              <HowToWin challenge={challenge.data} />
            </div>
            <div className="min-w-0 flex-[1_1_300px]">
              <ChallengeDetails challenge={challenge.data}>
                <ChallengeSections challenge={challenge.data} className="mt-3 hidden md:block" />
              </ChallengeDetails>
            </div>
          </div>
        </>
      )}
    </>
  );
}
