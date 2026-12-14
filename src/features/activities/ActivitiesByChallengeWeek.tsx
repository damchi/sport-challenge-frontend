import { useTranslation } from 'react-i18next';
import type { Activity, ChallengeActivity } from '../../api/hooks/useActivities';
import { groupByChallengeWeek } from '../../domain/activityWeeks';
import { ActivityCard } from './ActivityCard';

/**
 * Activities of a challenge, in the server's order, under the week of the
 * challenge the API gives each one (h3, cards one level down), each with its
 * author when it has one. The groups follow the loaded list: a week cut by a
 * page goes on under the same title.
 */
export function ActivitiesByChallengeWeek({
  activities,
  timeZone,
  currentWeek,
}: {
  activities: readonly (Activity & { week: number; user?: ChallengeActivity['user'] })[];
  timeZone: string;
  /** Null before the start and after the end: no week is then "current". */
  currentWeek: number | null;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-6">
      {groupByChallengeWeek(activities).map((group) => (
        <div key={group.activities[0]?.id}>
          <h3 className="mb-3 font-display font-bold">
            {t('activities.challengeWeek', { week: group.week })}
            {group.week === currentWeek && (
              <span className="text-accent"> · {t('activities.currentWeek')}</span>
            )}
          </h3>
          <ul className="grid grid-cols-1 gap-3">
            {group.activities.map(({ user, ...activity }) => (
              <li key={activity.id}>
                <ActivityCard
                  activity={activity}
                  timeZone={timeZone}
                  author={user}
                  headingLevel={4}
                />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
