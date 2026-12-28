import { Fragment, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../../api/errors';
import type { ActivityContribution } from '../../api/hooks/useActivities';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useWodName } from '../challenges/program/useWodName';
import type { WodResult } from './wodResultValue';

// Refusals of a recorded WOD the change no longer allows: removing it lifts
// them (README backend §2.5, Q13).
const LOST_WOD = new Set(['scores_not_allowed', 'wod_other_week', 'wod_part_unavailable']);

const NONE: ReadonlySet<string> = new Set();

const list = (param = '') => param.split(',').map((item) => item.trim());

/**
 * The WODs among `kept` (sent back as recorded) that `error` refuses, each
 * with the code refusing it: all of them for another sport
 * (`scores_not_allowed`), else those the server names (`params.wods`, and
 * `params.reasons` in the same order); none for another refusal. A reason
 * missing or not known here is the code of the refusal.
 */
function refusedKeptWods(
  error: ApiError,
  kept: readonly WodResult[],
): { result: WodResult; code: string }[] {
  if (!LOST_WOD.has(error.code)) return [];
  if (error.code === 'scores_not_allowed') {
    return kept.map((result) => ({ result, code: error.code }));
  }
  const named = list(error.params.wods);
  const reasons = list(error.params.reasons);
  return kept.flatMap((result) => {
    const index = named.indexOf(result.wod_id);
    if (index < 0) return [];
    const reason = reasons[index] ?? '';
    return { result, code: LOST_WOD.has(reason) ? reason : error.code };
  });
}

/** A recorded WOD offered for removal: why, and the title of its challenge if known. */
interface OfferedWod {
  result: WodResult;
  code: string;
  challengeTitle?: string;
}

/**
 * A change that sends back the recorded WOD results `kept` beside those
 * chosen, `send` leaving out the WOD ids `removed`: refused for WODs it can
 * no longer carry, it asks in `dialog` whether to remove the ones the refusal
 * names among them, each named with its challenge (its title in the
 * activity's `contributions`, none for a challenge left) under the reason of
 * its refusal, and sends again without those only. Kept, or naming none of them (a WOD chosen), the
 * refusal stands: nothing is removed without agreement. `scope` holds the
 * dialog's words, singular or plural by the number of WODs.
 */
export function useWodRemoval(scope: string) {
  const { t } = useTranslation();
  const wodName = useWodName();
  // The refusal of recorded WODs, those offered, and the answer to their removal.
  const [removal, setRemoval] = useState<{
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
      const refused = error instanceof ApiError ? refusedKeptWods(error, kept) : [];
      // No recorded WOD refused, nothing to remove: the form says why.
      if (refused.length === 0) throw error;
      const wods = refused.map(({ result, code }) => ({
        result,
        code,
        challengeTitle: contributions.find(
          ({ challenge_id }) => challenge_id === result.challenge_id,
        )?.challenge_title,
      }));
      const remove = await new Promise<boolean>((resolve) => setRemoval({ wods, answer: resolve }));
      setRemoval(undefined);
      // Kept, the WODs are refused: the form says why and keeps the entry.
      if (!remove) throw error;
      await send(new Set(refused.map(({ result }) => result.wod_id)));
    }
  };

  const count = removal?.wods.length ?? 1;
  // One sentence per reason, in the order of its first WOD, over its WODs.
  const codes = [...new Set(removal?.wods.map(({ code }) => code) ?? ['wod_part_unavailable'])];
  const refusedFor = (code: string) => removal?.wods.filter((wod) => wod.code === code) ?? [];
  const why = (code: string) => t(`${scope}.${code}`, { count: refusedFor(code).length || 1 });
  const dialog = (
    <ConfirmDialog
      open={removal !== undefined}
      title={t(`${scope}.title`, { count })}
      message={why(codes[0] ?? 'wod_part_unavailable')}
      details={
        <>
          {codes.map((code, index) => (
            <Fragment key={code}>
              {index > 0 && <p className="mt-2">{why(code)}</p>}
              <ul className="mt-2 flex flex-col gap-1 font-semibold text-ink">
                {refusedFor(code).map(({ result, challengeTitle }) => (
                  <li key={result.wod_id} className="[overflow-wrap:anywhere]">
                    {wodName({ ...result, title: result.wod_title })}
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
            </Fragment>
          ))}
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
