import { useEffect, useId, useRef, useState } from 'react';
import { useController, useWatch, type Control } from 'react-hook-form';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  ONE_SET,
  startInterval,
  takesParts,
  type WodInput,
  type WodPartEntry,
  type WodValues,
} from '../../../domain/schemas/wod';
import { WodExercisesField } from './WodExercisesField';
import { WodSeriesSettings } from './WodSeriesSettings';

// The parts a WOD holds at most (WODParts).
const MAX_PARTS = 10;

/**
 * The parts of a WOD (Q-AH; maquette « Créer un WOD en plusieurs parties »):
 * one, its exercises (its sets go with the format's settings), then for a For
 * Time or an AMRAP without a start interval « Ajouter une partie »; from 2, a
 * region each, « Partie 1 » with up, down and remove, its sets and its
 * exercises, an AMRAP's last repeating until the end, then the WOD's one
 * result. A new part goes last, an AMRAP's before its rounds; the focus goes to
 * the title of the part added or moved. Removing all but one goes back to one.
 * `locked` once a result counts (Q-AI): read only, nothing added, moved nor removed.
 */
export function WodPartsField({
  control,
  error,
  locked = false,
}: {
  control: Control<WodInput, unknown, WodValues>;
  error?: string;
  locked?: boolean;
}) {
  const { t } = useTranslation();
  const { field } = useController({ control, name: 'parts' });
  const [format, intervalMinutes, intervalSeconds] = useWatch({
    control,
    name: ['format', 'interval_minutes', 'interval_seconds'],
  });
  const parts = field.value;
  // A key per part, moved with it, so its cards stay open or folded; one the
  // form made (its first exercise) by its place.
  const [keys, setKeys] = useState<number[]>([]);
  const keysOf = (count: number) =>
    Array.from({ length: count }, (_, index) => keys[index] ?? -1 - index);
  const id = useId();
  const titleId = (index: number) => `${id}-${index}`;
  const exampleId = `${id}-example`;
  const addButton = useRef<HTMLButtonElement>(null);
  // Each part's exercises, which take a refusal's focus.
  const targets = useRef<({ focus: () => void } | null)[]>([]);
  // The focus given once the change rendered.
  const focusNext = useRef<() => HTMLElement | null>(undefined);
  useEffect(() => {
    focusNext.current?.()?.focus();
    focusNext.current = undefined;
  });
  const amrap = format === 'amrap';
  const several = takesParts(format) && parts.length >= 2;
  const interval = startInterval({
    format,
    parts,
    interval_minutes: intervalMinutes,
    interval_seconds: intervalSeconds,
  });

  // The parts once changed, in the order of `order` (their former places, -1
  // for a new one), the focus on the title of `focused`, else on « Ajouter ».
  const change = (changed: WodPartEntry[], order: number[], focused?: number) => {
    const former = keysOf(Math.max(parts.length, 1));
    const fresh = Math.max(0, ...former) + 1;
    setKeys(order.map((position) => former[position] ?? fresh));
    focusNext.current = () =>
      focused === undefined ? addButton.current : document.getElementById(titleId(focused));
    field.onChange(changed);
  };
  const add = () => {
    const kept = parts.length > 0 ? parts : [{ ...ONE_SET, exercises: [] }];
    const at = amrap ? kept.length - 1 : kept.length;
    const order = kept.map((_, position) => position);
    change(
      [...kept.slice(0, at), { ...ONE_SET, exercises: [] }, ...kept.slice(at)],
      [...order.slice(0, at), -1, ...order.slice(at)],
      at,
    );
  };
  const act = (action: 'up' | 'down' | 'remove', index: number) => {
    const order = parts.map((_, position) => position);
    if (action === 'remove') {
      const kept = order.filter((position) => position !== index);
      change(
        parts.filter((_, position) => position !== index),
        kept,
        kept.length >= 2 ? Math.min(index, kept.length - 1) : undefined,
      );
      return;
    }
    const other = index + (action === 'up' ? -1 : 1);
    const swapped = order.map((position) =>
      position === index ? other : position === other ? index : position,
    );
    change(
      swapped.flatMap((position) => parts[position] ?? []),
      swapped,
      other,
    );
  };

  const addLink = !locked &&
    takesParts(format) &&
    interval === null &&
    parts.length < MAX_PARTS && (
      <div>
        <button
          ref={addButton}
          type="button"
          onClick={add}
          aria-describedby={several || amrap ? undefined : exampleId}
          className="flex min-h-11 items-center gap-1 text-left font-semibold text-accent underline underline-offset-4 hover-link"
        >
          <Plus aria-hidden="true" size={18} />
          {t(amrap ? 'wodForm.parts.addBefore' : 'wodForm.parts.add')}
        </button>
        {!several && !amrap && (
          <p id={exampleId} className="text-sm text-muted">
            {t('wodForm.parts.example')}
          </p>
        )}
      </div>
    );

  if (!several) {
    return (
      <>
        <WodExercisesField control={control} error={error} locked={locked} />
        {addLink}
      </>
    );
  }
  return (
    <div
      // A refusal's focus: in the first part refused, else the last, which says
      // the error of the parts.
      ref={(element) =>
        field.ref(
          element && {
            focus: () => {
              const first = parts.findIndex(
                (_, index) => control.getFieldState(`parts.${index}`).invalid,
              );
              targets.current[first >= 0 ? first : parts.length - 1]?.focus();
            },
          },
        )
      }
      className="flex flex-col gap-6"
    >
      {keysOf(parts.length).map((key, index) => {
        const last = index === parts.length - 1;
        return (
          <section
            key={key}
            aria-labelledby={titleId(index)}
            className="flex flex-col gap-4 border-t border-border pt-6"
          >
            <div className="flex items-center gap-1">
              <h2 id={titleId(index)} tabIndex={-1} className="flex-1 text-lg font-bold">
                {t('wodForm.parts.title', { number: index + 1 })}
              </h2>
              {(locked
                ? []
                : ([
                    ['up', ArrowUp, index === 0],
                    ['down', ArrowDown, last],
                    ['remove', Trash2, false],
                  ] as const)
              ).map(([action, Icon, disabled]) => (
                <button
                  key={action}
                  type="button"
                  onClick={() => act(action, index)}
                  disabled={disabled}
                  aria-label={t(`wodForm.parts.${action}Label`, { number: index + 1 })}
                  className="flex size-11 items-center justify-center rounded-full text-muted hover-fill disabled:opacity-40"
                >
                  <Icon aria-hidden="true" size={20} />
                </button>
              ))}
            </div>
            {amrap && last ? (
              <p className="text-sm text-muted">{t('wodForm.parts.untilEnd')}</p>
            ) : (
              <WodSeriesSettings control={control} partIndex={index} locked={locked} />
            )}
            <WodExercisesField
              control={control}
              partIndex={index}
              locked={locked}
              error={last ? error : undefined}
              focusTarget={(target) => {
                targets.current[index] = target;
              }}
            />
          </section>
        );
      })}
      <div className="border-t border-border pt-6">
        {addLink}
        <p className="text-sm text-muted">
          {t(amrap ? 'wodForm.parts.resultAmrap' : 'wodForm.parts.resultForTime')}
        </p>
      </div>
    </div>
  );
}
