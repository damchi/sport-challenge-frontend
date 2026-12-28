import { useTranslation } from 'react-i18next';
import { formatMenWomen, isMaxReps, summaryLead, wodSets } from '../../../domain/wodExercises';
import { formatList } from '../../../domain/format/list';
import { exerciseName, setsText, type ShownExercises } from './exerciseText';

/**
 * The one-line summary of a WOD's exercises, for the lists (SC-WEB-456):
 * « 5 séries : 60 Double unders, 20 Toes-to-bar », « 1000 m Run, puis 3
 * séries : 15 Thrusters », « Shoulder press, 4 séries de 8 reps ». Empty
 * without exercises. Values only: loads and heights are on the card.
 */
export function useWodSummary(): (wod: ShownExercises) => string {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? 'fr';
  return (wod) => {
    const parts = wod.parts ?? [];
    if (wod.format === 'max') {
      const exercise = parts[0]?.exercises[0];
      const sets = wodSets(wod.format, parts);
      if (!exercise) return '';
      const name = exerciseName(t, exercise);
      return sets
        ? t('challengeProgram.summary.max', { name, sets: setsText(t, sets, locale) })
        : name;
    }
    const texts = parts.map((part, index) => {
      const maxReps = isMaxReps(wod.format, part.exercises);
      const list = formatList(
        part.exercises.map((exercise) => {
          const name = exerciseName(t, exercise);
          if (maxReps) return `${t('challengeProgram.card.maxReps')} ${name}`;
          if (!exercise.quantity) return name;
          const value = formatMenWomen(exercise.quantity, locale);
          return `${t(`challengeProgram.unit.${exercise.unit}`, { value })} ${name}`;
        }),
        locale,
      );
      const lead = summaryLead(wod.format, part, index === parts.length - 1, parts.length > 1);
      if (!lead) return list;
      const what =
        lead.kind === 'scheme'
          ? t('challengeProgram.card.scheme', { scheme: lead.scheme.join('-') })
          : lead.kind === 'rounds'
            ? t('challengeProgram.card.rounds', { count: lead.count })
            : t('challengeProgram.card.untilEnd');
      return t('challengeProgram.summary.part', { what, list });
    });
    // « 1 000 m Run, puis 3 séries : … »; nothing without parts.
    return texts.length > 0
      ? texts.reduce((first, next) => t('challengeProgram.summary.then', { first, next }))
      : '';
  };
}
