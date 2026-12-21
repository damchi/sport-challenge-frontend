import { Repeat } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { WOD } from '../../../api/hooks/useChallenges';
import { formatTimeCap } from '../../../domain/format/duration';
import {
  formatMenWomen,
  isMaxReps,
  isScaledMaxReps,
  partHeading,
  scaledExercise,
  wodSets,
  type MenWomen,
} from '../../../domain/wodExercises';
import { exerciseName, setsText, type ShownExercises } from './exerciseText';

type Part = WOD['parts'][number];
type Exercise = Part['exercises'][number];
type Unit =
  | Exercise['unit']
  | NonNullable<Exercise['load']>['unit']
  | NonNullable<Exercise['height']>['unit'];

/**
 * The sets of a WOD of a single part, under its type (Q-AF, Q-AG): « 5 séries
 * · départ toutes les 3 min 30 », « 4 séries de 8 reps » for a Max. Nothing
 * for a single set without a Max's reps, nor for several parts, whose
 * headings say theirs.
 */
export function WodRounds({ wod }: { wod: ShownExercises }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? 'fr';
  const sets = wodSets(wod.format, wod.parts ?? []);
  if (!sets) return null;
  let text = setsText(t, sets, locale);
  if (wod.start_interval_seconds) {
    text = t('challengeProgram.card.interval', {
      rounds: text,
      interval: formatTimeCap(wod.start_interval_seconds, locale),
    });
  }
  return (
    <p className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-muted">
      <Repeat aria-hidden="true" size={16} className="flex-none" />
      {text}
    </p>
  );
}

/**
 * The exercises of a WOD in order (Q-AB to Q-AH), a line each: its quantity
 * in bold, its name, then its load or its height; a heading per part when
 * there are several, of `level`.
 */
export function WodExercises({ wod, level }: { wod: ShownExercises; level: number }) {
  const { t } = useTranslation();
  const parts = wod.parts ?? [];
  if (parts.length < 2) {
    return parts[0] ? <PartExercises format={wod.format} part={parts[0]} /> : null;
  }
  // A heading level computed from the card's, at most h6.
  const Heading = `h${Math.min(level, 6)}` as 'h6';
  return parts.map((part, index) => {
    const isLast = index === parts.length - 1;
    const heading = partHeading(wod.format, part.rounds, isLast);
    // Without the type (a journal line), the last part may be done once or until the end.
    const unknown = !wod.format && isLast && heading.kind === 'once';
    const what =
      heading.kind === 'rounds'
        ? t('challengeProgram.card.rounds', { count: heading.count })
        : t(`challengeProgram.card.${heading.kind}`);
    return (
      <div key={index}>
        <Heading className="mb-1 text-xs font-bold tracking-[0.6px] text-muted uppercase">
          {unknown
            ? t('wodForm.parts.title', { number: index + 1 })
            : t('challengeProgram.card.part', { index: index + 1, what })}
        </Heading>
        <PartExercises format={wod.format} part={part} />
      </div>
    );
  });
}

/** The lines of a part: its reps per set when they change (21-15-9), then its exercises. */
function PartExercises({ format, part }: { format: WOD['format'] | undefined; part: Part }) {
  const { t } = useTranslation();
  const maxReps = isMaxReps(format, part.exercises);
  return (
    <ul className="flex flex-col gap-1">
      {part.reps_scheme && (
        <li>
          <b>{t('challengeProgram.card.scheme', { scheme: part.reps_scheme.join('-') })}</b>{' '}
          {t('challengeProgram.card.eachExercise')}
        </li>
      )}
      {part.exercises.map((exercise, index) => (
        <ExerciseLine key={index} format={format} exercise={exercise} maxReps={maxReps} />
      ))}
    </ul>
  );
}

/**
 * The scaled version of a WOD's exercises (Q-AE), in its box under them:
 * only those that change, each with what changes and otherwise its own
 * values. Nothing when none changes.
 */
export function WodScaled({ wod }: { wod: ShownExercises }) {
  const { t } = useTranslation();
  const lines = (wod.parts ?? []).flatMap((part) =>
    part.exercises.flatMap((exercise) => {
      const scaled = scaledExercise(exercise);
      const maxReps = isScaledMaxReps(wod.format, part.exercises, exercise);
      return scaled ? [{ exercise: scaled, maxReps }] : [];
    }),
  );
  if (lines.length === 0) return null;
  return (
    <div className="rounded-row bg-segment p-3">
      <p className="text-xs font-bold tracking-[0.6px] text-muted uppercase">
        {t('challengeProgram.card.scaled')}
      </p>
      <ul className="mt-1 flex flex-col gap-1">
        {lines.map(({ exercise, maxReps }, index) => (
          <ExerciseLine key={index} format={wod.format} exercise={exercise} maxReps={maxReps} />
        ))}
      </ul>
    </div>
  );
}

type ExerciseTextProps = {
  format: WOD['format'] | undefined;
  exercise: Exercise;
  maxReps: boolean;
};

/** An exercise's line of the program. */
function ExerciseLine(props: ExerciseTextProps) {
  return (
    <li>
      <ExerciseText {...props} />
    </li>
  );
}

/**
 * An exercise as the program says it: its quantity in bold (« Max reps » when
 * counted), its name, its load or height; also the summary of a folded one.
 */
export function ExerciseText({ format, exercise, maxReps }: ExerciseTextProps) {
  const { t } = useTranslation();
  const measure = exercise.load ?? exercise.height;
  return (
    <>
      {maxReps ? (
        <b>{t('challengeProgram.card.maxReps')} </b>
      ) : (
        // A Max's reps are said with its sets; changing reps, above.
        exercise.quantity &&
        format !== 'max' && (
          <b>
            <Amount value={exercise.quantity} unit={exercise.unit} />{' '}
          </b>
        )
      )}
      {exerciseName(t, exercise)}
      {measure && (
        <span className="text-muted">
          {' · '}
          <Amount value={measure} unit={measure.unit} />
        </span>
      )}
    </>
  );
}

/** A value in its unit, read out « hommes 135, femmes 95 » when the women's differs. */
function Amount({ value, unit }: { value: MenWomen; unit: Unit }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? 'fr';
  const shown = t(`challengeProgram.unit.${unit}`, { value: formatMenWomen(value, locale) });
  if (value.women === undefined || value.women === value.men) return shown;
  const read = t('challengeProgram.card.menWomen', {
    men: formatMenWomen({ men: value.men }, locale),
    women: formatMenWomen({ men: value.women }, locale),
  });
  return (
    <>
      <span aria-hidden="true">{shown}</span>
      <span className="sr-only">{t(`challengeProgram.unit.${unit}`, { value: read })}</span>
    </>
  );
}
