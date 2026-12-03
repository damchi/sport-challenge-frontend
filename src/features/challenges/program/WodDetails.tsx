import type { WOD } from '../../../api/hooks/useChallenges';
import { WodParts } from './WodParts';

// What its creators wrote, line breaks kept, as plain text.
const WRITTEN = 'whitespace-pre-line [overflow-wrap:anywhere]';

/** What a WOD asks, under its day: its title if any, its description and its parts. */
export function WodDetails({ wod }: { wod: WOD }) {
  return (
    <>
      {wod.title && <p className={`mt-2 font-bold ${WRITTEN}`}>{wod.title}</p>}
      <p className={`mt-1 text-muted ${WRITTEN}`}>{wod.description}</p>
      <WodParts parts={wod.parts} />
    </>
  );
}
