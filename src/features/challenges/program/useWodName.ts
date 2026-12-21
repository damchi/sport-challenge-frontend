import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import type { WOD } from '../../../api/hooks/useChallenges';
import { challengeStartDay } from '../../../domain/format/challengeDates';
import { formatTimeCap } from '../../../domain/format/duration';

/** What names a WOD: its title, else its format (with its duration, when known) and day. */
export type NamedWod = Pick<WOD, 'format' | 'day'> & {
  title?: string | null;
  duration_seconds?: number | null;
};

/**
 * The name of a WOD (README §2, Q-V): its title, else its type and day,
 * « AMRAP 15 min du mardi 8 déc. », « For Time du mardi 8 déc. ».
 */
export function useWodName(): (wod: NamedWod) => string {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? 'fr';
  return (wod) =>
    wod.title ??
    t('wodScores.untitled', {
      format: formatName(wod.format, wod.duration_seconds, t, locale),
      // A calendar day, read as it is written.
      day: challengeStartDay(wod.day, 'UTC', locale),
    });
}

/** The format's name with the time given of an AMRAP or a Max, or the duration of an EMOM. */
export function formatName(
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
