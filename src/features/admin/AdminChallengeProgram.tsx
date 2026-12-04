import { Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { sendAdminWodDeletion } from '../../api/hooks/admin/adminWods';
import type { CorrectionBody } from '../../api/hooks/admin/useAdminCorrection';
import { useWods } from '../../api/hooks/useChallenges';
import type { ApiClient } from '../../api/client';
import { EmptyState } from '../../components/states/EmptyState';
import { ErrorState } from '../../components/states/ErrorState';
import { LoadingState } from '../../components/states/LoadingState';
import { challengeStartDay } from '../../domain/format/challengeDates';
import { WodDetails } from '../challenges/program/WodDetails';
import { RecomputeFlow } from './RecomputeFlow';
import { SheetPart } from './SheetPart';

/** The WOD to delete, and its day as written. */
interface Target {
  wodId: string;
  day: string;
}

/**
 * The program of a CrossFit challenge on its admin sheet, and the deletion of
 * a WOD, scored or in a locked week included: it goes through
 * `RecomputeFlow` (preview of who loses points, then the reason, "danger"),
 * whose preview takes the place of the whole sheet. `children` gets the part
 * to place in it. Once a WOD is deleted, the sheet comes back, read again,
 * and says so.
 */
export function AdminChallengeProgram({
  challengeId,
  children,
}: {
  challengeId: string;
  children: (program: ReactNode) => ReactNode;
}) {
  const { t } = useTranslation();
  const [target, setTarget] = useState<Target | null>(null);
  const [made, setMade] = useState<Target | null>(null);
  // Each deletion made starts a new flow, back on the sheet.
  const [round, setRound] = useState(0);
  // `target` names the WOD on screen; `send` reads this one, set in the same
  // click as the preview is asked, before the state is.
  const asked = useRef<Target | null>(null);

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
            challengeId={challengeId}
            made={made}
            pending={pending}
            // A refusal is shown by the button that asked for it.
            refused={target && error ? { wodId: target.wodId, error } : null}
            onDelete={(next) => {
              asked.current = next;
              setTarget(next);
              setMade(null);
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
 * admins), each with the way to delete it.
 */
function Program({
  challengeId,
  made,
  pending,
  refused,
  onDelete,
}: {
  challengeId: string;
  /** The WOD just deleted, said once the sheet is back. */
  made: Target | null;
  pending: boolean;
  refused: { wodId: string; error: string } | null;
  onDelete: (target: Target) => void;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? 'fr';
  const wods = useWods(challengeId);
  const outcome = useRef<HTMLParagraphElement>(null);

  // Back on the sheet after a deletion: the focus goes to what it says.
  useEffect(() => {
    if (made) outcome.current?.focus();
  }, [made]);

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
                <WodDetails wod={wod} />
                <button
                  type="button"
                  aria-disabled={pending}
                  aria-label={t('admin.wods.delete.label', { day })}
                  onClick={() => {
                    if (!pending) onDelete({ wodId: wod.id, day });
                  }}
                  className="mt-3 inline-flex h-11 items-center gap-2 rounded-full border border-danger bg-surface px-4 text-sm font-bold text-danger hover-fill aria-disabled:opacity-60"
                >
                  <Trash2 aria-hidden="true" size={18} />
                  {t('admin.wods.delete.button')}
                </button>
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
  return (
    <SheetPart title={t('admin.wods.title')}>
      <p
        ref={outcome}
        role="status"
        tabIndex={-1}
        className={
          made ? 'rounded-row bg-ok-bg px-4 py-3 font-semibold text-ok-fg outline-none' : 'sr-only'
        }
      >
        {made && t('admin.wods.delete.made', { day: made.day })}
      </p>
      {content}
    </SheetPart>
  );
}
