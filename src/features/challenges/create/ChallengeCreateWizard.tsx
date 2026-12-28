import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { FormProvider, useForm, useWatch, type FieldErrors, type FieldPath } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { ApiError, errorMessage } from '../../../api/errors';
import { useCreateChallenge } from '../../../api/hooks/useChallenges';
import { useSports } from '../../../api/hooks/useSports';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { Wizard } from '../../../components/Wizard';
import {
  challengeCreateRequest,
  changedCreationWods,
  type CreationWod,
  CROSSFIT,
  DEFAULT_MIN_SESSION_MINUTES,
  DEFAULT_REFERENCE_SPORT,
  ELIMINATION_FIRST_WEEK_MINIMUM_METERS,
  formFieldOf,
  refusedWodFields,
  wodOutOfChallenge,
} from '../../../domain/challengeCreate';
import { localDate } from '../../../domain/challengeWindow';
import { formatList } from '../../../domain/format/list';
import {
  challengeCreateSchema,
  type ChallengeCreateInput,
  type ChallengeCreateValues,
} from '../../../domain/schemas/challenge';
import { defaultTimeZone, supportedTimeZones } from '../../../domain/timeZones';
import { CategoriesStep } from './CategoriesStep';
import { CreationPreview, CreationTip } from './CreationAside';
import { DurationStep } from './DurationStep';
import { InfoStep } from './InfoStep';
import { RecapStep } from './RecapStep';
import { useLeaveWarning } from './useLeaveWarning';
import { AddWod, WodsStep, type WodEntry } from './WodsStep';
import { HOME_PATH } from '../../../lib/paths';

const DATES_STEP = 1;
// The WODs' step, a CrossFit challenge's: the fourth, after the categories.
const WODS_STEP = 3;

// Fields checked before leaving each step, in step order; the recap sends the
// whole form, checked once more.
const STEP_FIELDS = [
  ['title', 'description', 'visibility', 'members_can_invite'],
  ['weeks', 'start_date', 'timezone'],
  [
    'reference_sport',
    'cumulative_distance',
    'elimination',
    'elimination_step_km',
    'points',
    'points_criteria',
    'points_podium',
    'points_min_session_minutes',
    'cumulative_elevation',
  ],
] as const;

// Translation key of the label of each field, for the refused ones.
const FIELD_LABELS: Record<string, string> = {
  title: 'challengeCreate.fields.title.label',
  description: 'challengeCreate.recap.description',
  visibility: 'challengeCreate.fields.visibility.label',
  members_can_invite: 'challengeCreate.recap.invitations',
  weeks: 'challengeCreate.fields.weeks.label',
  start_date: 'challengeCreate.fields.startDate.label',
  timezone: 'challengeCreate.fields.timezone.label',
  reference_sport: 'challengeCreate.fields.referenceSport.label',
  elimination_step_km: 'challengeCreate.fields.eliminationStep.label',
  points_criteria: 'challengeCreate.fields.pointsCriteria.label',
  points_podium: 'challengeCreate.fields.pointsPodium.label',
  points_min_session_minutes: 'challengeCreate.fields.minSession.label',
  cumulative_elevation: 'challengeCreate.categories.elevation.name',
  cumulative_distance: 'challengeCreate.categories.distance.name',
  elimination: 'challengeDetail.categories.eliminationGeneric',
};

/**
 * Challenge creation in steps, over one form: a step keeps its input when
 * the user goes back, and leaving with unsent input asks first. The time
 * zone starts as the device's (Montréal's if it gives none valid), always
 * offered by the picker. The recap sends it; once created,
 * the challenge's page opens. Tests give `now`, the offered time zones and
 * the device's.
 */
