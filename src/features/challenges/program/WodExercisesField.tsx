import {
  Fragment,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useController, useFormState, useWatch, type Control } from 'react-hook-form';
import { ArrowDown, ArrowUp, ChevronDown, Copy, Plus, Trash2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useExercises, useMyExercises } from '../../../api/hooks/useExercises';
import { isMaxReps, isScaledMaxReps, scaledExercise } from '../../../domain/wodExercises';
import {
  changingReps,
  NO_MEASURES,
  NO_SCALED_VALUES,
  ONE_SET,
  partsRequest,
  typedSets,
  type WodExerciseEntry,
  type WodScaledEntry,
  type WodInput,
  type WodPartEntry,
  type WodValues,
} from '../../../domain/schemas/wod';
import { FieldError } from '../create/FieldError';
import { inputClass } from '../create/fields';
import { ExerciseCreateSheet, ExercisePicker, type PickedExercise } from './ExercisePicker';
import { ExerciseText } from './WodExercises';
import { exerciseName } from './exerciseText';
import { setsFieldId } from './setsFieldId';

/**
 * A picked exercise as the form holds it: its code or its name, in its
 * default unit, nothing typed, asking for what its list says it takes.
 */
function wodExercise(picked: PickedExercise): WodExerciseEntry {
  const asks = { load: picked.takes_load, height: picked.takes_height };
  return 'code' in picked
    ? { code: picked.code, unit: picked.units[0] ?? 'reps', ...NO_MEASURES, asks }
    : { name: picked.name, unit: picked.unit, ...NO_MEASURES, asks };
}

// The values of an exercise, in the order of its card.
const MEASURES = ['quantity', 'load', 'height'] as const;
type Measure = (typeof MEASURES)[number];
const LOAD_UNITS = ['lbs', 'kg'] as const;
const HEIGHT_UNITS = ['in', 'cm'] as const;
// The choice of a scaled version that opens « Créer un exercice ».
const CREATE = 'create';
type ShownUnit =
  WodExerciseEntry['unit'] | (typeof LOAD_UNITS)[number] | (typeof HEIGHT_UNITS)[number];

/**
 * The exercises of a WOD (Q-AB, Q-AC; design.md, the WOD form): a numbered
 * card each, with its quantity for the men and the women (Q-AD) in a unit it
 * allows, and its load and height when it takes them (or already has them,
 * an exercise the lists do not know), removed by « Retirer »; and « + Ajouter
 * un exercice », which opens the sheet to pick them (ExercisePicker), added
 * at the end in the order checked, the same one as often as wanted. Of the
 * part `partIndex` (Q-AH), the first by default, the rest of which (its sets)
 * stays as it was. Its title folds a card to what it
 * holds, open when added, folded when read back; open, it moves up or down,
 * is duplicated after itself or removed. A Max's (Q-AF; maquette « Lundi
 * Max »): « Exercice », one chosen, a line with its name and « Retirer », its
 * reps with the sets (WodSeriesSettings). A refusal's focus goes to
 * `focusTarget` when given (a part among several), else to the parts' field.
 * `locked` once a result counts (Q-AI): read only, still folded and unfolded,
 * nothing added, moved nor removed; its values still sent.
 */
