import type { TFunction } from 'i18next';
import type { Activity } from '../../api/hooks/useActivities';
import type { WODPart } from '../../api/hooks/useChallenges';
import { formatLoad, formatScoreMeters } from '../../domain/format/wodScore';
import { formatStopwatch, hoursAndMinutes } from '../../domain/format/duration';

type ScoreValues = Pick<
  NonNullable<Activity['scores']>[number],
  'time_seconds' | 'rounds' | 'reps' | 'calories' | 'load' | 'height_distance_meters'
>;

/**
 * The value of a score of `part`, as written next to its letter: "11:42",
 * "6 rounds + 14 reps", "52,5 kg"; "Cap · 92 reps" for a time not finished at
 * the cap, whose reps were entered instead. The API gives the values the
 * score type takes, and those alone: the others are null.
 */
export function wodScoreValue(
  part: Pick<WODPart, 'score_type' | 'load_unit'>,
  score: ScoreValues,
  t: TFunction,
  locale: string,
): string {
  if (score.time_seconds !== null) return formatStopwatch(score.time_seconds);
  if (score.calories !== null) return t('wodScore.value.calories', { count: score.calories });
  if (score.load !== null) return formatLoad(score.load, part.load_unit, locale);
  if (score.height_distance_meters !== null) {
    return formatScoreMeters(score.height_distance_meters, locale);
  }
  const reps = t('wodScore.value.reps', { count: score.reps ?? 0 });
  if (score.rounds !== null) {
    const rounds = t('wodScore.value.rounds', { count: score.rounds });
    return t('wodScore.value.roundsReps', { rounds, reps });
  }
  return isCapScore(part, score) ? t('wodScore.value.cap', { reps }) : reps;
}

/** A time not finished at the cap: its part is scored for time, its reps entered instead. */
function isCapScore(part: Pick<WODPart, 'score_type'>, score: Pick<ScoreValues, 'time_seconds'>) {
  return part.score_type === 'time' && score.time_seconds === null;
}

/**
 * The value of a score of `part` as a screen reader says it, when its written
 * form reads badly: a time as a duration ("11 minutes 42 secondes"), a cap
 * without its middle dot ("Cap atteint, 92 reps"). Undefined for the others,
 * read as written.
 */
export function spokenWodScoreValue(
  part: Pick<WODPart, 'score_type'>,
  score: Pick<ScoreValues, 'time_seconds' | 'reps'>,
  t: TFunction,
): string | undefined {
  if (score.time_seconds !== null) {
    const { hours, minutes } = hoursAndMinutes(score.time_seconds);
    const seconds = score.time_seconds % 60;
    return [
      ...(hours > 0 ? [t('activities.spoken.hours', { count: hours })] : []),
      ...(minutes > 0 ? [t('activities.spoken.minutes', { count: minutes })] : []),
      // "0 seconde" rather than nothing for a time under a second.
      ...(seconds > 0 || score.time_seconds < 60
        ? [t('activities.spoken.seconds', { count: seconds })]
        : []),
    ].join(' ');
  }
  if (isCapScore(part, score)) {
    return t('wodScores.spokenCap', { reps: t('wodScore.value.reps', { count: score.reps ?? 0 }) });
  }
  return undefined;
}
