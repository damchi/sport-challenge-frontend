import { useState } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import type { ChallengeCreateInput } from '../../../domain/schemas/challenge';
import { WeekPicker } from '../program/WeekPicker';
import { windowPreview } from './windowPreview';

/**
 * The WODs of a CrossFit challenge being created, week by week (Q-AA): none
 * yet. The weeks are those chosen at the Dates step, checked there.
 */
export function WodsStep({ now }: { now: Date }) {
  const { t, i18n } = useTranslation();
  const { control } = useFormContext<ChallengeCreateInput>();
  const [weeks, startDate, timeZone] = useWatch({
    control,
    name: ['weeks', 'start_date', 'timezone'],
  });
  const preview = windowPreview(startDate, weeks, timeZone, now, i18n.resolvedLanguage ?? 'fr');
  // Back to the first week at each visit: the step is not kept when left.
  const [selected, setSelected] = useState(1);
  const period = preview?.weeks[selected - 1];
  return (
    <>
      <p className="mt-2 text-muted">{t('challengeCreate.wods.intro')}</p>
      {preview && (
        <div className="mt-6">
          <WeekPicker
            weeks={preview.weeks.map((_, index) => ({ number: index + 1 }))}
            currentWeek={null}
            selected={selected}
            onSelect={setSelected}
          />
        </div>
      )}
      {period && (
        <p className="mt-6 font-semibold">
          {t('challengeCreate.wods.week', { week: selected, ...period })}
        </p>
      )}
      <p className="mt-3 rounded-card border border-dashed border-border-dashed p-4 text-muted">
        {t('challengeCreate.wods.empty', { week: selected })}
      </p>
    </>
  );
}