export function WodExercisesField({
  control,
  partIndex: shownPart = 0,
  error,
  focusTarget,
  locked = false,
}: {
  control: Control<WodInput, unknown, WodValues>;
  partIndex?: number;
  error?: string;
  locked?: boolean;
  focusTarget?: (target: { focus: () => void } | null) => void;
}) {
  const { t, i18n } = useTranslation();
  const { field } = useController({ control, name: 'parts' });
  const { errors } = useFormState({ control, name: 'parts' });
  const format = useWatch({ control, name: 'format' });
  // A Max's result is its load or its height: its exercise takes neither (Q-AD).
  const measured = format !== 'max';
  const unitText = (unit: ShownUnit) => t(`wodForm.units.${unit}`);
  const catalogue = useExercises();
  const mine = useMyExercises();
  const parts = field.value;
  // The value fields, by path, to focus the first refused.
  const inputs = useRef(new Map<string, HTMLInputElement>());
  const [picking, setPicking] = useState(false);
  // The exercise whose scaled version takes the one being created.
  const [creatingFor, setCreatingFor] = useState<{ partIndex: number; index: number }>();
  const addButton = useRef<HTMLButtonElement>(null);
  // The exercises open, by their number in the WOD.
  const [opened, setOpened] = useState<ReadonlySet<number>>(new Set());
  // The focus given once the change rendered: the first of these elements there.
  const focusNext = useRef<() => HTMLElement | null | undefined>(undefined);
  useEffect(() => {
    focusNext.current?.()?.focus();
    focusNext.current = undefined;
  });
  const focusFirst = (...ids: string[]) => {
    focusNext.current = () =>
      ids
        .map((id) => document.getElementById(id))
        .find((element) => element && !element.hasAttribute('disabled')) ?? addButton.current;
  };
  // The numbers of the exercises open once `number` is removed (-1) or copied (+1).
  const shifted = (number: number, by: 1 | -1) =>
    new Set(
      [...opened].flatMap((open) => {
        if (open < number) return [open];
        if (open === number) return by === 1 ? [open] : [];
        return [open + by];
      }),
    );
  const titleId = useId();
  const errorId = `${titleId}-error`;
  const hintId = `${titleId}-hint`;
  const lines = (parts[shownPart]?.exercises ?? []).map((exercise, index) => ({
    exercise,
    partIndex: shownPart,
    index,
  }));

  /**
   * The exercises a scaled version can be (Q-AE): « Le même », the user's
   * then the base ones allowing the exercise's unit, by name, the exercise
   * itself left out, and « Créer un exercice… » last; one read back the
   * lists no longer hold stays offered.
   */
  const scaledChoices = (exercise: WodExerciseEntry, scaled: WodScaledEntry) => {
    const byName = (choices: { value: string; label: string }[]) =>
      choices.sort((first, second) => first.label.localeCompare(second.label, i18n.language));
    const listed = [
      ...byName(
        (mine.data ?? [])
          .filter((created) => created.name !== exercise.name)
          .map((created) => ({ value: `name:${created.name}`, label: created.name })),
      ),
      ...byName(
        (catalogue.data ?? [])
          .filter(({ code, units }) => code !== exercise.code && units.includes(exercise.unit))
          .map(({ code }) => ({ value: `code:${code}`, label: exerciseName(t, { code }) })),
      ),
    ];
    const current = scaled.code ? `code:${scaled.code}` : scaled.name ? `name:${scaled.name}` : '';
    return [
      { value: '', label: t('wodForm.scaled.same') },
      ...(current && !listed.some(({ value }) => value === current)
        ? [{ value: current, label: exerciseName(t, scaled) }]
        : []),
      ...listed,
      { value: CREATE, label: t('wodForm.scaled.create') },
    ];
  };
  const close = () => {
    setPicking(false);
    addButton.current?.focus();
  };
  const add = (picked: PickedExercise[]) => {
    // A Max's « Choisir » goes once chosen: the focus on its « Retirer ».
    if (!measured) focusFirst(`${titleId}-${lines.length}-remove`);
    const added = picked.map(wodExercise);
    setOpened(new Set([...opened, ...added.map((_, offset) => lines.length + offset)]));
    field.onChange(
      parts.length === 0
        ? [{ ...ONE_SET, exercises: added }]
        : parts.map((part, partIndex) =>
            partIndex === shownPart ? { ...part, exercises: [...part.exercises, ...added] } : part,
          ),
    );
    setPicking(false);
    if (measured) addButton.current?.focus();
  };
  const change = (partIndex: number, index: number, changed: Partial<WodExerciseEntry>) =>
    field.onChange(
      parts.map((part, position): WodPartEntry =>
        position === partIndex
          ? {
              ...part,
              exercises: part.exercises.map((exercise, kept) =>
                kept === index ? { ...exercise, ...changed } : exercise,
              ),
            }
          : part,
      ),
    );
  // A refusal focuses the first value refused, the sets' above the
  // exercises (WodSeriesSettings), else the add button.
  const focusRefused = () => {
    const refusedSets = [
      `parts.${shownPart}.sets` as const,
      // Each set shown, typed or not (WodSeriesSettings).
      ...Array.from(
        { length: typedSets(parts[shownPart]?.sets ?? '') ?? 0 },
        (_, index) => `parts.${shownPart}.reps.${index}` as const,
      ),
      // A Max's reps, beside its sets.
      ...(measured ? [] : [`parts.${shownPart}.exercises.0.quantity.men` as const]),
    ].find((path) => control.getFieldState(path).invalid);
    if (refusedSets) {
      document.getElementById(setsFieldId(refusedSets))?.focus();
      return;
    }
    const first = openRefused();
    // A Max of several exercises has no « Choisir »: its first « Retirer ».
    focusNext.current = () =>
      first
        ? inputs.current.get(first)
        : (addButton.current ??
          document.getElementById(`${titleId}-0-remove`) ??
          // Locked, neither: its first card.
          document.getElementById(`${titleId}-0-title`));
  };
  // A folded exercise holding a refusal opens to show it; gives the first value refused.
  const openRefused = () => {
    const refusedPaths = lines.map(({ partIndex, index }) =>
      (['', 'scaled.'] as const)
        .flatMap((version) =>
          MEASURES.flatMap((measure) =>
            (['men', 'women'] as const).map(
              (who) => `parts.${partIndex}.exercises.${index}.${version}${measure}.${who}` as const,
            ),
          ),
        )
        .filter((path) => control.getFieldState(path).invalid),
    );
    const refusedNumbers = lines.flatMap((_, number) =>
      refusedPaths[number]?.length ? [number] : [],
    );
    if (refusedNumbers.length > 0) {
      setOpened((current) => new Set([...current, ...refusedNumbers]));
    }
    return refusedPaths.flat()[0];
  };
  // Each time a refusal comes, at the opening too (a WOD of a challenge being
  // created), without the focus.
  const refusedNow = errors.parts !== undefined;
  const openRefusedNow = useEffectEvent(openRefused);
  useEffect(() => {
    if (refusedNow) openRefusedNow();
  }, [refusedNow]);
  // Swaps the exercise `number` with its neighbour `by` away.
  const move = (number: number, by: 1 | -1) => {
    const from = lines[number];
    const to = lines[number + by];
    if (!from || !to) return;
    const at = (line: typeof from, partIndex: number, index: number) =>
      line.partIndex === partIndex && line.index === index;
    field.onChange(
      parts.map((part, partIndex): WodPartEntry => ({
        ...part,
        exercises: part.exercises.map((exercise, index) =>
          at(from, partIndex, index)
            ? to.exercise
            : at(to, partIndex, index)
              ? from.exercise
              : exercise,
        ),
      })),
    );
    const moved = number + by;
    if (opened.has(number) !== opened.has(moved)) {
      setOpened(
        new Set(
          [...opened].map((open) => (open === number ? moved : open === moved ? number : open)),
        ),
      );
    }
    // The focus follows it, on the other arrow once it reached an end.
    const [same, other] = by === -1 ? ['up', 'down'] : ['down', 'up'];
    focusFirst(`${titleId}-${moved}-${same}`, `${titleId}-${moved}-${other}`);
  };
  const duplicate = (number: number, partIndex: number, index: number) => {
    field.onChange(
      parts.map((part, position) =>
        position === partIndex
          ? {
              ...part,
              exercises: [
                ...part.exercises.slice(0, index + 1),
                ...part.exercises.slice(index, index + 1),
                ...part.exercises.slice(index + 1),
              ],
            }
          : part,
      ),
    );
    setOpened(shifted(number, 1).add(number + 1));
  };
  const remove = (number: number, partIndex: number, index: number) => {
    setOpened(shifted(number, -1));
    // On the next one, which takes its number, else the one before.
    focusFirst(`${titleId}-${number}-title`, `${titleId}-${number - 1}-title`);
    // A part left without exercises stays, with its sets (not sent without exercises).
    field.onChange(
      parts.map((part, position) =>
        position === partIndex
          ? { ...part, exercises: part.exercises.filter((_, kept) => kept !== index) }
          : part,
      ),
    );
  };
  // The four buttons of a card, one handler: closures held in an array
  // during render fail the React compiler's ref rule.
  const act = (
    action: 'up' | 'down' | 'duplicate' | 'remove',
    number: number,
    partIndex: number,
    index: number,
  ) => {
    if (action === 'up') move(number, -1);
    else if (action === 'down') move(number, 1);
    else if (action === 'duplicate') duplicate(number, partIndex, index);
    else remove(number, partIndex, index);
  };

  return (
    <div
      // The field's focus, a refusal's: on the first value refused, else « Ajouter ».
      ref={(element) => (focusTarget ?? field.ref)(element && { focus: focusRefused })}
      role="group"
      aria-labelledby={titleId}
      aria-describedby={error ? `${hintId} ${errorId}` : hintId}
    >
      <p id={titleId} className="font-semibold">
        {t(measured ? 'wodForm.exercises.label' : 'wodForm.exercises.maxLabel')}
      </p>
      <p id={hintId} className="mt-1 text-sm text-muted">
        {t(measured ? 'wodForm.exercises.hint' : 'wodForm.exercises.maxHint')}
        {locked && <span className="block">{t('wodForm.exercises.scored')}</span>}
      </p>
      {lines.length > 0 && (
        <ol className="mt-3 flex flex-col gap-3">
          {lines.map(({ exercise, partIndex, index }, number) => {
            const name = exerciseName(t, exercise);
            if (!measured) {
              return (
                <li
                  key={`${partIndex}-${index}`}
                  className="flex min-h-14 items-center gap-2 rounded-card border border-border bg-surface py-1 pr-1 pl-4"
                >
                  <span className="min-w-0 flex-1 font-bold [overflow-wrap:anywhere]">{name}</span>
                  {!locked && (
                    <button
                      id={`${titleId}-${number}-remove`}
                      type="button"
                      onClick={() => act('remove', number, partIndex, index)}
                      aria-label={t('wodForm.exercises.removeLabel', { number: number + 1, name })}
                      className="flex size-11 items-center justify-center rounded-full text-muted hover-fill"
                    >
                      <Trash2 aria-hidden="true" size={20} />
                    </button>
                  )}
                </li>
              );
            }
            const open = opened.has(number);
            const bodyId = `${titleId}-${number}-body`;
            const refused = errors.parts?.[partIndex]?.exercises?.[index];
            const listed = exercise.code
              ? catalogue.data?.find(({ code }) => code === exercise.code)
              : mine.data?.find((created) => created.name === exercise.name);
            const units = listed && 'units' in listed ? listed.units : [];
            const scaled = measured ? exercise.scaled : undefined;
            const rowId = (measure: Measure, inScaled: boolean) =>
              `${titleId}-${partIndex}-${index}-${inScaled ? 'scaled-' : ''}${measure}`;
            // One value for the men or the women ("idem" left empty), of the
            // exercise or, `inScaled`, of its scaled version ("idem": the exercise's).
            const valueField = (
              measure: Measure,
              label: string,
              who: 'men' | 'women',
              inScaled: boolean,
            ) => {
              const version = inScaled ? 'scaled.' : '';
              const path =
                `parts.${partIndex}.exercises.${index}.${version}${measure}.${who}` as const;
              const message = (inScaled ? refused?.scaled : refused)?.[measure]?.[who]?.message;
              const values = inScaled && scaled ? scaled[measure] : exercise[measure];
              return (
                <input
                  ref={(element) => {
                    if (element) inputs.current.set(path, element);
                    else inputs.current.delete(path);
                  }}
                  inputMode={measure === 'quantity' ? 'numeric' : 'decimal'}
                  autoComplete="off"
                  disabled={locked}
                  value={values[who]}
                  placeholder={inScaled || who === 'women' ? t('wodForm.quantity.same') : undefined}
                  onChange={(event) => {
                    const typed = { ...values, [who]: event.target.value };
                    change(
                      partIndex,
                      index,
                      inScaled && scaled
                        ? { scaled: { ...scaled, [measure]: typed } }
                        : { [measure]: typed },
                    );
                  }}
                  onBlur={field.onBlur}
                  aria-label={t(`wodForm.${inScaled ? 'scaled' : 'quantity'}.fieldLabel`, {
                    what: label,
                    who: t(`wodForm.quantity.${who}`),
                    name,
                  })}
                  aria-invalid={message ? true : undefined}
                  aria-describedby={message ? `${rowId(measure, inScaled)}-error` : undefined}
                  className={`${inputClass} mt-0! h-11 w-full min-w-0 px-1.5! placeholder:text-muted placeholder:italic`}
                />
              );
            };
            // A line of the card: its label, the men's and women's values,
            // its unit, and its refusal under it.
            const row = (measure: Measure, label: string, unit: ReactNode, inScaled = false) => {
              const rowRefused = (inScaled ? refused?.scaled : refused)?.[measure];
              return (
                <Fragment key={measure}>
                  <span className="text-sm font-semibold">{label}</span>
                  {valueField(measure, label, 'men', inScaled)}
                  {valueField(measure, label, 'women', inScaled)}
                  {unit}
                  <div className="col-span-4 empty:hidden">
                    <FieldError
                      id={`${rowId(measure, inScaled)}-error`}
                      message={rowRefused?.men?.message ?? rowRefused?.women?.message}
                    />
                  </div>
                </Fragment>
              );
            };
            // The unit of a line, a list when there is a choice.
            const unitChoice = <Unit extends ShownUnit>(
              measure: Measure,
              choices: readonly Unit[],
              chosen: Unit,
              choose: (unit: Unit) => void,
            ) =>
              choices.length > 1 ? (
                <select
                  value={chosen}
                  disabled={locked}
                  onChange={(event) => {
                    const unit = choices.find((value) => value === event.target.value);
                    if (unit) choose(unit);
                  }}
                  // Checked again then: a value typed may leave the new unit's bounds.
                  onBlur={field.onBlur}
                  aria-label={t(`wodForm.${measure}.unitLabel`, { name })}
                  className={`${inputClass} mt-0! h-11 w-15 px-2!`}
                >
                  {choices.map((unit) => (
                    <option key={unit} value={unit}>
                      {unitText(unit)}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-sm text-muted">{unitText(chosen)}</span>
              );
            // None when the reps change at each set (the part's reps_scheme).
            const quantityShown = !(parts[partIndex] && changingReps(format, parts[partIndex]));
            const loadShown = measured && (exercise.asks.load || (listed?.takes_load ?? false));
            const heightShown =
              measured && (exercise.asks.height || (listed?.takes_height ?? false));
            // The scaled version's lines follow its exercise: another one's,
            // else the exercise's; its values in the exercise's units.
            const scaledListed = scaled?.code
              ? catalogue.data?.find(({ code }) => code === scaled.code)
              : mine.data?.find((created) => created.name === scaled?.name);
            const replaced = scaled?.code !== undefined || scaled?.name !== undefined;
            const scaledAsks = (measure: 'load' | 'height', asked: boolean) =>
              scaled?.asks[measure] ||
              (replaced ? (scaledListed?.[`takes_${measure}`] ?? false) : asked);
            const fixedUnit = (unit: ShownUnit) => (
              <span className="text-sm text-muted">{unitText(unit)}</span>
            );
            const scaledRows = [
              quantityShown &&
                row(
                  'quantity',
                  t(`wodForm.quantity.label.${exercise.unit}`),
                  fixedUnit(exercise.unit),
                  true,
                ),
              scaledAsks('load', loadShown) &&
                row(
                  'load',
                  t('wodForm.load.label'),
                  // Its unit is the exercise's, chosen here when only it has a load.
                  loadShown
                    ? fixedUnit(exercise.load.unit)
                    : unitChoice('load', LOAD_UNITS, exercise.load.unit, (unit) =>
                        change(partIndex, index, { load: { ...exercise.load, unit } }),
                      ),
                  true,
                ),
              scaledAsks('height', heightShown) &&
                row(
                  'height',
                  t('wodForm.height.label'),
                  heightShown
                    ? fixedUnit(exercise.height.unit)
                    : unitChoice('height', HEIGHT_UNITS, exercise.height.unit, (unit) =>
                        change(partIndex, index, { height: { ...exercise.height, unit } }),
                      ),
                  true,
                ),
            ].filter(Boolean);
            const rows = [
              quantityShown &&
                row(
                  'quantity',
                  t(`wodForm.quantity.label.${exercise.unit}`),
                  unitChoice('quantity', units, exercise.unit, (unit) => {
                    // A base exercise of the scaled version that refuses the unit
                    // goes back to « Le même »: the server would refuse it.
                    const refusesUnit =
                      scaled?.code !== undefined &&
                      !catalogue.data
                        ?.find(({ code }) => code === scaled.code)
                        ?.units.includes(unit);
                    change(partIndex, index, {
                      unit,
                      ...(refusesUnit && {
                        scaled: hiddenEmptied(
                          { ...scaled, code: undefined },
                          { load: loadShown, height: heightShown },
                        ),
                      }),
                    });
                  }),
                ),
              loadShown &&
                row(
                  'load',
                  t('wodForm.load.label'),
                  unitChoice('load', LOAD_UNITS, exercise.load.unit, (unit) =>
                    change(partIndex, index, { load: { ...exercise.load, unit } }),
                  ),
                ),
              heightShown &&
                row(
                  'height',
                  t('wodForm.height.label'),
                  unitChoice('height', HEIGHT_UNITS, exercise.height.unit, (unit) =>
                    change(partIndex, index, { height: { ...exercise.height, unit } }),
                  ),
                ),
            ].filter(Boolean);
            return (
              <li
                key={`${partIndex}-${index}`}
                className="rounded-card border border-border bg-surface p-3 md:p-4"
              >
                <button
                  id={`${titleId}-${number}-title`}
                  type="button"
                  onClick={() =>
                    setOpened(
                      new Set(
                        open ? [...opened].filter((kept) => kept !== number) : [...opened, number],
                      ),
                    )
                  }
                  aria-expanded={open}
                  aria-controls={open ? bodyId : undefined}
                  className="flex min-h-11 w-full items-start gap-2 py-2.5 text-left"
                >
                  <span className="font-bold text-muted">{number + 1}.</span>{' '}
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                    {open ? (
                      <span className="font-bold">{name}</span>
                    ) : (
                      <FoldedExercise format={format} part={parts[partIndex]} index={index} />
                    )}
                  </span>
                  <ChevronDown
                    aria-hidden="true"
                    size={20}
                    className={`shrink-0 self-center text-muted ${open ? 'rotate-180' : ''}`}
                  />
                </button>
                {open && (
                  <div id={bodyId}>
                    {/* Label, men, women, unit: they hold in 360 px. */}
                    {rows.length > 0 && (
                      <div className="mt-2 grid grid-cols-[4.25rem_minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-x-1.5 gap-y-1">
                        <span />
                        {(['men', 'women'] as const).map((who) => (
                          <span
                            key={who}
                            aria-hidden="true"
                            className="text-xs font-bold tracking-[0.6px] text-muted uppercase"
                          >
                            {t(`wodForm.quantity.${who}`)}
                          </span>
                        ))}
                        <span />
                        {rows}
                      </div>
                    )}
                    {measured &&
                      (scaled ? (
                        <ScaledBox
                          name={name}
                          selectId={`${titleId}-${partIndex}-${index}-scaled`}
                          chosen={
                            scaled.code
                              ? `code:${scaled.code}`
                              : scaled.name
                                ? `name:${scaled.name}`
                                : ''
                          }
                          choices={scaledChoices(exercise, scaled)}
                          onChoose={(chosen) => {
                            if (chosen === CREATE) {
                              setCreatingFor({ partIndex, index });
                              return;
                            }
                            const [kind, value] = [chosen.slice(0, 5), chosen.slice(5)];
                            const code = kind === 'code:' ? value : undefined;
                            const name = kind === 'name:' ? value : undefined;
                            const listedNow = code
                              ? catalogue.data?.find((base) => base.code === code)
                              : mine.data?.find((created) => created.name === name);
                            const shown =
                              (code ?? name)
                                ? {
                                    load: listedNow?.takes_load ?? false,
                                    height: listedNow?.takes_height ?? false,
                                  }
                                : { load: loadShown, height: heightShown };
                            change(partIndex, index, {
                              scaled: hiddenEmptied({ ...scaled, code, name }, shown),
                            });
                          }}
                          onRemove={() => {
                            focusFirst(`${titleId}-${partIndex}-${index}-scaled-add`);
                            change(partIndex, index, { scaled: undefined });
                          }}
                          rows={scaledRows}
                          locked={locked}
                        />
                      ) : (
                        !locked && (
                          <button
                            id={`${titleId}-${partIndex}-${index}-scaled-add`}
                            type="button"
                            onClick={() => {
                              focusFirst(`${titleId}-${partIndex}-${index}-scaled`);
                              change(partIndex, index, { scaled: NO_SCALED_VALUES });
                            }}
                            className="mt-2 flex min-h-11 items-center gap-1 text-left font-semibold text-accent underline underline-offset-4 hover-link"
                          >
                            <Plus aria-hidden="true" size={18} />
                            {t('wodForm.scaled.add')}{' '}
                            <span className="sr-only">{t('wodForm.scaled.addFor', { name })}</span>
                          </button>
                        )
                      ))}
                    {!locked && (
                      <div className="mt-2 flex justify-end gap-1">
                        {(
                          [
                            ['up', ArrowUp, number === 0],
                            ['down', ArrowDown, number === lines.length - 1],
                            ['duplicate', Copy, false],
                            ['remove', Trash2, false],
                          ] as const
                        ).map(([action, Icon, disabled]) => (
                          <button
                            key={action}
                            id={`${titleId}-${number}-${action}`}
                            type="button"
                            onClick={() => act(action, number, partIndex, index)}
                            disabled={disabled}
                            aria-label={t(`wodForm.exercises.${action}Label`, {
                              number: number + 1,
                              name,
                            })}
                            className="flex size-11 items-center justify-center rounded-full text-muted hover-fill disabled:opacity-40"
                          >
                            <Icon aria-hidden="true" size={20} />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {/* A Max's one chosen, none to add. */}
      {!locked && (measured || lines.length === 0) && (
        <button
          ref={addButton}
          type="button"
          onClick={() => setPicking(true)}
          aria-describedby={error ? errorId : undefined}
          className="mt-3 h-11 rounded-full border border-border bg-surface px-5 font-bold hover-fill"
        >
          {t(measured ? 'wodForm.exercises.add' : 'wodForm.exercises.choose')}
        </button>
      )}
      <FieldError id={errorId} message={error} />
      <ExercisePicker open={picking} single={!measured} onClose={close} onAdd={add} />
      <ExerciseCreateSheet
        open={creatingFor !== undefined}
        onClose={() => setCreatingFor(undefined)}
        onCreated={(created) => {
          const scaledOf =
            creatingFor && parts[creatingFor.partIndex]?.exercises[creatingFor.index];
          if (creatingFor && scaledOf?.scaled) {
            change(creatingFor.partIndex, creatingFor.index, {
              scaled: hiddenEmptied(
                { ...scaledOf.scaled, code: undefined, name: created.name },
                { load: created.takes_load, height: created.takes_height },
              ),
            });
          }
          setCreatingFor(undefined);
        }}
      />
    </div>
  );
}

/**
 * A scaled version whose exercise changed: the load or the height its box no
 * longer shows (`shown`, what its exercise takes) is emptied, never sent unseen.
 */
function hiddenEmptied(
  scaled: WodScaledEntry,
  shown: { load: boolean; height: boolean },
): WodScaledEntry {
  const kept = (measure: 'load' | 'height') =>
    scaled.asks[measure] || shown[measure] ? scaled[measure] : { men: '', women: '' };
  return { ...scaled, load: kept('load'), height: kept('height') };
}

/**
 * The box of a scaled version (Q-AE; maquette « Mardi 100 back squats »):
 * its title and its cross, which removes it; « Exercice », `chosen` among
 * `choices`; then its `rows`, the exercise's own lines.
 */
function ScaledBox({
  name,
  selectId,
  chosen,
  choices,
  onChoose,
  onRemove,
  rows,
  locked,
}: {
  name: string;
  selectId: string;
  chosen: string;
  choices: { value: string; label: string }[];
  onChoose: (chosen: string) => void;
  onRemove: () => void;
  rows: ReactNode[];
  locked: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div className="mt-3 rounded-row bg-bg p-3">
      <div className="flex min-h-11 items-center justify-between gap-2">
        <p className="min-w-0 text-sm font-semibold">{t('wodForm.scaled.title')}</p>
        {!locked && (
          <button
            type="button"
            onClick={onRemove}
            aria-label={t('wodForm.scaled.removeLabel', { name })}
            className="flex size-11 items-center justify-center rounded-full text-muted hover-fill"
          >
            <X aria-hidden="true" size={20} />
          </button>
        )}
      </div>
      <div className="grid grid-cols-[4.25rem_minmax(0,1fr)] items-center gap-x-1.5">
        <label htmlFor={selectId} className="text-sm font-semibold">
          {t('wodForm.scaled.exercise')}
        </label>
        <select
          id={selectId}
          value={chosen}
          disabled={locked}
          onChange={(event) => onChoose(event.target.value)}
          aria-label={t('wodForm.scaled.exerciseLabel', { name })}
          className={`${inputClass} mt-0! h-11 w-full min-w-0`}
        >
          {choices.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>
      {rows.length > 0 && (
        <div className="mt-2 grid grid-cols-[4.25rem_minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-x-1.5 gap-y-1">
          <span />
          {(['men', 'women'] as const).map((who) => (
            <span
              key={who}
              aria-hidden="true"
              className="text-xs font-bold tracking-[0.6px] text-muted uppercase"
            >
              {t(`wodForm.quantity.${who}`)}
            </span>
          ))}
          <span />
          {rows}
        </div>
      )}
    </div>
  );
}

/**
 * A folded exercise, as the program will say it (« 60 Double unders ») and,
 * when it has one, its scaled version under it.
 */
function FoldedExercise({
  format,
  part,
  index,
}: {
  format: WodInput['format'];
  part: WodPartEntry | undefined;
  index: number;
}) {
  const { t } = useTranslation();
  const sent = part && partsRequest([part], format)[0];
  const exercise = sent?.exercises[index];
  if (!sent || !exercise) return null;
  const scaled = scaledExercise(exercise);
  return (
    <>
      <span className="block font-bold">
        <ExerciseText
          format={format}
          exercise={exercise}
          maxReps={isMaxReps(format, sent.exercises)}
        />
      </span>
      {scaled && (
        <span className="block text-sm text-muted">
          {t('wodForm.exercises.scaled')}{' '}
          <ExerciseText
            format={format}
            exercise={scaled}
            maxReps={isScaledMaxReps(format, sent.exercises, exercise)}
          />
        </span>
      )}
    </>
  );
}
