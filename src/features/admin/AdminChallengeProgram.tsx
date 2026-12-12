import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router';
import { sendAdminWodDeletion } from '../../api/hooks/admin/adminWods';
import type { AdminChallengeDetail } from '../../api/hooks/admin/useAdminChallenges';
import type { CorrectionBody } from '../../api/hooks/admin/useAdminCorrection';
import { useWods } from '../../api/hooks/useChallenges';
import type { ApiClient } from '../../api/client';
import { EmptyState } from '../../components/states/EmptyState';
import { ErrorState } from '../../components/states/ErrorState';
import { LoadingState } from '../../components/states/LoadingState';
import { freeWodDays, readWodDay } from '../../domain/challenge';
import { challengeStartDay } from '../../domain/format/challengeDates';
import { WodDetails } from '../challenges/program/WodDetails';
import { RecomputeFlow } from './RecomputeFlow';
import { SheetPart } from './SheetPart';

/** The WOD to delete, and its day as written. */
interface Target {
  wodId: string;
  day: string;
}

/** The WOD changed by `AdminWodEdit` or added by `AdminWodCreate`, and what to say of it. */
function readBack(state: unknown) {
  const changed = readWodDay(state, 'changedWod');
  if (changed) return { day: changed, message: 'admin.wods.edit.made' } as const;
  const added = readWodDay(state, 'addedWod');
  return added ? ({ day: added, message: 'admin.wods.create.made' } as const) : undefined;
}

/**
 * The program of a CrossFit challenge on its admin sheet, and the deletion of
 * a WOD, scored or in a locked week included: it goes through
 * `RecomputeFlow` (preview of who loses points, then the reason, "danger"),
 * whose preview takes the place of the whole sheet. `children` gets the part
 * to place in it. Once a WOD is deleted, the sheet comes back, read again,
 * and says so; it says too the WOD changed by `AdminWodEdit`, or added by
 * `AdminWodCreate`, back from it.
 */
