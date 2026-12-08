import { ArrowLeft, Shield } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router';
import { sendAdminWodUpdate, useReloadStaleProgram } from '../../api/hooks/admin/adminWods';
import {
  useAdminChallenge,
  type AdminChallengeDetail,
} from '../../api/hooks/admin/useAdminChallenges';
import type { CorrectionBody } from '../../api/hooks/admin/useAdminCorrection';
import type { ApiClient } from '../../api/client';
import { ApiError } from '../../api/errors';
import { useWods, type WOD } from '../../api/hooks/useChallenges';
import { ErrorState } from '../../components/states/ErrorState';
import { LoadingState } from '../../components/states/LoadingState';
import { freeWodDays, freeWodDaysOfWeek, isChallengeId } from '../../domain/challenge';
import { challengeStartDay } from '../../domain/format/challengeDates';
import { wodInput, type WodInput, type WodValues } from '../../domain/schemas/wod';
import { WodForm } from '../challenges/program/WodForm';
import { RecomputeFlow } from './RecomputeFlow';

const CARD = 'rounded-card border border-border bg-surface p-4 lg:p-5';
const sheetPath = (challengeId: string) => `/admin/challenges/${encodeURIComponent(challengeId)}`;

/**
 * An admin changes a WOD of a CrossFit challenge, at any time (README backend
 * §2.12): the form of the WOD, filled, with no field locked, on any free day
 * of the challenge, past ones included; once a part is not editable (scored,
 * or its week locked: `editable` does not tell them apart, decision of
 * 2026-12-04), on a free day of its week only. Then the preview of who loses
 * points, and the reason; once made, back to the challenge's sheet.
 */
export function AdminWodEdit() {
  const { t } = useTranslation();
  const { challengeId, wodId } = useParams();
  const valid = isChallengeId(challengeId);
  // An address that cannot be a challenge asks nothing of the server.
  const challenge = useAdminChallenge(valid ? challengeId : '', valid);

  let content: ReactNode;
  if (
    !valid ||
    (challenge.error instanceof ApiError && challenge.error.code === 'challenge_not_found')
  ) {
    content = <p className={`${CARD} text-muted`}>{t('admin.challenges.notFound')}</p>;
  } else if (challenge.isPending) {
    content = <LoadingState />;
  } else if (!challenge.data) {
    content = <ErrorState error={challenge.error} onRetry={() => void challenge.refetch()} />;
  } else if (challenge.data.deleted_at !== null) {
    // The server refuses to change a deleted challenge: it is restored first.
    content = <p className={`${CARD} text-muted`}>{t('admin.wods.edit.deleted')}</p>;
  } else {
    content = <Entry challenge={challenge.data} wodId={wodId} />;
  }
  return (
    <div className="mt-6 flex flex-col gap-6">
      <Link
        to={valid ? sheetPath(challengeId) : '/admin/challenges'}
        className="-ml-2 inline-flex h-11 min-w-0 items-center gap-2 self-start rounded-tab px-2 font-semibold hover-fill"
      >
        <ArrowLeft aria-hidden="true" size={18} className="flex-none" />
        <span className="truncate">{challenge.data?.title ?? t('admin.challenges.back')}</span>
      </Link>
      {content}
    </div>
  );
}

/** The WOD of the path, among those of the challenge (the server shows them all to admins). */
function Entry({ challenge, wodId }: { challenge: AdminChallengeDetail; wodId?: string }) {
  const { t } = useTranslation();
  const wods = useWods(challenge.id);
  if (wods.isPending) return <LoadingState />;
  // Only with nothing loaded: a failed refresh keeps the form and its entry.
  if (!wods.data) return <ErrorState error={wods.error} onRetry={() => void wods.refetch()} />;
  const wod = wods.data.find(({ id }) => id === wodId);
  // A challenge no longer CrossFit lists none.
  if (!wod) return <p className={`${CARD} text-muted`}>{t('wodForm.notFound')}</p>;
  const others = wods.data.filter(({ id }) => id !== wod.id);
  return <Flow challenge={challenge} wod={wod} others={others} />;
}

function Flow({
  challenge,
  wod,
  others,
}: {
  challenge: AdminChallengeDetail;
  wod: WOD;
  others: WOD[];
}) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const reloadIfStale = useReloadStaleProgram(challenge.id);
  // A calendar day, read as it is written.
  const day = challengeStartDay(wod.day, 'UTC', i18n.resolvedLanguage ?? 'fr');
  const title = t('admin.wods.edit.title', { day });
  // The entry sent for the preview: read by `send` at once, and the form's
  // content when it comes back to the fields, started then.
  const asked = useRef<WodValues | null>(null);
  const [entry, setEntry] = useState<WodInput | null>(null);
  const onlyInItsWeek = wod.parts.some((part) => !part.editable);

  const send = (client: ApiClient, body: CorrectionBody) => {
    const values = asked.current;
    if (!values) return Promise.resolve(undefined);
    // Each part with its `id` (wodInput) keeps its scores, moved or not.
    return reloadIfStale(sendAdminWodUpdate(client, challenge.id, wod.id, values, body));
  };

  return (
    <RecomputeFlow
      change={{ title }}
      reasonTitle={t('admin.wods.edit.reasonTitle')}
      confirmLabel={t('admin.wods.edit.confirm')}
      errorScope="admin.wods.errors"
      send={send}
      // The sheet says the WOD is changed, on its day as sent.
      onDone={() =>
        void navigate(sheetPath(challenge.id), { state: { changedWod: asked.current?.day } })
      }
    >
      {({ showPreview }) => (
        <div className="flex flex-col gap-6">
          <h2 className="font-display text-2xl font-bold break-words md:text-3xl">{title}</h2>
          <p role="note" className="flex gap-3 rounded-card bg-ink p-4 text-bg lg:p-5">
            <Shield aria-hidden="true" size={20} className="mt-0.5 flex-none text-accent" />
            <span>
              <Trans i18nKey="admin.wods.edit.note" components={{ b: <strong /> }} />
            </span>
          </p>
          <WodForm
            timeZone={challenge.timezone}
            wods={others}
            freeDays={(taken) =>
              onlyInItsWeek
                ? freeWodDaysOfWeek(challenge, taken, wod.day)
                : freeWodDays(challenge, taken)
            }
            dayHint={onlyInItsWeek ? t('admin.wods.edit.dayInWeek') : undefined}
            initial={entry ?? wodInput(wod)}
            started={entry !== null}
            submit={{
              label: t('admin.wods.edit.preview'),
              busy: t('admin.wods.edit.previewing'),
            }}
            errorScope="admin.wods.errors"
            save={(values) =>
              new Promise<void>((resolve, reject) => {
                asked.current = values;
                setEntry(wodInput(values));
                showPreview({ onShown: resolve, onRefused: reject });
              })
            }
            // The preview takes the form's place.
            onSaved={() => undefined}
            program={sheetPath(challenge.id)}
          />
        </div>
      )}
    </RecomputeFlow>
  );
}
