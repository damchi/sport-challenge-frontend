import { useTranslation } from 'react-i18next';
import { journalParts, journalValue, journalWodResults } from '../../domain/adminActions';
import { formatTimeCap } from '../../domain/format/duration';
import { WOD_FORMATS } from '../../domain/schemas/wod';
import { SetTimes } from '../activities/WodResultBox';
import { wodResultValue } from '../activities/wodResultValue';
import { WodExercises, WodRounds, WodScaled } from '../challenges/program/WodExercises';

/**
 * A value of the journal: the WOD results of an activity, each as its type
 * counts it (« 5 + 25 », « Pas fini · 92 reps ») and Rx or Scaled, with the
 * time of each set, as on an activity card; the exercises of a WOD as on its
 * card, read by its `format` when the line has it; a WOD's start interval as
 * a duration; anything else as text (journalValue), a value of a line written
 * before its shape was kept too.
 */
export function JournalValue({
  field,
  value,
  format,
}: {
  field: string;
  value: unknown;
  format?: unknown;
}) {
  const { t, i18n } = useTranslation();
  if (field === 'parts') return <Parts value={value} format={format} />;
  if (field === 'start_interval_seconds' && typeof value === 'number' && value > 0) {
    return formatTimeCap(value, i18n.resolvedLanguage ?? 'fr');
  }
  const results = field === 'wod_results' ? journalWodResults(value) : undefined;
  if (!results) return journalValue(value);
  if (results.length === 0) {
    return <span className="text-muted">{t('admin.journal.values.none')}</span>;
  }
  return (
    // A list even with its bullets gone (Safari).
    <ul role="list" className="mt-1 flex flex-col gap-1">
      {results.map((result, index) => {
        const { written, spoken } = wodResultValue(result, t);
        return (
          // A result has no id of its own here: its place in the list.
          <li key={index}>
            <span aria-hidden={spoken !== undefined || undefined} className="tabular-nums">
              {written}
            </span>
            {spoken !== undefined && <span className="sr-only">{spoken}</span>}
            {/* Read « 5 tours et 25 reps, Rx », without the dot; a Max has neither. */}
            {result.rx !== null && (
              <>
                <span aria-hidden="true"> · </span>
                <span className="sr-only">, </span>
                {t(result.rx ? 'wodScores.rx' : 'wodScores.scaled')}
              </>
            )}
            {result.set_times && <SetTimes times={result.set_times} />}
          </li>
        );
      })}
    </ul>
  );
}

/** The exercises of a WOD: its sets, its parts, its scaled version (journalParts). */
function Parts({ value, format }: { value: unknown; format: unknown }) {
  const { t } = useTranslation();
  const parts = journalParts(value);
  if (!parts) return journalValue(value);
  if (parts.length === 0) {
    return <span className="text-muted">{t('admin.journal.values.none')}</span>;
  }
  const wod = { parts, format: WOD_FORMATS.find((known) => known === format) };
  return (
    <div className="mt-1 flex flex-col gap-2">
      <WodRounds wod={wod} />
      {/* The journal has no h2 of its own: its parts' headings come right under the page's h1. */}
      <WodExercises wod={wod} level={2} />
      <WodScaled wod={wod} />
    </div>
  );
}
