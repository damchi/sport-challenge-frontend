import { ChevronLeft } from 'lucide-react';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { addToDate, localDate } from '../../../domain/challengeWindow';
import { challengeStartDay } from '../../../domain/format/challengeDates';
import type { ChallengeCreateInput } from '../../../domain/schemas/challenge';
import type { WodValues } from '../../../domain/schemas/wod';
import { WodFormatLabel } from '../program/WodDetails';
import { WodForm } from '../program/WodForm';
import { useWodName } from '../program/useWodName';
import { WeekPicker } from '../program/WeekPicker';
import { windowPreview } from './windowPreview';

/**
 * A WOD added while creating: the rank of its day in the challenge (0, its
 * first day), not its date, so it follows a change of dates (SC-WEB-450).
 */
export interface CreationWod {
  rank: number;
  wod: Omit<WodValues, 'day'>;
}

/** The days of the challenge being created, in order. */
function useChallengeDays() {
  const { control } = useFormContext<ChallengeCreateInput>();
  const [weeks, startDate] = useWatch({ control, name: ['weeks', 'start_date'] });
  return Array.from({ length: weeks * 7 }, (_, rank) => addToDate(startDate, { days: rank }));
}

/**
 * The WODs of a CrossFit challenge being created, week by week (Q-AA), each
 * day's in the order added. The weeks are those chosen at the Dates step,
 * checked there. `onAdd` opens the entry of a WOD on the chosen week, from `addButton`.
 */
export function WodsStep({
  now,
  wods,
  onAdd,
  addButton,
}: {
  now: Date;
  wods: readonly CreationWod[];
  onAdd: (week: number) => void;
  addButton: RefObject<HTMLButtonElement | null>;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? 'fr';
  const name = useWodName();
  const days = useChallengeDays();
  const { control } = useFormContext<ChallengeCreateInput>();
  const [weeks, startDate, timeZone] = useWatch({
    control,
    name: ['weeks', 'start_date', 'timezone'],
  });
  const preview = windowPreview(startDate, weeks, timeZone, now, locale);
  // Kept while a WOD is entered (the step stays, hidden); the first week at each visit.
  const [selected, setSelected] = useState(1);
  const period = preview?.weeks[selected - 1];
  const firstRank = (selected - 1) * 7;
  const weekWods = wods.filter(({ rank }) => rank >= firstRank && rank < firstRank + 7);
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
        <p className="mt-6 flex flex-wrap justify-between gap-x-4 font-semibold">
          {t('challengeCreate.wods.week', { week: selected, ...period })}
          <span className="font-normal text-muted">
            {t('challengeCreate.wods.count', { count: weekWods.length })}
          </span>
        </p>
      )}
      {weekWods.length === 0 ? (
        <p className="mt-3 rounded-card border border-dashed border-border-dashed p-4 text-muted">
          {t('challengeCreate.wods.empty', { week: selected })}
        </p>
      ) : (
        days.slice(firstRank, firstRank + 7).map((day, index) => {
          const dayWods = weekWods.filter(({ rank }) => rank === firstRank + index);
          if (dayWods.length === 0) return null;
          return (
            <section key={day} className="mt-4">
              <h3 className="font-semibold first-letter:uppercase">
                {challengeStartDay(day, 'UTC', locale)}
              </h3>
              <ul className="mt-2 flex flex-col gap-2">
                {dayWods.map(({ wod }, position) => (
                  <li key={position} className="rounded-card border border-border p-4">
                    <p className="font-bold [overflow-wrap:anywhere]">{name({ ...wod, day })}</p>
                    {/* Under a title, its type; under its type, the start of its description. */}
                    <p className="truncate text-sm text-muted">
                      {wod.title ? (
                        <WodFormatLabel format={wod.format} settings={wod} />
                      ) : (
                        wod.description
                      )}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}
      <button
        ref={addButton}
        type="button"
        onClick={() => onAdd(selected)}
        className="mt-4 h-11 rounded-full border-2 border-accent px-6 font-bold text-accent hover-fill"
      >
        {t('challengeCreate.wods.add')}
      </button>
    </>
  );
}

/**
 * The entry of a WOD in place of the wizard, on the first day of `week`
 * offered: those of the challenge, today or later in its time zone. `onDone`
 * goes back to the step, with the WOD once added.
 */
export function AddWod({
  now,
  week,
  onDone,
}: {
  now: Date;
  week: number;
  onDone: (added?: CreationWod) => void;
}) {
  const { t } = useTranslation();
  const days = useChallengeDays();
  const { control } = useFormContext<ChallengeCreateInput>();
  const timeZone = useWatch({ control, name: 'timezone' });
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const submit = t('challengeCreate.wods.submit');
  return (
    <div className="mt-4 md:mt-6">
      <WodForm
        timeZone={timeZone}
        day={days[(week - 1) * 7]}
        offeredDays={() => days.filter((day) => day >= localDate(now, timeZone))}
        save={() => Promise.resolve()}
        onSaved={({ day, ...wod }) => onDone({ rank: days.indexOf(day), wod })}
        onCancel={() => onDone()}
        header={(cancel) => (
          <>
            <button
              type="button"
              onClick={cancel}
              className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-full px-2 font-semibold text-muted hover-fill"
            >
              <ChevronLeft aria-hidden="true" size={22} strokeWidth={2} />
              {t('challengeCreate.wods.back')}
            </button>
            <h2
              ref={heading}
              tabIndex={-1}
              className="mt-2 mb-6 font-display text-2xl font-bold md:text-xl"
            >
              {t('wodForm.heading')}
            </h2>
          </>
        )}
        submit={{ label: submit, busy: submit }}
        // The challenge being created is an entry started: leaving the page asks.
        started
      />
    </div>
  );
}
