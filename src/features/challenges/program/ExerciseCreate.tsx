import { zodResolver } from '@hookform/resolvers/zod';
import { ChevronLeft } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { ApiError, errorMessage } from '../../../api/errors';
import { useCreateMyExercise, type MyExercise } from '../../../api/hooks/useExercises';
import { Segmented } from '../../../components/Segmented';
import {
  EXERCISE_MEASURES,
  EXERCISE_UNITS,
  exerciseCreateSchema,
  type ExerciseCreate as ExerciseCreateRequest,
  type ExerciseCreateInput,
} from '../../../domain/schemas/exercise';
import { FieldError } from '../../../components/FieldError';
import { inputClass } from '../../../components/fields';

/**
 * The form « Créer un exercice » (Q-AC; design.md, maquette « Créer un
 * exercice »), in the sheet of exercises: its name, first the search typed,
 * its unit, and a load or a height it also asks. `onCreated` gets it once in
 * the user's list; « ‹ La liste », with `onBack`, goes back without creating.
 *
 * Not a <form>: the sheet sits in the WOD's, which a nested one would submit.
 */
export function ExerciseCreate({
  name,
  onCreated,
  onBack,
}: {
  name: string;
  onCreated: (exercise: MyExercise) => void;
  onBack?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const create = useCreateMyExercise();
  const [refusal, setRefusal] = useState<string>();
  // Sent once: Enter again while it is sent would create it twice (a render
  // later than the keys, `isPending` would let the second one through).
  const sending = useRef(false);
  const nameId = useId();
  const measureId = useId();
  const {
    register,
    control,
    setValue,
    setError,
    setFocus,
    handleSubmit,
    formState: { errors },
  } = useForm<ExerciseCreateInput, unknown, ExerciseCreateRequest>({
    resolver: zodResolver(exerciseCreateSchema),
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: { name, unit: 'reps', measure: 'none' },
  });
  const unit = useWatch({ control, name: 'unit' });
  useEffect(() => setFocus('name'), [setFocus]);

  const save = async (exercise: ExerciseCreateRequest) => {
    setRefusal(undefined);
    try {
      onCreated(await create.mutateAsync(exercise));
    } catch (error) {
      if (error instanceof ApiError && error.code === 'exercise_already_exists') {
        setError('name', { message: 'errors.exercise_already_exists' }, { shouldFocus: true });
        return;
      }
      const fields = error instanceof ApiError ? (error.params.fields ?? '').split(',') : [];
      if (fields.map((field) => field.trim()).includes('name')) {
        setError('name', { message: 'exerciseCreate.name.invalid' }, { shouldFocus: true });
        return;
      }
      const { key, values } =
        error instanceof ApiError
          ? errorMessage(error, (candidate) => i18n.exists(candidate))
          : { key: 'errors.unknown', values: {} };
      setRefusal(t(key, values));
    }
  };
  const submit = () => {
    if (sending.current) return;
    sending.current = true;
    void handleSubmit(save)().finally(() => {
      sending.current = false;
    });
  };

  const nameError = errors.name?.message;
  return (
    <div className="flex flex-col gap-5">
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="-ml-1 flex min-h-11 items-center gap-1 self-start font-semibold text-muted hover-ink"
        >
          <ChevronLeft aria-hidden="true" size={20} />
          {t('exerciseCreate.back')}
        </button>
      )}

      <div>
        <label htmlFor={nameId} className="font-semibold">
          {t('exerciseCreate.name.label')}
        </label>
        <input
          id={nameId}
          {...register('name')}
          autoComplete="off"
          aria-invalid={nameError ? true : undefined}
          aria-describedby={nameError ? `${nameId}-error` : undefined}
          // Enter creates it, never the WOD around the sheet.
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
            event.preventDefault();
            submit();
          }}
          className={`${inputClass} h-11 w-full`}
        />
        <FieldError id={`${nameId}-error`} message={nameError} />
      </div>

      <Segmented
        legend={t('exerciseCreate.unit')}
        options={EXERCISE_UNITS}
        selected={unit}
        onSelect={(chosen) => setValue('unit', chosen)}
        label={(option) => t(`exerciseCreate.units.${option}`)}
      />

      <fieldset>
        <legend className="text-sm font-semibold">
          {t('exerciseCreate.measure.label')}{' '}
          <span className="font-normal text-muted">{t('exerciseCreate.measure.optional')}</span>
        </legend>
        {EXERCISE_MEASURES.map((measure) => (
          <label
            key={measure}
            className="flex min-h-11 cursor-pointer items-center gap-3"
            htmlFor={`${measureId}-${measure}`}
          >
            <input
              id={`${measureId}-${measure}`}
              type="radio"
              value={measure}
              {...register('measure')}
              className="size-5 flex-none accent-accent"
            />
            {t(`exerciseCreate.measure.${measure}`)}
          </label>
        ))}
      </fieldset>

      <p className="text-sm text-muted">{t('exerciseCreate.hint')}</p>
      {refusal && (
        <p role="alert" className="font-semibold text-risk-fg">
          {refusal}
        </p>
      )}
      <button
        type="button"
        onClick={submit}
        disabled={create.isPending}
        aria-busy={create.isPending}
        className="h-13 w-full rounded-full bg-accent px-8 text-button font-bold text-on-accent hover-accent disabled:opacity-60"
      >
        {t(create.isPending ? 'exerciseCreate.submitting' : 'exerciseCreate.submit')}
      </button>
    </div>
  );
}
