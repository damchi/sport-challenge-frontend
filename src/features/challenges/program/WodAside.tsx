import { useWatch, type Control } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { challengeStartDay } from '../../../domain/format/challengeDates';
import {
  partsRequest,
  shownFormat,
  startInterval,
  uncapped,
  type WodInput,
  type WodValues,
} from '../../../domain/schemas/wod';
import { CreationTip } from '../create/CreationAside';
import { WodDetails } from './WodDetails';

/**
 * Beside the form, from `lg`: the WOD as the program will show it, updated
 * while it is written, then what to know before publishing; for an admin,
 * who has none of the creators' locks, the loads only.
 */
export function WodAside({
  control,
  admin,
}: {
  control: Control<WodInput, unknown, WodValues>;
  admin: boolean;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? 'fr';
  const [day, title, description, coachNote, parts, intervalMinutes, intervalSeconds] = useWatch({
    control,
    name: [
      'day',
      'title',
      'description',
      'coach_note',
      'parts',
      'interval_minutes',
      'interval_seconds',
    ],
  });
  const [
    format,
    emomVariant,
    tabataVariant,
    durationMinutes,
    durationSeconds,
    capMinutes,
    capSeconds,
    maxUnit,
  ] = useWatch({
    control,
    name: [
      'format',
      'emom_variant',
      'tabata_variant',
      'duration_minutes',
      'duration_seconds',
      'cap_minutes',
      'cap_seconds',
      'max_unit',
    ],
  });
  const interval = startInterval({
    format,
    parts,
    interval_minutes: intervalMinutes,
    interval_seconds: intervalSeconds,
  });
  const typed = shownFormat(
    uncapped(
      {
        format,
        emom_variant: emomVariant,
        tabata_variant: tabataVariant,
        duration_minutes: durationMinutes,
        duration_seconds: durationSeconds,
        cap_minutes: capMinutes,
        cap_seconds: capSeconds,
        max_unit: maxUnit,
      },
      interval,
    ),
  );
  return (
    <aside className="hidden min-w-0 flex-[1_1_340px] flex-col gap-4 lg:flex">
      <section aria-labelledby="wod-preview-title">
        <h2
          id="wod-preview-title"
          className="text-sm font-bold tracking-[0.6px] text-muted uppercase"
        >
          {t('wodForm.preview')}
        </h2>
        <div className="mt-3 rounded-card border border-border bg-surface p-5">
          {/* A calendar day, read as it is written; a copy's, once chosen. */}
          {day !== '' && (
            <h3 className="text-xs font-bold tracking-[0.6px] text-muted uppercase">
              {challengeStartDay(day, 'UTC', locale)}
            </h3>
          )}
          <WodDetails
            wod={{
              ...typed,
              title: title.trim(),
              description: description.trim(),
              coach_note: coachNote.trim(),
              parts: partsRequest(parts, format),
              start_interval_seconds: interval,
            }}
            level={4}
          />
        </div>
      </section>
      <CreationTip>
        {(admin
          ? [t('wodForm.tips.loads')]
          : [t('wodForm.tips.visible'), t('wodForm.tips.locked'), t('wodForm.tips.loads')]
        ).join('\n\n')}
      </CreationTip>
    </aside>
  );
}
