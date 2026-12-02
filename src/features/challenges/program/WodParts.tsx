import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import type { WODPart } from '../../../api/hooks/useChallenges';
import { formatTimeCap } from '../../../domain/format/duration';

/** The parts of a WOD, in the order of the API: letter, description, how it is scored. */
export function WodParts({ parts }: { parts: WODPart[] }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? 'fr';
  return (
    <ol className="mt-3 flex flex-col gap-3">
      {parts.map((part) => (
        <li key={part.id} className="flex gap-4">
          <span className="w-3 flex-none font-bold">{partLetter(part.position)}</span>
          <div className="min-w-0 flex-1 md:flex md:items-start md:justify-between md:gap-3">
            <p className="[overflow-wrap:anywhere] whitespace-pre-line">{part.description}</p>
            <span className="mt-1 inline-block flex-none rounded-full bg-segment px-3 py-1 text-xs font-semibold md:mt-0">
              {scoreLabel(part, t, locale)}
            </span>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** 1 is A; a WOD has 10 parts at most. */
function partLetter(position: number): string {
  return String.fromCharCode('A'.charCodeAt(0) + position - 1);
}

/** The score type with its unit (a load) or its cap (a time that has one). */
function scoreLabel(part: WODPart, t: TFunction, locale: string): string {
  if (part.load_unit) return t(`challengeProgram.load.${part.load_unit}`);
  if (part.time_cap_seconds) {
    return t('challengeProgram.timeCap', { cap: formatTimeCap(part.time_cap_seconds, locale) });
  }
  return t(`challengeProgram.score.${part.score_type}`);
}
