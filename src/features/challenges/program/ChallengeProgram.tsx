import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useParams } from 'react-router';
import { ApiError } from '../../../api/errors';
import { useChallenge, useWods, type ChallengeDetail } from '../../../api/hooks/useChallenges';
import { EmptyState } from '../../../components/states/EmptyState';
import { ErrorState } from '../../../components/states/ErrorState';
import { LoadingState } from '../../../components/states/LoadingState';
import { hasProgram, programWeeks, readProgramWeek } from '../../../domain/challenge';
import { localDate, weekDays } from '../../../domain/challengeWindow';
import {
  challengePeriod,
  challengeStartDay,
  otherTimeZoneName,
} from '../../../domain/format/challengeDates';
import { deviceTimeZone } from '../../../domain/timeZones';
import { useNow } from '../../../lib/useNow';
import { WeekPicker } from './WeekPicker';
import { WodParts } from './WodParts';

// What its creators wrote, line breaks kept, as plain text.
const WRITTEN = 'whitespace-pre-line [overflow-wrap:anywhere]';

/**
 * The Program section of a CrossFit challenge: the days of the chosen week
 * (at first that of the WOD just published, else the current one, the last
 * once finished), each with its WOD or none, today marked in the challenge's
 * time zone. Without a program (hasProgram), nothing is sent. The page above
 * has loaded the challenge.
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
  const today = localDate(useNow(), timezone);
  const location = useLocation();
  const [chosen, setChosen] = useState(readProgramWeek(location.state));
  const wods = useWods(challenge.id);
  const weeks = programWeeks(challenge);
  const week =
    weeks.find(({ number }) => number === chosen) ??
    weeks.find(({ number }) => number === current_week) ??
    weeks.at(-1);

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
        <div className="max-md:order-first max-md:mb-3 md:mt-3">
          <WeekPicker
            weeks={weeks}
            currentWeek={current_week}
            selected={week.number}
            onSelect={setChosen}
          />
        </div>
      )}
      <ol className="mt-4 flex flex-col gap-3">
        {weekDays(week, timezone).map((day) => {
          // A calendar day, read as it is written.
          const name = challengeStartDay(day, 'UTC', locale);
          const wod = wods.data.find((candidate) => candidate.day === day);
          const isToday = day === today;
          const pill = isToday && (
            <span className="ml-2 inline-block rounded-full bg-accent-soft px-2.5 py-1 text-xs font-semibold text-accent">
              {t('challengeProgram.today')}
            </span>
          );
          return wod ? (
            <li
              key={day}
              className={`rounded-card p-4 ${isToday ? 'border-2 border-accent' : 'border border-border'}`}
            >
              <h3 className="inline-block text-xs font-bold tracking-[0.6px] text-muted uppercase">
                {name}
              </h3>
              {pill}
              {wod.title && <p className={`mt-2 font-bold ${WRITTEN}`}>{wod.title}</p>}
              <p className={`mt-1 text-muted ${WRITTEN}`}>{wod.description}</p>
              <WodParts parts={wod.parts} />
            </li>
          ) : (
            <li
              key={day}
              className={`rounded-card border-dashed p-4 ${isToday ? 'border-2 border-accent' : 'border border-border-dashed'}`}
            >
              <h3 className="inline-block font-bold first-letter:uppercase">{name}</h3>
              {pill}
              <span className="text-muted"> · {t('challengeProgram.noWod')}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
