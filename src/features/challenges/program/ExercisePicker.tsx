import { Plus, Search } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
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
import { fold } from '../../../domain/text';
import { ExerciseCreate } from './ExerciseCreate';

/** A base exercise, by its code, or one of the user's, by its name. */
export type PickedExercise = Exercise | MyExercise;

const SECTION = 'text-xs font-bold tracking-[0.6px] text-muted uppercase';

/**
 * The sheet « Ajouter des exercices » (Q-AB, Q-AC; design.md, maquettes
 * « Choisir les exercices »): the user's exercises, then the base ones, to
 * check, found by a search that sets case and accents aside. `onAdd` gets
 * those checked in the order they were; the parent then closes it. Closed,
 * it adds nothing, and opens again empty. « Créer un exercice », under the
 * search, shows the form to add one to the user's list in the same sheet
 * (SC-WEB-460); created, it comes back to the list, checked. `single`, one
 * is chosen, a radio each (a Max's, Q-AF).
 */
export function ExercisePicker({
  open,
  single = false,
  onClose,
  onAdd,
}: {
  open: boolean;
  single?: boolean;
  onClose: () => void;
  onAdd: (picked: PickedExercise[]) => void;
}) {
  const { t } = useTranslation();
  // The name the form opened with, while it shows.
  const [creating, setCreating] = useState<string>();
  return (
    <Sheet
      open={open}
      title={t(creating === undefined ? 'exercisePicker.title' : 'exerciseCreate.title')}
      onClose={() => {
        setCreating(undefined);
        onClose();
      }}
    >
      {open && (
        <PickerContent single={single} onAdd={onAdd} creating={creating} onCreating={setCreating} />
      )}
    </Sheet>
  );
}

/**
 * The sheet « Créer un exercice » alone (SC-WEB-461), from the choice of a
 * scaled version: `onCreated` gets the exercise once in the user's list;
 * closed, it creates nothing.
 */
export function ExerciseCreateSheet({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (exercise: MyExercise) => void;
}) {
  const { t } = useTranslation();
  return (
    <Sheet open={open} title={t('exerciseCreate.title')} onClose={onClose}>
      {open && <ExerciseCreate name="" onCreated={onCreated} />}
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

function PickerContent({
  single,
  onAdd,
  creating,
  onCreating,
}: {
  single: boolean;
  onAdd: (picked: PickedExercise[]) => void;
  creating: string | undefined;
  onCreating: (name: string | undefined) => void;
}) {
  const { t, i18n } = useTranslation();
  const base = useExercises();
  const mine = useMyExercises();
  const [query, setQuery] = useState('');
  // The keys checked, in the order they were.
  const [checked, setChecked] = useState<string[]>([]);
  const searchId = useId();
  const contentRef = useRef<HTMLDivElement>(null);
  // Back from the form: the exercise created, else the button that opened it.
  const focusTarget = useRef<string>(undefined);
  useEffect(() => {
    if (focusTarget.current === undefined) return;
    contentRef.current?.querySelector<HTMLElement>(focusTarget.current)?.focus();
    focusTarget.current = undefined;
  });

  if (creating !== undefined) {
    return (
      <ExerciseCreate
        name={creating}
        onBack={() => {
          focusTarget.current = '[data-create]';
          onCreating(undefined);
        }}
        onCreated={(exercise) => {
          const key = `mine:${exercise.id}`;
          setQuery('');
          setChecked((keys) => (single ? [key] : [...keys, key]));
          focusTarget.current = `input[value="${CSS.escape(key)}"]`;
          onCreating(undefined);
        }}
      />
    );
  }
  const typed = query.trim();

  const asks = (units: readonly string[], exercise: PickedExercise) =>
    [
      ...units.map((unit) => t(`exercisePicker.asks.${unit}`)),
      ...(exercise.takes_load ? [t('exercisePicker.asks.load')] : []),
      ...(exercise.takes_height ? [t('exercisePicker.asks.height')] : []),
    ].join(' · ');

  let lists;
  if (base.isPending || mine.isPending) {
    lists = <LoadingState />;
  } else if (!base.data || !mine.data) {
    // Only with nothing loaded: a failed refresh keeps the lists.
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
        single ? [key] : keys.includes(key) ? keys.filter((one) => one !== key) : [...keys, key],
      );
    const byKey = new Map([...own, ...all].map((choice) => [choice.key, choice.exercise]));
    const picked = checked.flatMap((key) => byKey.get(key) ?? []);
    lists = (
      <>
        {found(own).length + found(all).length === 0 ? (
          <p className="text-muted">{t('exercisePicker.noneFound')}</p>
        ) : (
          <>
            <ChoiceSection
              title={t('exercisePicker.mine')}
              choices={found(own)}
              empty={own.length === 0 ? t('exercisePicker.noneMine') : t('exercisePicker.noMatch')}
              checked={checked}
              onToggle={toggle}
              radio={single}
            />
            <ChoiceSection
              title={t('exercisePicker.all')}
              choices={found(all)}
              empty={t('exercisePicker.noMatch')}
              checked={checked}
              onToggle={toggle}
              radio={single}
            />
          </>
        )}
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
    <div ref={contentRef} className="flex flex-col gap-4">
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
      {/* Right under the search, in sight at the opening (SC-WEB-460). */}
      <button
        type="button"
        data-create
        onClick={() => onCreating(typed)}
        className="flex min-h-11 items-center gap-4 rounded-row border border-dashed border-accent bg-accent-soft px-4 py-3 text-left hover-fill"
      >
        <Plus aria-hidden="true" size={22} className="flex-none text-accent" />
        <span className="min-w-0">
          <span className="block font-bold text-accent [overflow-wrap:anywhere]">
            {typed === ''
              ? t('exerciseCreate.title')
              : t('exercisePicker.create.named', { name: typed })}
          </span>
          <span className="block text-sm text-muted">
            {t(typed === '' ? 'exercisePicker.create.hint' : 'exercisePicker.create.namedHint')}
          </span>
        </span>
      </button>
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
  radio,
}: {
  title: string;
  choices: Choice[];
  empty: string;
  checked: readonly string[];
  onToggle: (key: string) => void;
  radio: boolean;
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
                  type={radio ? 'radio' : 'checkbox'}
                  // One group across both sections.
                  name={radio ? 'exercise' : undefined}
                  value={choice.key}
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
