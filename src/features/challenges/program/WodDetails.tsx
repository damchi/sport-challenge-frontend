import type { WOD } from '../../../api/hooks/useChallenges';
import { WodParts, type ShownPart } from './WodParts';

// What its creators wrote, line breaks kept, as plain text.
const WRITTEN = 'whitespace-pre-line [overflow-wrap:anywhere]';

/**
 * What a WOD asks, under its day: its title if any, its description and its
 * parts. Being written (WodAside), any of them may still be missing.
 */
export function WodDetails({
  wod,
}: {
  wod: Pick<WOD, 'title' | 'description'> & { parts: ShownPart[] };
}) {
  return (
    <>
      {wod.title && <p className={`mt-2 font-bold ${WRITTEN}`}>{wod.title}</p>}
      {wod.description && <p className={`mt-1 text-muted ${WRITTEN}`}>{wod.description}</p>}
      {wod.parts.length > 0 && <WodParts parts={wod.parts} />}
    </>
  );
}
