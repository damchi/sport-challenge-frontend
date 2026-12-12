import type { TFunction } from 'i18next';
import { Repeat, Timer } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { WOD } from '../../../api/hooks/useChallenges';
import { formatTimeCap } from '../../../domain/format/duration';
import { WodParts, WRITTEN, type PartLevel, type ShownPart, type TypeLevel } from './WodParts';

/** The format of a WOD and its settings, any of them missing while it is written. */
type ShownFormat = Partial<
  Pick<WOD, 'format' | 'variant' | 'duration_seconds' | 'time_cap_seconds'>
>;

/**
 * What a WOD asks, under its day, as the card « affiche » (docs/design/design.md):
 * its title if any, its type in big, a heading of `level` (« AMRAP 20 min »),
 * what sets it (the time cap of a For Time, the variant of an EMOM or a
 * Tabata, `settingsId` letting a field refer to it), its description, then
 * its parts, their names a level below. Being written (WodAside), any of them
 * may still be missing.
 */
export function WodDetails({
  wod,
  level,
  settingsId,
}: {
  wod: Pick<WOD, 'title' | 'description'> & ShownFormat & { parts: ShownPart[] };
  level: TypeLevel;
  settingsId?: string;
}) {
  const Heading = `h${level}` as const;
  return (
    <>
      {wod.title && <p className={`mt-2 font-bold ${WRITTEN}`}>{wod.title}</p>}
      {/* A WOD being written may have no format yet. */}
      {wod.format && (
        <>
          <Heading className="mt-1 font-display text-[30px] leading-none font-bold tracking-[-1px] uppercase md:text-[34px]">
            <FormatName format={wod.format} duration={wod.duration_seconds} />
          </Heading>
          <FormatSettings format={wod.format} settings={wod} id={settingsId} />
        </>
      )}
      {wod.description && <p className={`mt-2 text-muted ${WRITTEN}`}>{wod.description}</p>}
      {wod.parts.length > 0 && <WodParts parts={wod.parts} level={(level + 1) as PartLevel} />}
    </>
  );
}

/** The format with the time of an AMRAP or the duration of an EMOM: « AMRAP 20 min ». */
function FormatName({
  format,
  duration,
}: {
  format: WOD['format'];
  duration: number | null | undefined;
}) {
  const { t, i18n } = useTranslation();
  return formatName(format, duration, t, i18n.resolvedLanguage ?? 'fr');
}

/** The format's name with the time of an AMRAP or the duration of an EMOM. */
function formatName(
  format: WOD['format'],
  duration: number | null | undefined,
  t: TFunction,
  locale: string,
): string {
  const name = t(`wodForm.format.${format}.name`);
  if (!duration) return name;
  return t('challengeProgram.format.duration', {
    format: name,
    duration: formatTimeCap(duration, locale),
  });
}

/**
 * What sets a format, under its name: the time cap of a For Time (« Time cap
 * 30 min »), the variant of an EMOM or a Tabata, a Tabata's intervals said.
 */
function FormatSettings({
  format,
  settings: { variant, time_cap_seconds: cap },
  id,
}: {
  format: WOD['format'];
  settings: ShownFormat;
  id: string | undefined;
}) {
  const { t, i18n } = useTranslation();
  let text: string | undefined;
  if (cap) {
    text = t('challengeProgram.card.cap', {
      cap: formatTimeCap(cap, i18n.resolvedLanguage ?? 'fr'),
    });
  } else if (variant) {
    const name = t(`wodForm.variant.${variant}.name`);
    text = format === 'tabata' ? t('challengeProgram.card.tabata', { variant: name }) : name;
  }
  if (!text) return null;
  const Icon = cap ? Timer : Repeat;
  return (
    <p id={id} className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-muted">
      <Icon aria-hidden="true" size={16} className="flex-none" />
      {text}
    </p>
  );
}

/** The `format` of a WOD with its `settings`, in a pill; `id` lets a field refer to it. */
export function WodFormatPill({
  format,
  settings,
  id,
}: {
  format: WOD['format'];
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
  format: WOD['format'],
  { variant, duration_seconds: duration, time_cap_seconds: cap }: ShownFormat,
  t: TFunction,
  locale: string,
): string {
  let label = formatName(format, duration, t, locale);
  if (cap) {
    label = t('challengeProgram.format.cap', { format: label, cap: formatTimeCap(cap, locale) });
  }
  if (variant) {
    const name = t(`wodForm.variant.${variant}.name`);
    label = t('challengeProgram.format.variant', { format: label, variant: name });
  }
  return label;
}
