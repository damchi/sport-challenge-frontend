import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { ChallengeDetail } from '../../../api/hooks/useChallenges';
import { challengePeriod, timeZoneName } from '../../../domain/format/challengeDates';
import { useSportName } from '../../../lib/useSportName';

const CARD = 'rounded-card border border-border bg-surface p-4 lg:p-5';

/**
 * « Détails »: period, duration (the server's week_count), time zone,
 * visibility, who invites and the reference sport. The distance factors are
 * said with the total distance (`useCategoryExplanation`), not here. `children`
 * (the sections of a started challenge) come first, under the title.
 */
export function ChallengeDetails({
  challenge,
  children,
}: {
  challenge: Pick<
    ChallengeDetail,
    | 'starts_at'
    | 'ends_at'
    | 'timezone'
    | 'visibility'
    | 'members_can_invite'
    | 'reference_sport'
    | 'week_count'
  >;
  children?: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? 'fr';
  const sportName = useSportName();
  const period = challengePeriod(
    challenge.starts_at,
    challenge.ends_at,
    challenge.timezone,
    locale,
  );
  const rows = [
    [t('challengeCreate.recap.period'), t('challenges.period', period)],
    [
      t('challengeDetail.upcoming.details.duration'),
      t('challengeDetail.upcoming.details.weeks', { count: challenge.week_count }),
    ],
    [t('challengeDetail.upcoming.details.zone'), timeZoneName(challenge.timezone, locale)],
    [t('challengeDetail.edit.visibility'), t(`challenges.visibility.${challenge.visibility}`)],
    [
      t('challengeCreate.recap.invitations'),
      challenge.members_can_invite
        ? t('challengeCreate.recap.membersCanInvite')
        : t('challengeCreate.recap.creatorsInvite'),
    ],
    [t('challengeDetail.upcoming.details.reference'), sportName(challenge.reference_sport)],
  ];

  return (
    <section aria-labelledby="upcoming-details" className={CARD}>
      <h2 id="upcoming-details" className="font-display text-lg font-bold">
        {t('challengeDetail.upcoming.details.title')}
      </h2>
      {children}
      <dl className="mt-3">
        {rows.map(([term, value]) => (
          <div
            key={term}
            // The value wraps below its term when the text is enlarged.
            className="flex flex-wrap justify-between gap-x-4 border-t border-border py-2.5"
          >
            <dt className="text-muted">{term}</dt>
            <dd className="ml-auto text-right font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
