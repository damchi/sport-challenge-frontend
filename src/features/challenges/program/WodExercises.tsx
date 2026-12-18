import { Repeat } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { WOD } from '../../../api/hooks/useChallenges';
import { formatTimeCap } from '../../../domain/format/duration';
import {
  formatMenWomen,
  isMaxReps,
  partHeading,
  wodSets,
  type MenWomen,
} from '../../../domain/wodExercises';

type Part = WOD['parts'][number];
type Exercise = Part['exercises'][number];
type Unit =
  | Exercise['unit']
  | NonNullable<Exercise['load']>['unit']
  | NonNullable<Exercise['height']>['unit'];

/** What the card needs of a WOD's exercises; a WOD being written may have none yet. */
type ShownExercises = Partial<Pick<WOD, 'format' | 'parts' | 'start_interval_seconds'>>;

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
  const { count, reps } = sets;
  let text = reps
    ? t('challengeProgram.card.roundsOfReps', {
        rounds: t('challengeProgram.card.rounds', { count }),
        // « rep » agrees with the men's reps, those shown first.
        reps: t('challengeProgram.card.reps', {
          count: reps.men,
          value: formatMenWomen(reps, locale),
        }),
      })
    : t('challengeProgram.card.rounds', { count });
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
    const heading = partHeading(wod.format, part.rounds, index === parts.length - 1);
    const what =
      heading.kind === 'rounds'
        ? t('challengeProgram.card.rounds', { count: heading.count })
        : t(`challengeProgram.card.${heading.kind}`);
    return (
      <div key={index}>
        <Heading className="mb-1 text-xs font-bold tracking-[0.6px] text-muted uppercase">
          {t('challengeProgram.card.part', { index: index + 1, what })}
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
      {part.exercises.map((exercise, index) => {
        const measure = exercise.load ?? exercise.height;
        return (
          <li key={index}>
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
            <ExerciseName exercise={exercise} />
            {measure && (
              <span className="text-muted">
                {' · '}
                <Amount value={measure} unit={measure.unit} />
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** A base exercise translated by its code, a created one as written (Q-AC). */
function ExerciseName({ exercise }: { exercise: Pick<Exercise, 'code' | 'name'> }) {
  const { t } = useTranslation();
  // A code newer than this app keeps its code rather than a raw key.
  return exercise.code
    ? t(`exercises.${exercise.code}`, { defaultValue: exercise.code })
    : exercise.name;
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
