import { MessageSquare } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { WODPart } from '../../../api/hooks/useChallenges';
import { partLetter } from '../../../domain/format/wodScore';

// What its creators wrote, line breaks kept, as plain text.
export const WRITTEN = 'whitespace-pre-line [overflow-wrap:anywhere]';
const SECTION = 'text-xs font-bold tracking-[0.6px] uppercase';

/** A part as shown: published, or being written (its name, kind and note optional). */
export type ShownPart = Pick<WODPart, 'position' | 'description'> &
  Partial<Pick<WODPart, 'name' | 'kind' | 'coach_note'>>;

/** The level of the heading of a WOD's type, under its day or its page. */
export type TypeLevel = 2 | 3 | 4 | 5;

/** The level of a heading under the WOD's type: its parts' names. */
export type PartLevel = Exclude<TypeLevel, 2> | 6;

/**
 * The parts of a WOD, in the order of the API, after a rule (card « affiche »,
 * docs/design/design.md): each with its kind in a band, its letter first, then
 * its name, a heading of `level`, its description and its coach's note. A part
 * without a kind shows its letter beside its texts.
 */
export function WodParts({ parts, level }: { parts: ShownPart[]; level: PartLevel }) {
  return (
    <ol className="mt-4 flex flex-col gap-5 border-t border-border pt-4">
      {parts.map((part) => (
        <li key={part.position}>
          <Part part={part} level={level} />
        </li>
      ))}
    </ol>
  );
}

function Part({ part, level }: { part: ShownPart; level: PartLevel }) {
  const { t } = useTranslation();
  const letter = partLetter(part.position);
  const Heading = `h${level}` as const;
  const content = (
    <>
      {part.name && (
        <Heading className={`mb-1 font-display text-lg font-bold ${WRITTEN}`}>{part.name}</Heading>
      )}
      <p className={WRITTEN}>{part.description}</p>
      {part.coach_note && <CoachNote note={part.coach_note} />}
    </>
  );
  if (!part.kind) {
    // No band: the letter beside its texts, as before parts had a kind.
    return (
      <div className="flex gap-4">
        <span className="w-3 flex-none font-bold">{letter}</span>
        {/* Read « A Pull-ups », not « APull-ups »; no gap in a flex row. */}{' '}
        <div className="min-w-0 flex-1">{content}</div>
      </div>
    );
  }
  return (
    <>
      {/* Read before the name: « A Metcon », then « Puis 5 tours ». */}
      <p className="mb-3 flex items-center gap-3 rounded-tab bg-segment px-3 py-2">
        <span className="font-display text-[15px] font-bold">{letter}</span>{' '}
        <span className={SECTION}>{t(`wodForm.part.kind.${part.kind}`)}</span>
      </p>
      {content}
    </>
  );
}

/** The coach's note of a part, in its box (« Coach »). */
function CoachNote({ note }: { note: string }) {
  const { t } = useTranslation();
  return (
    <div className="mt-3 flex gap-3 rounded-row border border-border bg-bg p-3">
      <MessageSquare aria-hidden="true" size={18} className="mt-0.5 flex-none text-muted" />
      <div className="min-w-0">
        <p className={`${SECTION} text-muted`}>{t('challengeProgram.card.coach')}</p>
        <p className={`mt-1 ${WRITTEN}`}>{note}</p>
      </div>
    </div>
  );
}
