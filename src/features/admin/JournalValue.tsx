import { useTranslation } from 'react-i18next';
import { journalValue, journalWodResults } from '../../domain/adminActions';
import { wodResultValue } from '../activities/wodResultValue';

/**
 * A value of the journal: the WOD results of an activity, each as its type
 * counts it (« 5 + 25 », « Pas fini · 92 reps ») and Rx or Scaled, as on an
 * activity card; anything else as text (journalValue), the results of a line
 * written before their scoring was kept too.
 */
export function JournalValue({ field, value }: { field: string; value: unknown }) {
  const { t } = useTranslation();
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
          </li>
        );
      })}
    </ul>
  );
}
