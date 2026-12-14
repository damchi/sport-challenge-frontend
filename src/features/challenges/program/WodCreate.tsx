import { ChevronLeft, X } from 'lucide-react';
import { useEffect, useEffectEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { ApiError } from '../../../api/errors';
import {
  useChallenge,
  useDeleteWod,
  useSaveWod,
  useWods,
  type ChallengeDetail,
} from '../../../api/hooks/useChallenges';
import { PageTitle } from '../../../components/Page';
import { EmptyState } from '../../../components/states/EmptyState';
import { ErrorState } from '../../../components/states/ErrorState';
import { LoadingState } from '../../../components/states/LoadingState';
import {
  hasProgram,
  isChallengeId,
  readProgramWeek,
  weekOfDay,
  wodDays,
} from '../../../domain/challenge';
import { isUuid } from '../../../domain/uuid';
import { ChallengeNotFound } from '../detail/ChallengeNotFound';
import { WodForm } from './WodForm';

/**
 * Page to add a WOD to a CrossFit challenge, a copy of the WOD `from` of the
 * address if any (Q-W), or to change one (`wodId` of the path), for its
 * creators only (the server's role): nothing more is asked for anyone else.
 * Its title stays in every state.
 */
export function WodCreate() {
  const { challengeId } = useParams();
  if (!isChallengeId(challengeId)) return <ChallengeNotFound />;
  return <WodCreateAccess challengeId={challengeId} />;
}

function WodCreateAccess({ challengeId }: { challengeId: string }) {
  const { t } = useTranslation();
  const challenge = useChallenge(challengeId);
  if (challenge.isPending) {
    return (
      <Titled>
        <LoadingState />
      </Titled>
    );
  }
  if (challenge.error instanceof ApiError && challenge.error.status === 404) {
    return <ChallengeNotFound />;
  }
  if (!challenge.data) {
    return (
      <Titled>
        <ErrorState error={challenge.error} onRetry={() => void challenge.refetch()} />
      </Titled>
    );
  }
  if (challenge.data.my_role !== 'creator' || !hasProgram(challenge.data)) {
    return <Refused challenge={challenge.data} message={t('errors.forbidden')} />;
  }
  return <WodCreateContent challenge={challenge.data} />;
}

/** The title of the page: to add a WOD, or to change the one of the path. */
function useHeading() {
  const { t } = useTranslation();
  const { wodId } = useParams();
  return t(wodId === undefined ? 'wodForm.heading' : 'wodForm.editHeading');
}

/** A state of the page under its title. */
function Titled({ children }: { children: ReactNode }) {
  const heading = useHeading();
  return (
    <>
      <PageTitle>{heading}</PageTitle>
      <div className="mt-6">{children}</div>
    </>
  );
}

/** Why the page is not open to the user, with the way back to the challenge. */
function Refused({ challenge, message }: { challenge: ChallengeDetail; message: string }) {
  return (
    <>
      <BackLink
        to={`/challenges/${challenge.id}`}
        title={challenge.title}
        className="mb-2 inline-flex"
      />
      <Titled>
        <EmptyState message={message} />
      </Titled>
    </>
  );
}

/** "‹ challenge"; `state`, that of the page opened (the week of the program). */
export function BackLink({
  to,
  state,
  title,
  className,
}: {
  to: string;
  state?: { week: number | undefined };
  title: string;
  className: string;
}) {
  return (
    <Link
      to={to}
      state={state}
      className={`-ml-2 min-h-11 items-center gap-1 rounded-full px-2 font-semibold text-muted hover-fill ${className}`}
    >
      <ChevronLeft aria-hidden="true" size={22} strokeWidth={2} className="flex-none" />
      <span className="[overflow-wrap:anywhere]">{title}</span>
    </Link>
  );
}

function WodCreateContent({ challenge }: { challenge: ChallengeDetail }) {
  const { t } = useTranslation();
  const heading = useHeading();
  const { wodId } = useParams();
  const wods = useWods(challenge.id);
  const wod = wodId === undefined ? undefined : wods.data?.find(({ id }) => id === wodId);
  // Checked before use: an unknown or invalid one opens an empty form.
  const [searchParams] = useSearchParams();
  const from = searchParams.get('from');
  const copied =
    wodId === undefined && isUuid(from) ? wods.data?.find(({ id }) => id === from) : undefined;
  const saveWod = useSaveWod(challenge.id, wod?.id);
  const deleteWod = useDeleteWod(challenge.id);
  const navigate = useNavigate();
  const location = useLocation();
  const program = `/challenges/${challenge.id}/program`;
  // Left unsaved: the week of the WOD, or the one of the program it was added from.
  const programState = {
    week: wod ? weekOfDay(challenge, wod.day) : readProgramWeek(location.state),
  };
  const leave = (day: string) =>
    void navigate(program, { replace: true, state: { week: weekOfDay(challenge, day) } });
  // Deleted: once the form and its leave warning are gone (below).
  const deleted = deleteWod.isSuccess ? deleteWod.variables.day : undefined;
  const leaveDeleted = useEffectEvent(leave);
  useEffect(() => {
    if (deleted) leaveDeleted(deleted);
  }, [deleted]);
  // No longer a member: the same words as the program, even after a first load.
  if (wods.error instanceof ApiError && wods.error.status === 404) {
    return <Refused challenge={challenge} message={t('challengeProgram.notFound')} />;
  }
  if (wodId !== undefined && wods.data && !wod) {
    if (deleteWod.isPending || deleteWod.isSuccess) return null; // Deleted here.
    return <Refused challenge={challenge} message={t('wodForm.notFound')} />;
  }
  // A week locked meanwhile ends the entry once the server refuses (week_locked)
  // and the program reloads with the WOD no longer `editable`.
  // shortcut: a Max is not changed here until SC-WEB-418 offers its format.
  if (wod && (!wod.editable || wod.format === 'max')) {
    return (
      <Refused
        challenge={challenge}
        message={t(wod.format === 'max' ? 'wodForm.maxLocked' : 'wodForm.locked')}
      />
    );
  }
  return (
    <>
      {/* Phone: a close cross left of the title; from md: "‹ challenge" above it. */}
      <div className="flex items-center gap-2 md:flex-col md:items-start md:gap-0">
        <Link
          to={program}
          state={programState}
          aria-label={t('wodForm.cancel')}
          className="-ml-3 inline-flex size-11 flex-none items-center justify-center rounded-full hover-fill md:hidden"
        >
          <X aria-hidden="true" size={24} strokeWidth={2} />
        </Link>
        <BackLink
          to={program}
          state={programState}
          title={challenge.title}
          className="hidden md:inline-flex"
        />
        <div className="min-w-0 md:mt-2">
          <PageTitle>{heading}</PageTitle>
          <p className="[overflow-wrap:anywhere] text-muted md:hidden">{challenge.title}</p>
        </div>
      </div>
      <div className="mt-6">
        {wods.isPending ? (
          <LoadingState />
        ) : !wods.data ? (
          <ErrorState error={wods.error} onRetry={() => void wods.refetch()} />
        ) : (
          <WodForm
            timeZone={challenge.timezone}
            wod={wod}
            copied={copied}
            // From today on, in the time zone of the challenge.
            offeredDays={() => wodDays(challenge, new Date())}
            save={(entry) => saveWod.mutateAsync(entry)}
            onSaved={({ day }) => leave(day)}
            program={program}
            programState={programState}
            deleteWod={wod && (() => deleteWod.mutateAsync(wod))}
          />
        )}
      </div>
    </>
  );
}