export function AdminChallengeProgram({
  challenge,
  children,
}: {
  challenge: AdminChallengeDetail;
  children: (program: ReactNode) => ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const challengeId = challenge.id;
  const [target, setTarget] = useState<Target | null>(null);
  const [made, setMade] = useState<Target | null>(null);
  const [back, setBack] = useState(() => readBack(location.state));
  const navigate = useNavigate();
  // Said once: a reload or a step back to the sheet does not say it again.
  useEffect(() => {
    if (readBack(location.state)) {
      void navigate(location.pathname, { replace: true, state: null });
    }
  }, [location, navigate]);
  // Each deletion made starts a new flow, back on the sheet.
  const [round, setRound] = useState(0);
  // `target` names the WOD on screen; `send` reads this one, set in the same
  // click as the preview is asked, before the state is.
  const asked = useRef<Target | null>(null);

  let said: string | undefined;
  if (made) said = t('admin.wods.delete.made', { day: made.day });
  else if (back) {
    // A calendar day, read as it is written, like the days of the program.
    const day = challengeStartDay(back.day, 'UTC', i18n.resolvedLanguage ?? 'fr');
    said = t(back.message, { day });
  }

  const send = (client: ApiClient, body: CorrectionBody) => {
    const current = asked.current;
    if (!current) return Promise.resolve(undefined);
    return sendAdminWodDeletion(client, challengeId, current.wodId, body);
  };

  return (
    <RecomputeFlow
      key={round}
      change={{ title: t('admin.wods.delete.title', { day: target?.day ?? '' }) }}
      reasonTitle={t('admin.wods.delete.reasonTitle')}
      confirmLabel={t('admin.wods.delete.confirm')}
      variant="danger"
      errorScope="admin.wods.errors"
      send={send}
      onDone={() => {
        setMade(asked.current);
        setTarget(null);
        setRound((previous) => previous + 1);
      }}
    >
      {({ showPreview, pending, error }) =>
        children(
          <Program
            challenge={challenge}
            said={said}
            pending={pending}
            // A refusal is shown by the button that asked for it.
            refused={target && error ? { wodId: target.wodId, error } : null}
            onDelete={(next) => {
              asked.current = next;
              setTarget(next);
              setMade(null);
              setBack(undefined);
              showPreview();
            }}
          />,
        )
      }
    </RecomputeFlow>
  );
}

/**
 * Every WOD by day, the next weeks included (the server shows them to the
 * admins), each with the way to change or delete it, and the way to add one
 * while a day of the challenge, past ones included, has none.
 */
function Program({
  challenge,
  said,
  pending,
  refused,
  onDelete,
}: {
  challenge: AdminChallengeDetail;
  /** What was just made to a WOD, said once the sheet is back. */
  said: string | undefined;
  pending: boolean;
  refused: { wodId: string; error: string } | null;
  onDelete: (target: Target) => void;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? 'fr';
  const challengeId = challenge.id;
  const wods = useWods(challengeId);
  const outcome = useRef<HTMLParagraphElement>(null);

  // Back on the sheet after a change: the focus goes to what it says.
  useEffect(() => {
    if (said) outcome.current?.focus();
  }, [said]);

  let content;
  if (wods.data) {
    content =
      wods.data.length === 0 ? (
        <EmptyState message={t('admin.wods.empty')} />
      ) : (
        <ul className="flex flex-col gap-3">
          {wods.data.map((wod) => {
            // A calendar day, read as it is written.
            const day = challengeStartDay(wod.day, 'UTC', locale);
            return (
              <li key={wod.id} className="rounded-card border border-border bg-surface p-4">
                <h4 className="text-xs font-bold tracking-[0.6px] text-muted uppercase">{day}</h4>
                <WodDetails wod={wod} level={5} />
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link
                    to={`/admin/challenges/${encodeURIComponent(challengeId)}/wods/${encodeURIComponent(wod.id)}/edit`}
                    aria-label={t('admin.wods.edit.label', { day })}
                    className="inline-flex h-11 items-center gap-2 rounded-full border border-border bg-surface px-4 text-sm font-bold hover-fill"
                  >
                    <Pencil aria-hidden="true" size={18} />
                    {t('admin.wods.edit.button')}
                  </Link>
                  <button
                    type="button"
                    aria-disabled={pending}
                    aria-label={t('admin.wods.delete.label', { day })}
                    onClick={() => {
                      if (!pending) onDelete({ wodId: wod.id, day });
                    }}
                    className="inline-flex h-11 items-center gap-2 rounded-full border border-danger bg-surface px-4 text-sm font-bold text-danger hover-fill aria-disabled:opacity-60"
                  >
                    <Trash2 aria-hidden="true" size={18} />
                    {t('admin.wods.delete.button')}
                  </button>
                </div>
                {refused?.wodId === wod.id && (
                  <p role="alert" className="mt-2 text-sm font-semibold text-risk-fg">
                    {refused.error}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      );
  } else if (wods.isError) {
    content = <ErrorState error={wods.error} onRetry={() => void wods.refetch()} />;
  } else {
    content = <LoadingState />;
  }
  const canAdd = wods.data !== undefined && freeWodDays(challenge, wods.data).length > 0;
  return (
    <SheetPart
      title={t('admin.wods.title')}
      action={
        canAdd && (
          <Link
            to={`/admin/challenges/${encodeURIComponent(challengeId)}/wods/new`}
            className="inline-flex h-11 items-center gap-2 rounded-full bg-accent px-5 font-bold text-on-accent hover-accent"
          >
            <Plus aria-hidden="true" size={18} />
            {t('admin.wods.create.title')}
          </Link>
        )
      }
    >
      <p
        ref={outcome}
        role="status"
        tabIndex={-1}
        className={
          said ? 'rounded-row bg-ok-bg px-4 py-3 font-semibold text-ok-fg outline-none' : 'sr-only'
        }
      >
        {said}
      </p>
      {content}
    </SheetPart>
  );
}
