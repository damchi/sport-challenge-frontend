import type { WODPart } from '../../../api/hooks/useChallenges';
import { partLetter } from '../../../domain/format/wodScore';

/** A part as shown: published, or being written. */
export type ShownPart = Pick<WODPart, 'position' | 'description'>;

/** The parts of a WOD, in the order of the API: letter and description (README §2, SC-WEB-360). */
export function WodParts({ parts }: { parts: ShownPart[] }) {
  return (
    <ol className="mt-3 flex flex-col gap-3">
      {parts.map((part) => (
        <li key={part.position} className="flex gap-4">
          <span className="w-3 flex-none font-bold">{partLetter(part.position)}</span>
          <p className="min-w-0 flex-1 [overflow-wrap:anywhere] whitespace-pre-line">
            {part.description}
          </p>
        </li>
      ))}
    </ol>
  );
}
