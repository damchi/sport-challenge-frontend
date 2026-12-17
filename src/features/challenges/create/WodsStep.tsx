import { ChevronLeft } from 'lucide-react';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { addToDate, localDate } from '../../../domain/challengeWindow';
import type { CreationWod } from '../../../domain/challengeCreate';
import { challengeStartDay } from '../../../domain/format/challengeDates';
import type { ChallengeCreateInput } from '../../../domain/schemas/challenge';
import { wodInput } from '../../../domain/schemas/wod';
import { WodFormatLabel } from '../program/WodDetails';
import { WodForm } from '../program/WodForm';
import { useWodName } from '../program/useWodName';
import { WeekPicker } from '../program/WeekPicker';
import { windowPreview } from './windowPreview';

/** The days of the challenge being created, in order. */
function useChallengeDays() {
  const { control } = useFormContext<ChallengeCreateInput>();
  const [weeks, startDate] = useWatch({ control, name: ['weeks', 'start_date'] });
  return Array.from({ length: weeks * 7 }, (_, rank) => addToDate(startDate, { days: rank }));
}

/** A WOD's entry open: a new one on `week`, or the one at `index` changed or copied. */
export type WodEntry = { week: number } | { index: number; copy: boolean };

// An action on a WOD: a link's looks, 44 px high.
const ACTION =
  'inline-flex h-11 items-center font-semibold text-accent underline underline-offset-4 hover-link';

/**
 * The WODs of a CrossFit challenge being created, week by week (Q-AA), each
 * day's in the order added. The weeks are those chosen at the Dates step,
 * checked there. `onOpen` opens the entry of a WOD, a new one from
 * `addButton`; a WOD removed (`onRemove`) is said, the focus on `addButton`.
 */
export function WodsStep({
  now,
  wods,
  onOpen,
  onRemove,
  addButton,
}: {
  now: Date;
  wods: readonly CreationWod[];
  onOpen: (entry: WodEntry) => void;
  onRemove: (index: number) => void;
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
  // The last WOD removed, and how many were: each removal changes the text said.
  const [removed, setRemoved] = useState<{ name: string; count: number }>();
  const period = preview?.weeks[selected - 1];
  const firstRank = (selected - 1) * 7;
  const weekWods = wods
    .map((creation, index) => ({ ...creation, index }))
    .filter(({ rank }) => rank >= firstRank && rank < firstRank + 7);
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
                {dayWods.map(({ wod, index }) => {
                  const wodName = name({ ...wod, day });
                  return (
                    <li
                      key={index}
                      className="flex flex-col gap-x-4 rounded-card border border-border p-4 md:flex-row md:items-center"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-bold [overflow-wrap:anywhere]">{wodName}</p>
                        {/* Under a title, its type; under its type, the start of its description. */}
                        <p className="truncate text-sm text-muted">
                          {wod.title ? (
                            <WodFormatLabel format={wod.format} settings={wod} />
                          ) : (
                            wod.description
                          )}
                        </p>
                      </div>
                      <div className="flex gap-6 md:gap-4">
                        <button
                          type="button"
                          onClick={() => onOpen({ index, copy: false })}
                          aria-label={t('challengeProgram.editLabel', { name: wodName })}
                          className={ACTION}
                        >
                          {t('challengeProgram.edit')}
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpen({ index, copy: true })}
                          aria-label={t('challengeProgram.duplicateLabel', { name: wodName })}
                          className={ACTION}
                        >
                          {t('challengeProgram.duplicate')}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onRemove(index);
                            setRemoved({ name: wodName, count: (removed?.count ?? 0) + 1 });
                            addButton.current?.focus();
                          }}
                          aria-label={t('challengeCreate.wods.removeLabel', { name: wodName })}
                          className={ACTION}
                        >
                          {t('challengeCreate.wods.remove')}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })
      )}
      <button
        ref={addButton}
        type="button"
        onClick={() => onOpen({ week: selected })}
        className="mt-4 h-11 rounded-full border-2 border-accent px-6 font-bold text-accent hover-fill"
      >
        {t('challengeCreate.wods.add')}
      </button>
      <p role="status" className="sr-only">
        {removed &&
          t('challengeCreate.wods.removed', { name: removed.name }) +
            (removed.count % 2 ? '' : '\u00a0')}
      </p>
    </>
  );
}

/**
 * The entry of a WOD in place of the wizard (`entry` of `wods`): a new one on
 * the first day of its week offered, those of the challenge today or later in
 * its time zone; a change, filled; a copy, filled but its day. `onDone` goes
 * back to the step, with the WOD once saved.
 */
export function AddWod({
  now,
  entry,
  wods,
  onDone,
}: {
  now: Date;
  entry: WodEntry;
  wods: readonly CreationWod[];
  onDone: (saved?: CreationWod) => void;
}) {
  const { t } = useTranslation();
  const days = useChallengeDays();
  const { control } = useFormContext<ChallengeCreateInput>();
  const timeZone = useWatch({ control, name: 'timezone' });
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const source = 'index' in entry ? wods[entry.index] : undefined;
  const filled = source && wodInput({ ...source.wod, day: days[source.rank] ?? '' });
  const editing = 'index' in entry && !entry.copy;
  const submit = t(editing ? 'wodForm.save' : 'challengeCreate.wods.submit');
  return (
    <div className="mt-4 md:mt-6">
      <WodForm
        timeZone={timeZone}
        day={'week' in entry ? days[(entry.week - 1) * 7] : undefined}
        draft={filled && (editing ? filled : { ...filled, day: '' })}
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
              {t(editing ? 'wodForm.editHeading' : 'wodForm.heading')}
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
