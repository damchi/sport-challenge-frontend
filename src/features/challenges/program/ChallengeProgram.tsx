import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { ApiError } from '../../../api/errors';
import { useChallenge, useWods, type ChallengeDetail } from '../../../api/hooks/useChallenges';
import { EmptyState } from '../../../components/states/EmptyState';
import { ErrorState } from '../../../components/states/ErrorState';
import { LoadingState } from '../../../components/states/LoadingState';
import { hasProgram, programWeeks } from '../../../domain/challenge';
import { weekDays } from '../../../domain/challengeWindow';
import {
  challengePeriod,
  challengeStartDay,
  otherTimeZoneName,
} from '../../../domain/format/challengeDates';
import { deviceTimeZone } from '../../../domain/timeZones';
import { WeekPicker } from './WeekPicker';
import { WodParts } from './WodParts';

// What its creators wrote, line breaks kept, as plain text.
const WRITTEN = 'whitespace-pre-line [overflow-wrap:anywhere]';

/**
 * The Program section of a CrossFit challenge: the days of the chosen week
 * (at first the current one, the last once finished), each with its WOD or
 * none. Without a program (hasProgram), nothing is sent. The page above has
 * loaded the challenge.
 */
export function ChallengeProgram() {
  const { t } = useTranslation();
  const { challengeId = '' } = useParams();
  const challenge = useChallenge(challengeId);
  if (!challenge.data) return null;
  if (!hasProgram(challenge.data)) {
    return <EmptyState message={t('challengeProgram.notFound')} />;
  }
  return <Program challenge={challenge.data} />;
}

function Program({ challenge }: { challenge: ChallengeDetail }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? 'fr';
  const { timezone, current_week } = challenge;
  const [chosen, setChosen] = useState<number>();
  const wods = useWods(challenge.id);
  const weeks = programWeeks(challenge);
  const shown = chosen ?? current_week;
  const week = weeks.find(({ number }) => number === shown) ?? weeks.at(-1);

  if (wods.isPending) return <LoadingState />;
  // No longer a member: the same words, even after a first load.
  if (!week || (wods.error instanceof ApiError && wods.error.status === 404)) {
    return <EmptyState message={t('challengeProgram.notFound')} />;
  }
  if (!wods.data) return <ErrorState error={wods.error} onRetry={() => void wods.refetch()} />;

  const dates = challengePeriod(week.starts_at, week.ends_at, timezone, locale);
  const zone = otherTimeZoneName(timezone, deviceTimeZone(), locale);
  return (
    <section
      aria-labelledby="program-title"
      className="flex flex-col rounded-card border border-border bg-surface p-3 md:p-4 lg:p-5"
    >
      <h2 id="program-title" className="font-display text-lg font-bold">
        {t('challengeProgram.title', { week: week.number })}
      </h2>
      <p className="mt-1 text-sm text-muted">
        {t('challengeProgram.dates', dates)}
        {zone && <span className="block">{zone}</span>}
      </p>
      {weeks.length > 1 && (
        <WeekPicker
          weeks={weeks}
          currentWeek={current_week}
          selected={week.number}
          onSelect={setChosen}
        />
      )}
      <ol className="mt-4 flex flex-col gap-3">
        {weekDays(week, timezone).map((day) => {
          // A calendar day, read as it is written.
          const name = challengeStartDay(day, 'UTC', locale);
          const wod = wods.data.find((candidate) => candidate.day === day);
          return wod ? (
            <li key={day} className="rounded-card border border-border p-4">
              <h3 className="text-xs font-bold tracking-[0.6px] text-muted uppercase">{name}</h3>
              {wod.title && <p className={`mt-2 font-bold ${WRITTEN}`}>{wod.title}</p>}
              <p className={`mt-1 text-muted ${WRITTEN}`}>{wod.description}</p>
              <WodParts parts={wod.parts} />
            </li>
          ) : (
            <li key={day} className="rounded-card border border-dashed border-border-dashed p-4">
              <h3 className="inline-block font-bold first-letter:uppercase">{name}</h3>
              <span className="text-muted"> · {t('challengeProgram.noWod')}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
