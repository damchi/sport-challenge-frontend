import { ChevronRight, Plus } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useParams } from 'react-router';
import { ApiError } from '../../../api/errors';
import {
  useChallenge,
  useWods,
  type ChallengeDetail,
  type WOD,
} from '../../../api/hooks/useChallenges';
import { EmptyState } from '../../../components/states/EmptyState';
import { ErrorState } from '../../../components/states/ErrorState';
import { LoadingState } from '../../../components/states/LoadingState';
import {
  hasProgram,
  programWeeks,
  readProgramWeek,
  startedWeeks,
  wodDays,
  wodResultsOpen,
} from '../../../domain/challenge';
import { localDate, weekDays } from '../../../domain/challengeWindow';
import {
  challengePeriod,
  challengeStartDay,
  otherTimeZoneName,
} from '../../../domain/format/challengeDates';
import { deviceTimeZone } from '../../../domain/timeZones';
import { useNow } from '../../../lib/useNow';
import { WeekPicker } from './WeekPicker';
import { WodDetails } from './WodDetails';
import { useWodName } from './useWodName';

/**
 * The Program section of a CrossFit challenge: the days of the chosen week
 * (at first that of the WOD just published, else the current one, the first
 * before the start, the last once finished), each with its WODs or none, today
 * marked in the challenge's time zone. Its creators get the link to add a WOD
 * while a day is left for one (wodDays), and to change a WOD while it can
 * be, scored or not, as the server says (`editable`). An active participant
 * gets the link to enter their result of a WOD, or to change it, while its
 * week is open (wodResultsOpen). Without a program (hasProgram), nothing is sent.
 * The page above has loaded the challenge.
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
  const wodName = useWodName();
  const { timezone, current_week } = challenge;
  const upcoming = challenge.status === 'upcoming';
  const now = useNow();
  const today = localDate(now, timezone);
  const location = useLocation();
  const [chosen, setChosen] = useState(readProgramWeek(location.state));
  const wods = useWods(challenge.id);
  const weeks = programWeeks(challenge);
  const week =
    weeks.find(({ number }) => number === chosen) ??
    weeks.find(({ number }) => number === current_week) ??
    weeks.at(upcoming ? 0 : -1);

  if (wods.isPending) return <LoadingState />;
  // No longer a member: the same words, even after a first load.
  if (!week || (wods.error instanceof ApiError && wods.error.status === 404)) {
    return <EmptyState message={t('challengeProgram.notFound')} />;
  }
  if (!wods.data) return <ErrorState error={wods.error} onRetry={() => void wods.refetch()} />;

  const dates = challengePeriod(week.starts_at, week.ends_at, timezone, locale);
  const zone = otherTimeZoneName(timezone, deviceTimeZone(), locale);
  const creator = challenge.my_role === 'creator';
  const canAdd = creator && wodDays(challenge, now).length > 0;
  // Ranked once its week has started (the server's current week).
  const ranked = startedWeeks(challenge).some(({ number }) => number === week.number);
  const resultsOpen = wodResultsOpen(challenge, week, now);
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
      {/* Phone: floats at the bottom right while the program is on screen, and
          rests at its end, so it covers nothing below (design.md). */}
      {canAdd && (
        <Link
          to={`/challenges/${challenge.id}/program/new`}
          state={{ week: week.number }}
          className="inline-flex min-h-14 items-center gap-2 rounded-full bg-accent hover-accent px-6 py-2 text-button font-bold text-on-accent max-md:sticky max-md:bottom-[calc(5.5rem+env(safe-area-inset-bottom))] max-md:z-[1] max-md:order-last max-md:mt-4 max-md:self-end max-md:shadow-[0_6px_16px_rgba(22,24,29,.18)] md:mt-3 md:min-h-12 md:self-start"
        >
          <Plus aria-hidden="true" size={20} strokeWidth={2.5} className="flex-none" />
          {t('wodForm.heading')}
        </Link>
      )}
      {weeks.length > 1 && (
        <div className="max-md:order-first max-md:mb-3 md:mt-3">
          <WeekPicker
            weeks={weeks}
            // Before the start, every week is still to come.
            currentWeek={upcoming ? 0 : current_week}
            selected={week.number}
            onSelect={setChosen}
          />
        </div>
      )}
      <ol className="mt-4 flex flex-col gap-3">
        {weekDays(week, timezone).map((day) => {
          // A calendar day, read as it is written.
          const name = challengeStartDay(day, 'UTC', locale);
          // In the order the server gives: that of their creation.
          const dayWods = wods.data.filter((candidate) => candidate.day === day);
          const isToday = day === today;
          const pill = isToday && (
            <span className="ml-2 inline-block rounded-full bg-accent-soft px-2.5 py-1 text-xs font-semibold text-accent">
              {t('challengeProgram.today')}
            </span>
          );
          return dayWods.length > 0 ? (
            <li
              key={day}
              className={`rounded-card p-4 ${isToday ? 'border-2 border-accent' : 'border border-border'}`}
            >
              <h3 className="inline-block text-xs font-bold tracking-[0.6px] text-muted uppercase">
                {name}
              </h3>
              {pill}
              {dayWods.map((wod, index) => (
                <div
                  key={wod.id}
                  className={`flow-root ${index > 0 ? 'mt-4 border-t border-border pt-4' : ''}`}
                >
                  {creator && wod.editable && (
                    <Link
                      to={`/challenges/${challenge.id}/program/${wod.id}/edit`}
                      aria-label={t('challengeProgram.editLabel', { name: wodName(wod) })}
                      className="float-right ml-2 inline-flex h-11 items-center font-semibold text-accent underline underline-offset-4 hover-link"
                    >
                      {t('challengeProgram.edit')}
                    </Link>
                  )}
                  {/* Any WOD, a locked week's too: its content, not its day (Q-W). */}
                  {canAdd && (
                    <Link
                      to={`/challenges/${challenge.id}/program/new?from=${wod.id}`}
                      state={{ week: week.number }}
                      aria-label={t('challengeProgram.duplicateLabel', { name: wodName(wod) })}
                      className="float-right ml-2 inline-flex h-11 items-center font-semibold text-accent underline underline-offset-4 hover-link"
                    >
                      {t('challengeProgram.duplicate')}
                    </Link>
                  )}
                  <WodDetails wod={wod} level={4} />
                  {ranked && (
                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
                      {resultsOpen && (
                        <ResultLink challengeId={challenge.id} wod={wod} name={wodName(wod)} />
                      )}
                      <Link
                        to={`/challenges/${challenge.id}/program/${wod.id}/ranking`}
                        aria-label={t('challengeProgram.rankingLabel', { name: wodName(wod) })}
                        className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-full px-2 font-semibold text-accent hover-fill enabled-hover:text-ink"
                      >
                        {t('challengeProgram.ranking')}
                        <ChevronRight
                          aria-hidden="true"
                          size={20}
                          strokeWidth={2}
                          className="flex-none"
                        />
                      </Link>
                    </div>
                  )}
                </div>
              ))}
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

/** To the entry of the reader's result of a WOD, or to the activity that has it. */
function ResultLink({ challengeId, wod, name }: { challengeId: string; wod: WOD; name: string }) {
  const { t } = useTranslation();
  const activityId = wod.my_result_activity_id;
  const action = activityId ? 'editResult' : 'validate';
  return (
    <Link
      to={
        activityId
          ? `/activities/${activityId}/edit`
          : `/activities/new?from=${challengeId}&wod=${wod.id}`
      }
      aria-label={t(`challengeProgram.${action}Label`, { name })}
      className="inline-flex min-h-11 items-center rounded-full border-2 border-accent px-5 font-bold text-accent hover-fill enabled-hover:text-ink"
    >
      {t(`challengeProgram.${action}`)}
    </Link>
  );
}
