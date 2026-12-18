import type { TFunction } from 'i18next';
import { MessageSquare, Repeat, Timer } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { WOD } from '../../../api/hooks/useChallenges';
import { formatTimeCap } from '../../../domain/format/duration';
import { formatName } from './useWodName';
import { WodExercises, WodRounds, WodScaled } from './WodExercises';

// What its creators wrote, line breaks kept, as plain text.
const WRITTEN = 'whitespace-pre-line [overflow-wrap:anywhere]';
const SECTION = 'text-xs font-bold tracking-[0.6px] uppercase';

/** The level of the heading of a WOD's type, under its day or its page. */
type TypeLevel = 2 | 3 | 4 | 5;

/** The format of a WOD and its settings, any of them missing while it is written. */
type ShownFormat = Partial<
  Pick<WOD, 'format' | 'variant' | 'duration_seconds' | 'time_cap_seconds' | 'max_unit'>
>;

/**
 * What a WOD asks, under its day, as the card « affiche » (docs/design/design.md):
 * its title if any, its type in big, a heading of `level` (« AMRAP 20 min »),
 * what sets it (the time cap of a For Time, the variant of an EMOM or a
 * Tabata, `settingsId` letting a field refer to it) and its sets, then,
 * after a rule, its exercises, their scaled version, its description and its
 * coach's note (README backend §2.5, Q-N, Q-X, Q-AB to Q-AH). Being written (WodAside), any of
 * them may still be missing.
 */
export function WodDetails({
  wod,
  level,
  settingsId,
}: {
  wod: Pick<WOD, 'title' | 'description' | 'coach_note'> &
    ShownFormat &
    Partial<Pick<WOD, 'parts' | 'start_interval_seconds'>>;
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
          <Heading className="mt-1 font-display text-3xl leading-none font-bold tracking-[-1px] uppercase">
            <FormatName format={wod.format} duration={wod.duration_seconds} unit={wod.max_unit} />
          </Heading>
          <FormatSettings format={wod.format} settings={wod} id={settingsId} />
          <WodRounds wod={wod} />
        </>
      )}
      {(wod.description || wod.coach_note || (wod.parts?.length ?? 0) > 0) && (
        <div className="mt-4 flex flex-col gap-3 border-t border-border pt-4">
          <WodExercises wod={wod} level={level + 1} />
          <WodScaled wod={wod} />
          {wod.description && <p className={WRITTEN}>{wod.description}</p>}
          {wod.coach_note && <CoachNote note={wod.coach_note} />}
        </div>
      )}
    </>
  );
}

/** The coach's note of a WOD, in its box (« Coach »). */
function CoachNote({ note }: { note: string }) {
  const { t } = useTranslation();
  return (
    <div className="flex gap-3 rounded-row border border-border bg-bg p-3">
      <MessageSquare aria-hidden="true" size={18} className="mt-0.5 flex-none text-muted" />
      <div className="min-w-0">
        <p className={`${SECTION} text-muted`}>{t('challengeProgram.card.coach')}</p>
        <p className={`mt-1 ${WRITTEN}`}>{note}</p>
      </div>
    </div>
  );
}

/** The format with the time given of an AMRAP or a Max, or the duration of an EMOM: « AMRAP 20 min ». */
function FormatName({
  format,
  duration,
  unit,
}: {
  format: WOD['format'];
  duration: number | null | undefined;
  unit: WOD['max_unit'] | undefined;
}) {
  const { t, i18n } = useTranslation();
  return withUnit(formatName(format, duration, t, i18n.resolvedLanguage ?? 'fr'), unit, t);
}

/** A Max's name with its unit (Q-O): « Max · kg ». */
function withUnit(name: string, unit: WOD['max_unit'] | undefined, t: TFunction): string {
  return unit
    ? t('challengeProgram.format.unit', { format: name, unit: t(`wodForm.maxUnit.${unit}.name`) })
    : name;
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

/** The `format` of a WOD with its `settings`, as text. */
export function WodFormatLabel({
  format,
  settings,
}: {
  format: WOD['format'];
  settings: ShownFormat;
}) {
  const { t, i18n } = useTranslation();
  return formatLabel(format, settings, t, i18n.resolvedLanguage ?? 'fr');
}

/**
 * The format with its duration, time cap, variant and unit (README backend
 * §2.5, Q-B, Q-I, Q-O): « AMRAP 20 min », « For Time · cap 30 min », « EMOM
 * 12 min · Max reps », « Tabata · Total », « Max · kg ».
 */
function formatLabel(
  format: WOD['format'],
  { variant, duration_seconds: duration, time_cap_seconds: cap, max_unit: unit }: ShownFormat,
  t: TFunction,
  locale: string,
): string {
  let label = withUnit(formatName(format, duration, t, locale), unit, t);
  if (cap) {
    label = t('challengeProgram.format.cap', { format: label, cap: formatTimeCap(cap, locale) });
  }
  if (variant) {
    const name = t(`wodForm.variant.${variant}.name`);
    label = t('challengeProgram.format.variant', { format: label, variant: name });
  }
  return label;
}
