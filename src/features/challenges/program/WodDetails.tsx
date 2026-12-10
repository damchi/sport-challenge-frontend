import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import type { WOD } from '../../../api/hooks/useChallenges';
import { formatTimeCap } from '../../../domain/format/duration';
import { WodParts, type ShownPart } from './WodParts';

// What its creators wrote, line breaks kept, as plain text.
const WRITTEN = 'whitespace-pre-line [overflow-wrap:anywhere]';

/** The format of a WOD and its settings, any of them missing while it is written. */
type ShownFormat = Partial<
  Pick<WOD, 'format' | 'variant' | 'duration_seconds' | 'time_cap_seconds'>
>;

/**
 * What a WOD asks, under its day: its format if it has one, its title if
 * any, its description and its parts. Being written (WodAside), any of them
 * may still be missing.
 */
export function WodDetails({
  wod,
}: {
  wod: Pick<WOD, 'title' | 'description'> & ShownFormat & { parts: ShownPart[] };
}) {
  return (
    <>
      {/* A WOD of the model before typed WODs has none: its parts say how they are scored. */}
      {wod.format && <WodFormatPill format={wod.format} settings={wod} />}
      {wod.title && <p className={`mt-2 font-bold ${WRITTEN}`}>{wod.title}</p>}
      {wod.description && <p className={`mt-1 text-muted ${WRITTEN}`}>{wod.description}</p>}
      {wod.parts.length > 0 && <WodParts parts={wod.parts} />}
    </>
  );
}

/** The `format` of a WOD with its `settings`, in a pill; `id` lets a field refer to it. */
export function WodFormatPill({
  format,
  settings,
  id,
}: {
  format: NonNullable<WOD['format']>;
  settings: ShownFormat;
  id?: string;
}) {
  const { t, i18n } = useTranslation();
  return (
    <p
      id={id}
      className="mt-2 inline-block rounded-full bg-segment px-3 py-1 text-xs font-semibold"
    >
      {formatLabel(format, settings, t, i18n.resolvedLanguage ?? 'fr')}
    </p>
  );
}

/**
 * The format with its duration, time cap and variant (README backend §2.5,
 * Q-B, Q-I): « AMRAP 20 min », « For Time · cap 30 min », « EMOM 12 min ·
 * Max reps », « Tabata · Total ».
 */
function formatLabel(
  format: NonNullable<WOD['format']>,
  { variant, duration_seconds: duration, time_cap_seconds: cap }: ShownFormat,
  t: TFunction,
  locale: string,
): string {
  let label = t(`wodForm.format.${format}.name`);
  if (duration) {
    label = t('challengeProgram.format.duration', {
      format: label,
      duration: formatTimeCap(duration, locale),
    });
  }
  if (cap) {
    label = t('challengeProgram.format.cap', { format: label, cap: formatTimeCap(cap, locale) });
  }
  if (variant) {
    const name = t(`wodForm.variant.${variant}.name`);
    label = t('challengeProgram.format.variant', { format: label, variant: name });
  }
  return label;
}
