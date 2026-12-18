import { Search } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  useExercises,
  useMyExercises,
  type Exercise,
  type MyExercise,
} from '../../../api/hooks/useExercises';
import { Sheet } from '../../../components/Sheet';
import { ErrorState } from '../../../components/states/ErrorState';
import { LoadingState } from '../../../components/states/LoadingState';
import { fold } from '../../../domain/timeZones';

/** A base exercise, by its code, or one of the user's, by its name. */
export type PickedExercise = Exercise | MyExercise;

const SECTION = 'text-xs font-bold tracking-[0.6px] text-muted uppercase';

/**
 * The sheet « Ajouter des exercices » (Q-AB, Q-AC; design.md, maquettes
 * « Choisir les exercices »): the user's exercises, then the base ones, to
 * check, found by a search that sets case and accents aside. `onAdd` gets
 * those checked in the order they were; the parent then closes it. Closed,
 * it adds nothing, and opens again empty.
 */
export function ExercisePicker({
  open,
  onClose,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  onAdd: (picked: PickedExercise[]) => void;
}) {
  const { t } = useTranslation();
  return (
    <Sheet open={open} title={t('exercisePicker.title')} onClose={onClose}>
      {open && <PickerContent onAdd={onAdd} />}
    </Sheet>
  );
}

/** An exercise as listed: its key in the choice, its name and what it asks. */
interface Choice {
  key: string;
  name: string;
  asks: string;
  exercise: PickedExercise;
}

function PickerContent({ onAdd }: { onAdd: (picked: PickedExercise[]) => void }) {
  const { t, i18n } = useTranslation();
  const base = useExercises();
  const mine = useMyExercises();
  const [query, setQuery] = useState('');
  // The keys checked, in the order they were.
  const [checked, setChecked] = useState<string[]>([]);
  const searchId = useId();

  const asks = (units: readonly string[], exercise: PickedExercise) =>
    [
      ...units.map((unit) => t(`exercisePicker.asks.${unit}`)),
      ...(exercise.takes_load ? [t('exercisePicker.asks.load')] : []),
      ...(exercise.takes_height ? [t('exercisePicker.asks.height')] : []),
    ].join(' · ');

  let lists;
  if (base.isPending || mine.isPending) {
    lists = <LoadingState />;
  } else if (base.isError || mine.isError) {
    lists = (
      <ErrorState
        error={base.error ?? mine.error}
        onRetry={() => {
          if (base.isError) void base.refetch();
          if (mine.isError) void mine.refetch();
        }}
      />
    );
  } else {
    const own: Choice[] = mine.data.map((exercise) => ({
      key: `mine:${exercise.id}`,
      name: exercise.name,
      asks: asks([exercise.unit], exercise),
      exercise,
    }));
    const all: Choice[] = base.data
      .map((exercise) => ({
        key: `base:${exercise.code}`,
        // A code newer than this app keeps its code rather than a raw key.
        name: t(`exercises.${exercise.code}`, { defaultValue: exercise.code }),
        asks: asks(exercise.units, exercise),
        exercise,
      }))
      .sort((first, second) => first.name.localeCompare(second.name, i18n.resolvedLanguage));
    const found = (choices: Choice[]) =>
      choices.filter((choice) => fold(choice.name).includes(fold(query)));
    const toggle = (key: string) =>
      setChecked((keys) =>
        keys.includes(key) ? keys.filter((one) => one !== key) : [...keys, key],
      );
    const byKey = new Map([...own, ...all].map((choice) => [choice.key, choice.exercise]));
    const picked = checked.flatMap((key) => byKey.get(key) ?? []);
    lists = (
      <>
        <ChoiceSection
          title={t('exercisePicker.mine')}
          choices={found(own)}
          empty={own.length === 0 ? t('exercisePicker.noneMine') : t('exercisePicker.noMatch')}
          checked={checked}
          onToggle={toggle}
        />
        <ChoiceSection
          title={t('exercisePicker.all')}
          choices={found(all)}
          empty={t('exercisePicker.noMatch')}
          checked={checked}
          onToggle={toggle}
        />
        {/* Always in sight, at the bottom of the sheet. */}
        <div className="sticky bottom-0 -mx-5 mt-4 border-t border-border bg-surface px-5 pt-4 pb-[env(safe-area-inset-bottom)] md:-mx-6 md:px-6">
          <button
            type="button"
            disabled={picked.length === 0}
            onClick={() => onAdd(picked)}
            className="h-13 w-full rounded-full bg-accent px-8 text-button font-bold text-on-accent hover-accent disabled:opacity-60"
          >
            {t('exercisePicker.add', { count: Math.max(picked.length, 1) })}
          </button>
        </div>
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="relative">
        <label htmlFor={searchId} className="sr-only">
          {t('exercisePicker.search')}
        </label>
        <Search
          aria-hidden="true"
          size={18}
          className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted"
        />
        <input
          id={searchId}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          autoComplete="off"
          placeholder={t('exercisePicker.search')}
          className="h-11 w-full rounded-row border border-border bg-surface pr-4 pl-11"
        />
      </div>
      {lists}
    </div>
  );
}

/** A section of exercises to check, or a sentence when it has none. */
function ChoiceSection({
  title,
  choices,
  empty,
  checked,
  onToggle,
}: {
  title: string;
  choices: Choice[];
  empty: string;
  checked: readonly string[];
  onToggle: (key: string) => void;
}) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId}>
      <h3 id={titleId} className={SECTION}>
        {title}
      </h3>
      {choices.length === 0 ? (
        <p className="mt-2 text-sm text-muted">{empty}</p>
      ) : (
        <ul className="mt-1">
          {choices.map((choice) => (
            <li key={choice.key} className="border-b border-border last:border-0">
              <label className="flex min-h-11 cursor-pointer items-center gap-3 py-3">
                <input
                  type="checkbox"
                  checked={checked.includes(choice.key)}
                  onChange={() => onToggle(choice.key)}
                  aria-labelledby={`${titleId}-${choice.key}-name`}
                  aria-describedby={`${titleId}-${choice.key}-asks`}
                  className="size-5 flex-none accent-accent"
                />
                <span
                  id={`${titleId}-${choice.key}-name`}
                  className="min-w-0 flex-1 font-bold [overflow-wrap:anywhere]"
                >
                  {choice.name}
                </span>
                {/* What it asks, read after its name. */}
                <span id={`${titleId}-${choice.key}-asks`} className="text-sm text-muted">
                  {choice.asks}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
