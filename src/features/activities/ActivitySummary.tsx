import { useWatch, type Control } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { activityStart } from '../../domain/format/challengeDates';
import { formatEnteredKm } from '../../domain/format/distance';
import { formatActivityDuration } from '../../domain/format/duration';
import {
  activityDraft,
  cleanSportLabel,
  type ActivityCreateInput,
  type ActivityCreateValues,
} from '../../domain/schemas/activity';
import { useSportName } from '../challenges/create/useSportName';
import { WodsSummary } from './WodsSummary';
import type { WodSource } from './wodSource';

/**
 * The entry so far, each line once it reads as a value: sport, start (in
 * `timeZone`), duration, distance (for a sport with km). No pace nor speed:
 * the API computes them once recorded (owner's decision of 2026-11-22).
 * A CrossFit session in a CrossFit challenge adds one attendance, then the
 * WODs chosen with their scores and until when they can change, read from
 * `wodSource`, and the reminder of one WOD a day; `forAdmin`, for the
 * account's session, says no deadline and speaks of its sessions and
 * challenges. Beside the form (from `lg`), it also says what happens next.
 */
export function ActivitySummary({
  control,
  timeZone,
  hasDistance,
  wodSource,
  forAdmin = false,
}: {
  control: Control<ActivityCreateInput, unknown, ActivityCreateValues>;
  timeZone: string;
  hasDistance: boolean;
  wodSource?: WodSource;
  forAdmin?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? 'fr';
  const sportName = useSportName();
  const input = useWatch({ control });
  const draft = activityDraft(
    {
      sport_code: input.sport_code ?? '',
      sport_label: input.sport_label ?? '',
      start_date: input.start_date ?? '',
      start_hour: input.start_hour ?? '',
      start_minute: input.start_minute ?? '',
      hours: input.hours ?? '',
      minutes: input.minutes ?? '',
      seconds: input.seconds ?? '',
      distance_km: input.distance_km ?? '',
      elevation_m: input.elevation_m ?? '',
    },
    timeZone,
  );
  const label = cleanSportLabel(input.sport_label ?? '');
  const sport =
    input.sport_code === 'other' && label !== ''
      ? label
      : input.sport_code
        ? sportName(input.sport_code)
        : undefined;
  // A WOD choice, even « Aucun WOD », is a CrossFit challenge it counts in.
  const counts = draft.start !== undefined && Object.keys(input.wod_choices ?? {}).length > 0;
  const choosesWod = counts && Object.values(input.wod_choices ?? {}).some(Boolean);
  const rows = [
    ...(sport ? [{ key: 'sport', value: sport }] : []),
    ...(draft.start ? [{ key: 'start', value: activityStart(draft.start, timeZone, locale) }] : []),
    ...(draft.durationSeconds !== undefined
      ? [{ key: 'duration', value: formatActivityDuration(draft.durationSeconds) }]
      : []),
    ...(hasDistance && draft.distanceMeters !== undefined
      ? [{ key: 'distance', value: formatEnteredKm(draft.distanceMeters / 1000, locale) }]
      : []),
    ...(counts ? [{ key: 'presence', value: t('activityForm.summary.presenceValue') }] : []),
  ] as const;

  return (
    <section
      aria-labelledby="activity-summary-title"
      className="rounded-card border border-border bg-surface p-5 lg:p-6"
    >
      <h2 id="activity-summary-title" className="font-display text-xl font-bold">
        {t('activityForm.summary.title')}
      </h2>
      {rows.length > 0 ? (
        <dl className="mt-3 border-t border-border">
          {rows.map(({ key, value }) => (
            <div
              key={key}
              className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border py-3"
            >
              <dt className="text-muted">{t(`activityForm.summary.${key}`)}</dt>
              <dd className="ml-auto text-right font-bold break-words tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-2 text-muted">{t('activityForm.summary.empty')}</p>
      )}
      {/* With a start, so after its rows. */}
      {counts && wodSource && draft.start && (
        <WodsSummary
          control={control}
          source={wodSource}
          start={draft.start}
          timeZone={timeZone}
          forAdmin={forAdmin}
        />
      )}
      {choosesWod ? (
        <p className="mt-4 text-muted">
          {t(forAdmin ? 'admin.activityForm.summary.wodNote' : 'activityForm.summary.wodNote')}
        </p>
      ) : (
        <p className="mt-4 hidden text-muted lg:block">
          {t(forAdmin ? 'admin.activityForm.summary.note' : 'activityForm.summary.note')}
        </p>
      )}
    </section>
  );
}
