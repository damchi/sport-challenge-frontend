import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../../api/errors';
import { ConfirmDialog } from '../../components/ConfirmDialog';

// Refusals of a recorded WOD the change no longer allows: removing it lifts
// them (README backend §2.5, Q13).
const LOST_WOD = new Set(['scores_not_allowed', 'wod_other_week', 'wod_part_unavailable']);

const NONE: ReadonlySet<string> = new Set();

/**
 * The WODs among `kept` (sent back as recorded) that `error` refuses: all of
 * them for another sport (`scores_not_allowed`), else those the server names
 * (`params.wods`, comma-separated); none for another refusal.
 */
export function refusedKeptWods(error: unknown, kept: readonly string[]): string[] {
  if (!(error instanceof ApiError && LOST_WOD.has(error.code))) return [];
  if (error.code === 'scores_not_allowed') return [...kept];
  const named = new Set((error.params.wods ?? '').split(',').map((wodId) => wodId.trim()));
  return kept.filter((wodId) => named.has(wodId));
}

/**
 * A change that sends back the recorded WOD results of `kept` (their WOD ids)
 * beside those chosen, `send` leaving out those `removed`: refused for WODs
 * it can no longer carry, it asks in `dialog` whether to remove the ones the
 * refusal names among them, and sends again without those only. Kept, or
 * naming none of them (a WOD chosen), the refusal stands: nothing is removed
 * without agreement. `scope` holds the dialog's words.
 */
export function useWodRemoval(scope: string) {
  const { t } = useTranslation();
  // The refusal of a recorded WOD, and the answer to its removal.
  const [removal, setRemoval] = useState<{ code: string; answer: (remove: boolean) => void }>();

  const sendKeepingWod = async (
    send: (removed: ReadonlySet<string>) => Promise<void>,
    kept: readonly string[],
  ) => {
    try {
      await send(NONE);
    } catch (error) {
      const refused = refusedKeptWods(error, kept);
      // No recorded WOD refused, nothing to remove: the form says why.
      if (!(error instanceof ApiError) || refused.length === 0) throw error;
      const { code } = error;
      const remove = await new Promise<boolean>((resolve) => setRemoval({ code, answer: resolve }));
      setRemoval(undefined);
      // Kept, the WOD is refused: the form says why and keeps the entry.
      if (!remove) throw error;
      await send(new Set(refused));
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