export function ChallengeCreateWizard({
  now: givenNow,
  timeZones: givenTimeZones,
  deviceZone,
}: {
  now?: Date;
  timeZones?: readonly string[];
  deviceZone?: string;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? 'fr';
  const navigate = useNavigate();
  const sports = useSports();
  const createChallenge = useCreateChallenge();
  const [createdId, setCreatedId] = useState<string>();
  const [submitError, setSubmitError] = useState<string>();
  const [wods, setWods] = useState<CreationWod[]>([]);
  // The WOD being entered, in place of the wizard.
  const [entry, setEntry] = useState<WodEntry>();
  // The add button, or at the bound the text in its place.
  const addButton = useRef<HTMLElement>(null);
  const outHeading = useRef<HTMLHeadingElement>(null);
  // Create was pressed with WODs out of the challenge.
  const [outRefused, setOutRefused] = useState(false);
  // Back from a WOD's entry, to the add button: a WOD changed may have moved.
  useEffect(() => {
    if (entry === undefined) addButton.current?.focus();
  }, [entry]);
  // Next was pressed before the sports could be shown.
  const [sportsWaiting, setSportsWaiting] = useState(false);
  // Set at once, unlike the mutation's state: a second click in the same
  // instant sends nothing.
  const sending = useRef(false);
  // "Today" is the page's opening day: the server checks the date again.
  const [now] = useState(() => givenNow ?? new Date());
  // Read again at each step and WOD entry: a WOD's day passes at midnight.
  const [checkedAt, setCheckedAt] = useState(now);
  const [timeZone] = useState(() => defaultTimeZone(deviceZone));
  // Read once: the picker's labels cost one Intl format per zone.
  const [timeZones] = useState(() => givenTimeZones ?? supportedTimeZones([timeZone]));
  const form = useForm<ChallengeCreateInput, unknown, ChallengeCreateValues>({
    resolver: zodResolver(challengeCreateSchema(now)),
    // Checked once the field is left, then at each keystroke.
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: {
      title: '',
      description: '',
      // On unless the creator says otherwise (decision of 2026-11-22).
      members_can_invite: true,
      start_date: '',
      timezone: timeZone,
      reference_sport: DEFAULT_REFERENCE_SPORT,
      // Added at will: the cumulative time alone until then.
      cumulative_distance: false,
      elimination: false,
      points: false,
      points_criteria: [],
      points_min_session_minutes: DEFAULT_MIN_SESSION_MINUTES,
      cumulative_elevation: false,
    },
  });
  const crossfit = useWatch({ control: form.control, name: 'reference_sport' }) === CROSSFIT;
  const hasOutWods = (at: Date) => {
    const { start_date: startDate, weeks, timezone } = form.getValues();
    const today = localDate(at, timezone);
    return wods.some((wod) => wodOutOfChallenge(wod, startDate, weeks, today));
  };
  // Not `isDirty`: under StrictMode the double mount sets it for the radios
  // without a default (null against undefined); the changed fields are exact.
  // Once created, nothing is left to lose. A WOD's entry has its own (one at a time).
  const blocker = useLeaveWarning(
    createdId === undefined &&
      entry === undefined &&
      Object.keys(form.formState.dirtyFields).length > 0,
  );

  // After the render that lifted the leave warning, so it does not block.
  useEffect(() => {
    if (createdId) void navigate(`/challenges/${encodeURIComponent(createdId)}`, { replace: true });
  }, [createdId, navigate]);

  const label = (field: string) => t(FIELD_LABELS[field] ?? field);

  // The recap checks the whole form once more: a value refused at that point
  // (the steps let none through, so a safety net) is named, never silent.
  const showInvalid = (errors: FieldErrors<ChallengeCreateInput>) => {
    const fields = Object.keys(errors);
    setSubmitError(
      t('challengeCreate.submit.check', { fields: formatList(fields.map(label), locale) }),
    );
  };

  // validation_failed names the refused fields: each shows an error where it
  // is entered, and the recap lists them.
  const showError = (error: unknown) => {
    if (error instanceof ApiError && error.code === 'validation_failed') {
      const serverFields = (error.params.fields ?? '').split(',').filter(Boolean);
      // Each WOD marked with its fields refused, until it changes; the others cleared.
      const refusedWods = refusedWodFields(serverFields);
      setWods((list) =>
        list.map((creation, index) => ({ ...creation, refused: refusedWods.get(index) })),
      );
      // None named: a body over 64 KB, which the WODs make long.
      if (serverFields.length === 0 && crossfit && wods.length > 0) {
        setSubmitError(t('challengeCreate.wods.tooLong'));
        return;
      }
      const fields = serverFields
        .map((field) => formFieldOf(field))
        .filter((field): field is string => field !== undefined);
      for (const field of fields) {
        // formFieldOf only gives fields of this form: the cast names its
        // type, it adds none.
        form.setError(field as FieldPath<ChallengeCreateInput>, {
          message: 'challengeCreate.fields.serverInvalid',
        });
      }
      // A refused WOD (`wods.1.duration_seconds`) is named by its step.
      const named = fields.map(label);
      if (serverFields.some((field) => field.startsWith('wods'))) {
        named.push(t('challengeCreate.steps.wods'));
      }
      if (named.length > 0) {
        setSubmitError(t('challengeCreate.submit.invalid', { fields: formatList(named, locale) }));
        return;
      }
    }
    const { key, values } =
      error instanceof ApiError
        ? errorMessage(error, (candidate) => i18n.exists(candidate))
        : { key: 'errors.unknown', values: {} };
    setSubmitError(t(key, values));
  };

  const create = async (values: ChallengeCreateValues) => {
    if (sending.current) return;
    sending.current = true;
    setSubmitError(undefined);
    try {
      const challenge = await createChallenge.mutateAsync(
        challengeCreateRequest(values, sports.data ?? [], wods),
      );
      // Created: the guard stays up until the page changes.
      setCreatedId(challenge.id);
    } catch (error) {
      showError(error);
      sending.current = false;
    }
  };

  const validateStep = async (index: number) => {
    const at = givenNow ?? new Date();
    // Rendered at once: a WOD out since midnight is listed before its heading takes the focus.
    flushSync(() => setCheckedAt(at));
    // Next and Create stay until each WOD fits the challenge, and say why.
    if (crossfit && index >= WODS_STEP && hasOutWods(at)) {
      if (index === WODS_STEP) outHeading.current?.focus();
      else setOutRefused(true);
      return false;
    }
    const fields = STEP_FIELDS[index];
    const valid = fields ? await form.trigger(fields, { shouldFocus: true }) : true;
    // The reference is seen before going on: not while
    // the catalogue is loading or failed. The step then says why it stays.
    if (fields?.some((field) => field === 'reference_sport') && !sports.data) {
      setSportsWaiting(true);
      return false;
    }
    return valid;
  };

  // Beside each step, from `lg`: the challenge as listed, and a tip.
  const aside = (tip: string) => (
    <>
      <CreationPreview now={now} />
      <CreationTip>{t(tip)}</CreationTip>
    </>
  );

  return (
    <FormProvider {...form}>
      {entry !== undefined && (
        <AddWod
          now={checkedAt}
          entry={entry}
          wods={wods}
          onDone={(saved) => {
            if (saved) {
              setWods((list) =>
                'index' in entry && !entry.copy
                  ? changedCreationWods(list, entry.index, saved)
                  : [...list, saved],
              );
            }
            setEntry(undefined);
          }}
        />
      )}
      <Wizard
        steps={[
          {
            name: t('challengeCreate.steps.info'),
            title: t('challengeCreate.headings.info'),
            content: <InfoStep />,
            aside: aside('challengeCreate.tips.info'),
          },
          {
            name: t('challengeCreate.steps.duration'),
            title: t('challengeCreate.headings.duration'),
            content: <DurationStep now={now} timeZones={timeZones} />,
            aside: aside('challengeCreate.tips.duration'),
          },
          {
            name: t('challengeCreate.steps.categories'),
            title: t('challengeCreate.headings.categories'),
            content: (
              <>
                <CategoriesStep
                  sportsWaiting={sportsWaiting}
                  kept={CROSSFIT}
                  firstWeekMinimumMeters={ELIMINATION_FIRST_WEEK_MINIMUM_METERS}
                  // A challenge created ranks its survivors by total progress.
                  eliminationRanking="total_progress"
                />
                {/* Needed on a phone too, which has no side column. */}
                {crossfit && (
                  <div className="mt-8 lg:hidden">
                    <CreationTip>{t('challengeCreate.tips.crossfit')}</CreationTip>
                  </div>
                )}
              </>
            ),
            aside: aside(`challengeCreate.tips.${crossfit ? 'crossfit' : 'categories'}`),
          },
          // A CrossFit challenge's own step (Q-AA), checked by none: it is optional.
          ...(crossfit
            ? [
                {
                  name: t('challengeCreate.steps.wods'),
                  title: t('challengeCreate.headings.wods'),
                  content: (goTo: (step: number) => void) => (
                    <WodsStep
                      now={checkedAt}
                      wods={wods}
                      onOpen={(opened) => {
                        setCheckedAt(givenNow ?? new Date());
                        setEntry(opened);
                      }}
                      onRemove={(index) =>
                        setWods((list) => list.filter((_, position) => position !== index))
                      }
                      onChangeDates={() => goTo(DATES_STEP)}
                      addButton={addButton}
                      outHeading={outHeading}
                    />
                  ),
                  aside: aside('challengeCreate.tips.wods'),
                },
              ]
            : []),
          {
            name: t('challengeCreate.steps.recap'),
            title: t('challengeCreate.headings.recap'),
            content: (goTo) => (
              <RecapStep
                now={now}
                wods={wods}
                error={
                  outRefused && hasOutWods(checkedAt)
                    ? t('challengeCreate.wods.out.refused')
                    : submitError
                }
                goTo={goTo}
              />
            ),
            aside: aside(`challengeCreate.tips.${crossfit ? 'recapCrossfit' : 'recap'}`),
          },
        ]}
        cancel={{ label: t('challengeCreate.cancel'), to: HOME_PATH }}
        validateStep={validateStep}
        // Kept, with its step, while a WOD is entered.
        hidden={entry !== undefined}
        finish={{
          label: t('challengeCreate.submit.label'),
          busyLabel: t('challengeCreate.submit.busy'),
          busy: createChallenge.isPending || createdId !== undefined,
          onFinish: () => void form.handleSubmit(create, showInvalid)(),
        }}
      />
      <ConfirmDialog
        open={blocker.state === 'blocked'}
        title={t('challengeCreate.leave.title')}
        message={t('challengeCreate.leave.message')}
        confirmLabel={t('challengeCreate.leave.confirm')}
        cancelLabel={t('challengeCreate.leave.cancel')}
        onConfirm={() => blocker.proceed?.()}
        onCancel={() => blocker.reset?.()}
      />
    </FormProvider>
  );
}
