import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { AdminPointsChange } from '../../api/hooks/admin/useAdminCorrection';
import { displayName } from '../../domain/displayName';
import { CELL } from './adminCells';

/**
 * The points of a week a change moves in one ranking (the Grand prix, or one
 * of the WOD), by participant: before, after, and whether the week is still
 * provisional. The server's lines, in its order.
 */
export function PointsChanges({
  changes,
  rankingId,
}: {
  changes: AdminPointsChange[];
  /** Id of the ranking's heading, which names the table with its own. */
  rankingId: string;
}) {
  const { t } = useTranslation();
  const headingId = useId();
  return (
    <>
      <h5 id={headingId} className="px-4 pt-2 text-sm font-semibold md:px-6">
        {t('admin.recompute.points')}
      </h5>
      <div
        role="region"
        aria-labelledby={`${rankingId} ${headingId}`}
        tabIndex={0}
        className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <table className="w-full min-w-104 text-sm">
          <thead>
            <tr className="text-xs tracking-wide text-muted uppercase">
              <th scope="col" className="py-3 pr-4 pl-4 text-left font-semibold md:pl-6">
                {t('admin.recompute.participant')}
              </th>
              <th scope="col" className="px-4 py-3 text-left font-semibold">
                {t('admin.recompute.week')}
              </th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">
                {t('admin.recompute.before')}
              </th>
              <th scope="col" className="py-3 pr-4 pl-4 text-right font-semibold md:pr-6">
                {t('admin.recompute.after')}
              </th>
            </tr>
          </thead>
          <tbody>
            {changes.map((change) => (
              <tr key={`${change.user.id}-${change.week_number}`}>
                <th scope="row" className={`${CELL} font-semibold md:pl-6`}>
                  {displayName(change.user) ?? t('admin.challenges.unnamed')}
                </th>
                <td className={CELL}>
                  {t('pointsBreakdown.week', { week: change.week_number })}
                  {change.provisional && (
                    <>
                      {' '}
                      <span className="block text-xs font-semibold text-muted">
                        {t('admin.recompute.provisional')}
                      </span>
                    </>
                  )}
                </td>
                <td className={`${CELL} text-right whitespace-nowrap tabular-nums`}>
                  {t('leaderboard.points', { count: change.before })}
                </td>
                <td
                  className={`${CELL} text-right font-bold whitespace-nowrap tabular-nums md:pr-6`}
                >
                  {t('leaderboard.points', { count: change.after })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
