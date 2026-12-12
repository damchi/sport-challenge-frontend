import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../../api/errors';
import type { ActivityContribution } from '../../api/hooks/useActivities';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { challengeStartDay } from '../../domain/format/challengeDates';
import type { WodResult } from './wodResultValue';

// Refusals of a recorded WOD the change no longer allows: removing it lifts
// them (README backend §2.5, Q13).
const LOST_WOD = new Set(['scores_not_allowed', 'wod_other_week', 'wod_part_unavailable']);

const NONE: ReadonlySet<string> = new Set();

/**
 * The WODs among `kept` (sent back as recorded) that `error` refuses: all of
 * them for another sport (`scores_not_allowed`), else those the server names
 * (`params.wods`, comma-separated); none for another refusal.
 */
export function refusedKeptWods(error: unknown, kept: readonly WodResult[]): WodResult[] {
  if (!(error instanceof ApiError && LOST_WOD.has(error.code))) return [];
  if (error.code === 'scores_not_allowed') return [...kept];
  const named = new Set((error.params.wods ?? '').split(',').map((wodId) => wodId.trim()));
  return kept.filter(({ wod_id: wodId }) => named.has(wodId));
}

/** A recorded WOD offered for removal, with the title of its challenge if known. */
interface OfferedWod {
  result: WodResult;
  challengeTitle?: string;
}

/**
 * A change that sends back the recorded WOD results `kept` beside those
 * chosen, `send` leaving out the WOD ids `removed`: refused for WODs it can
 * no longer carry, it asks in `dialog` whether to remove the ones the refusal
 * names among them, each named with its challenge (its title in the
 * activity's `contributions`, none for a challenge left), and sends again
 * without those only. Kept, or naming none of them (a WOD chosen), the
 * refusal stands: nothing is removed without agreement. `scope` holds the
 * dialog's words, singular or plural by the number of WODs.
 */
export function useWodRemoval(scope: string) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? 'fr';
  // The refusal of recorded WODs, those offered, and the answer to their removal.
  const [removal, setRemoval] = useState<{
    code: string;
    wods: readonly OfferedWod[];
    answer: (remove: boolean) => void;
  }>();

  const sendKeepingWod = async (
    send: (removed: ReadonlySet<string>) => Promise<void>,
    kept: readonly WodResult[],
    contributions: readonly ActivityContribution[],
  ) => {
    try {
      await send(NONE);
    } catch (error) {
      const refused = refusedKeptWods(error, kept);
      // No recorded WOD refused, nothing to remove: the form says why.
      if (!(error instanceof ApiError) || refused.length === 0) throw error;
      const { code } = error;
      const wods = refused.map((result) => ({
        result,
        challengeTitle: contributions.find(
          ({ challenge_id }) => challenge_id === result.challenge_id,
        )?.challenge_title,
      }));
      const remove = await new Promise<boolean>((resolve) =>
        setRemoval({ code, wods, answer: resolve }),
      );
      setRemoval(undefined);
      // Kept, the WODs are refused: the form says why and keeps the entry.
      if (!remove) throw error;
      await send(new Set(refused.map(({ wod_id: wodId }) => wodId)));
    }
  };

  const count = removal?.wods.length ?? 1;
  const dialog = (
    <ConfirmDialog
      open={removal !== undefined}
      title={t(`${scope}.title`, { count })}
      message={t(`${scope}.${removal?.code ?? 'wod_part_unavailable'}`, { count })}
      details={
        <>
          <ul className="mt-2 flex flex-col gap-1 font-semibold text-ink">
            {removal?.wods.map(({ result, challengeTitle }) => (
              <li key={result.wod_id} className="[overflow-wrap:anywhere]">
                {/* The title, else the day: a calendar day, read as written. */}
                {result.wod_title ??
                  t('wodScores.untitled', { day: challengeStartDay(result.day, 'UTC', locale) })}
                {challengeTitle && (
                  <span className="font-normal">
                    {/* Read « Grace, Défi de décembre. », shown « Grace · Défi de décembre ». */}
                    <span aria-hidden="true">{'\u00a0·'}</span>
                    <span className="sr-only">,</span> {challengeTitle}
                  </span>
                )}
                <span className="sr-only">.</span>
              </li>
            ))}
          </ul>
          <p className="mt-2">{t(`${scope}.details`, { count })}</p>
        </>
      }
      confirmLabel={t(`${scope}.confirm`, { count })}
      cancelLabel={t(`${scope}.cancel`, { count })}
      onConfirm={() => removal?.answer(true)}
      onCancel={() => removal?.answer(false)}
      variant="danger"
    />
  );
  return { sendKeepingWod, dialog };
}
