import { useTranslation } from 'react-i18next';
import { challengeStartDay } from '../../domain/format/challengeDates';
import { formatStopwatch } from '../../domain/format/duration';
import { WodFormatPill } from '../challenges/program/WodDetails';
import { useWodName } from '../challenges/program/useWodName';
import { spokenDuration, wodResultValue, type WodResult } from './wodResultValue';

/**
 * The result of a typed WOD of an activity: the WOD's title and its day, or
 * its name alone without a title (« AMRAP 15 min du mardi 1 déc. »), its
 * format, then the value and Rx or Scaled, and the time of each set under
 * them, « – » for a set not finished (Q-AG). With `challengeTitle`, the title of the
 * WOD's challenge follows its own; its heading is of `level` (4 under the
 * sport's heading of a row).
 */
export function WodResultBox({
  result,
  challengeTitle,
  level = 3,
}: {
  result: WodResult;
  challengeTitle?: string;
  level?: 3 | 4;
}) {
  const { t, i18n } = useTranslation();
  const wodName = useWodName();
  const locale = i18n.resolvedLanguage ?? 'fr';
  // A calendar day, read as it is written.
  const day = challengeStartDay(result.day, 'UTC', locale);
  const { written, spoken } = wodResultValue(result, t);
  const Heading = level === 4 ? 'h4' : 'h3';
  return (
    <div className="mt-3 rounded-card bg-bg px-4 py-3 text-sm md:max-w-lg">
      <Heading className="font-bold [overflow-wrap:anywhere]">
        {wodName({ ...result, title: result.wod_title })}
        {challengeTitle && <span className="font-normal text-muted"> · {challengeTitle}</span>}
      </Heading>
      {result.wod_title !== null && <p className="text-muted first-letter:uppercase">{day}</p>}
      <WodFormatPill format={result.format} settings={result} />
      <p className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        {/* The written value, hidden when a phrase reads it out instead. */}
        <span
          aria-hidden={spoken !== undefined || undefined}
          className="text-base font-semibold tabular-nums"
        >
          {written}
        </span>
        {spoken !== undefined && <span className="sr-only">{spoken}</span>}
        {result.rx !== null && <RxBadge rx={result.rx} />}
      </p>
      {result.set_times && result.set_times.length > 0 && <SetTimes times={result.set_times} />}
    </div>
  );
}

/** « 2:02 · 2:26 · – », each set read out: « Série 3 pas finie ». */
export function SetTimes({ times }: { times: readonly (number | null)[] }) {
  const { t } = useTranslation();
  return (
    <>
      <p aria-hidden="true" className="mt-1 text-muted tabular-nums">
        {times.map((time) => (time === null ? '–' : formatStopwatch(time))).join(' · ')}
      </p>
      <ol className="sr-only">
        {times.map((time, index) => (
          // A set has no id of its own: its place in the WOD.
          <li key={index}>
            {time === null
              ? t('wodResult.value.setNotFinished', { number: index + 1 })
              : t('wodResult.value.setTime', { number: index + 1, time: spokenDuration(time, t) })}
          </li>
        ))}
      </ol>
    </>
  );
}

/** Rx (as prescribed), filled, or Scaled, outlined. */
export function RxBadge({ rx }: { rx: boolean }) {
  const { t } = useTranslation();
  return (
    <span
      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${rx ? 'bg-segment' : 'border border-muted'}`}
    >
      {t(rx ? 'wodScores.rx' : 'wodScores.scaled')}
    </span>
  );
}
