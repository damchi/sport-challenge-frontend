import { useWatch, type Control } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { challengeStartDay } from '../../../domain/format/challengeDates';
import { LOAD_UNITS, timeSeconds } from '../../../domain/schemas/wod';
import type { WodInput, WodValues } from '../../../domain/schemas/wod';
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
  // A part shows once it has a description or a score type.
  const shown = parts.map(shownPart).filter((part) => part.description !== '' || part.score_type);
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
            wod={{ title: title.trim(), description: description.trim(), parts: shown }}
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

/** A part as it is written: its cap and unit once valid, for their score type only. */
function shownPart(part: WodInput['parts'][number], index: number): ShownPart {
  const { score_type: scoreType } = part;
  return {
    position: index + 1,
    description: part.description.trim(),
    score_type: scoreType,
    time_cap_seconds:
      scoreType === 'time' ? (timeSeconds(part.cap_minutes, part.cap_seconds) ?? null) : null,
    load_unit:
      scoreType === 'load' ? (LOAD_UNITS.find((unit) => unit === part.load_unit) ?? null) : null,
  };
}
