import { useWatch, type Control } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { challengeStartDay } from '../../../domain/format/challengeDates';
import { shownFormat, type WodInput, type WodValues } from '../../../domain/schemas/wod';
import { CreationTip } from '../create/CreationAside';
import { WodDetails } from './WodDetails';
import type { ShownPart } from './WodParts';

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
  const [day, title, description, parts] = useWatch({
    control,
    name: ['day', 'title', 'description', 'parts'],
  });
  const [
    format,
    emomVariant,
    tabataVariant,
    durationMinutes,
    durationSeconds,
    capMinutes,
    capSeconds,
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
    ],
  });
  const typed = shownFormat({
    format,
    emom_variant: emomVariant,
    tabata_variant: tabataVariant,
    duration_minutes: durationMinutes,
    duration_seconds: durationSeconds,
    cap_minutes: capMinutes,
    cap_seconds: capSeconds,
  });
  // A part shows once it has a description.
  const shown = parts.map(shownPart).filter((part) => part.description !== '');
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
          {/* A calendar day, read as it is written. */}
          <h3 className="text-xs font-bold tracking-[0.6px] text-muted uppercase">
            {challengeStartDay(day, 'UTC', locale)}
          </h3>
          <WodDetails
            wod={{ ...typed, title: title.trim(), description: description.trim(), parts: shown }}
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

/** A part as it is written: its description, and its name, kind and coach note once given. */
function shownPart(part: WodInput['parts'][number], index: number): ShownPart {
  return {
    position: index + 1,
    description: part.description.trim(),
    name: part.name?.trim() || null,
    kind: part.kind ?? null,
    coach_note: part.coach_note?.trim() || null,
  };
}
