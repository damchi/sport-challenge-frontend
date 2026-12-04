import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError, errorMessage } from '../../../api/errors';
import type { WOD } from '../../../api/hooks/useChallenges';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { focusOnMount } from '../../../lib/focusOnMount';

/**
 * Deletes `wod` (`remove`, followed by the caller) once confirmed, while every
 * part is `editable` (the server decides); once a part is scored, says why not.
 */
export function WodDelete({ wod, remove }: { wod: WOD; remove: () => Promise<unknown> }) {
  const { t, i18n } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string>();
  const removable = wod.parts.every(({ editable }) => editable);

  const confirm = async () => {
    setConfirming(false);
    setBusy(true);
    // A new refusal takes the focus again.
    setRefusal(undefined);
    try {
      // Deleted: the caller leaves the form, this one with it.
      await remove();
    } catch (error) {
      const { key, values } =
        error instanceof ApiError
          ? errorMessage(error, (candidate) => i18n.exists(candidate), 'wodForm.delete')
          : { key: 'errors.unknown', values: {} };
      setRefusal(t(key, values));
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-2 border-t border-border pt-6">
      {removable ? (
        <button
          type="button"
          aria-disabled={busy || undefined}
          onClick={() => {
            if (!busy) setConfirming(true);
          }}
          className="inline-flex h-11 items-center gap-2 self-start rounded-full border border-danger bg-surface px-4 text-sm font-bold text-danger hover-fill aria-disabled:opacity-60"
        >
          <Trash2 aria-hidden="true" size={18} />
          {t('wodForm.delete.button')}
        </button>
      ) : (
        <p className="text-sm text-muted">{t('wodForm.delete.scored')}</p>
      )}
      {refusal && (
        <p
          ref={focusOnMount}
          tabIndex={-1}
          role="alert"
          className="text-sm font-semibold text-risk-fg"
        >
          {refusal}
        </p>
      )}
      <ConfirmDialog
        open={confirming}
        title={t('wodForm.delete.title')}
        message={t('wodForm.delete.message')}
        variant="danger"
        confirmLabel={t('wodForm.delete.button')}
        cancelLabel={t('wodForm.cancel')}
        onConfirm={() => void confirm()}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}
