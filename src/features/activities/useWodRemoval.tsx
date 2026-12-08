import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../../api/errors';
import { ConfirmDialog } from '../../components/ConfirmDialog';

// Refusals of a recorded WOD the change no longer allows: removing it lifts
// them (README backend §2.5, Q13).
const LOST_WOD = new Set(['scores_not_allowed', 'wod_other_week', 'wod_part_unavailable']);

/**
 * A change that sends back the recorded WOD scores (`kept`) beside those
 * chosen: refused for a WOD it can no longer carry, it asks in `dialog`
 * whether to remove that WOD, and sends again without its scores. Kept, the
 * WOD is refused: nothing is removed without agreement. `scope` holds the
 * dialog's words.
 */
export function useWodRemoval(scope: string) {
  const { t } = useTranslation();
  // The refusal of a recorded WOD, and the answer to its removal.
  const [removal, setRemoval] = useState<{ code: string; answer: (remove: boolean) => void }>();

  const sendKeepingWod = async <Chosen, Kept>(
    send: (scores: (Chosen | Kept)[]) => Promise<void>,
    chosen: Chosen[],
    kept: Kept[],
  ) => {
    try {
      await send([...chosen, ...kept]);
    } catch (error) {
      // No recorded WOD sent back, nothing to remove: the refusal is another one.
      if (kept.length === 0 || !(error instanceof ApiError && LOST_WOD.has(error.code)))
        throw error;
      const { code } = error;
      const remove = await new Promise<boolean>((resolve) => setRemoval({ code, answer: resolve }));
      setRemoval(undefined);
      // Kept, the WOD is refused: the form says why and keeps the entry.
      if (!remove) throw error;
      await send(chosen);
    }
  };

  const dialog = (
    <ConfirmDialog
      open={removal !== undefined}
      title={t(`${scope}.title`)}
      message={t(`${scope}.${removal?.code ?? 'wod_part_unavailable'}`)}
      details={<p className="mt-2">{t(`${scope}.details`)}</p>}
      confirmLabel={t(`${scope}.confirm`)}
      cancelLabel={t(`${scope}.cancel`)}
      onConfirm={() => removal?.answer(true)}
      onCancel={() => removal?.answer(false)}
      variant="danger"
    />
  );
  return { sendKeepingWod, dialog };
}
