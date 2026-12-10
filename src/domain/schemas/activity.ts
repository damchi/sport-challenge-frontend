import { z } from 'zod';
import type { RecordedResult, RecordedScore } from '../activity';
import { toZonedDateTime, zonedDateTime } from '../challengeWindow';
import {
  roundsScoreSchema,
  timeScoreSchema,
  wodResultSchema,
  wodScoreSchema,
  type OneValuePart,
  type ResultWod,
} from './score';
import { characterCount, hasOnlyAllowedCharacters, visibleCount } from './text';

// Activity entry rules of the API contract (ActivityCreate). The form holds
// text, as typed; the schema gives the request. Error messages are
// translation keys, so the schema stays free of any language.

/** A sport of the catalogue, as far as the entry goes. */
export interface ActivitySport {
  code: string;
  distance_mode: 'required' | 'none' | 'optional';
  elevation_allowed: boolean;
}

const LABEL_MIN = 2;
const LABEL_MAX = 40;
const MAX_DURATION_SECONDS = 86_400;
const MAX_DISTANCE_METERS = 1_000_000;
const MAX_ELEVATION_METERS = 20_000;
// The server accepts an end up to 5 minutes ahead (clocks drift).
const END_TOLERANCE_MS = 5 * 60 * 1000;
const EARLIEST_START = Date.UTC(2000, 0, 1);

const WHOLE = /^\d+$/;
// Km with a point or a comma, 3 decimals at most (the meter).
const KM = /^\d+(?:[.,]\d{1,3})?$/;

/** The free label of the "other" sport as the server cleans it: spaces collapsed. */
export function cleanSportLabel(label: string): string {
  return label.replace(/\s+/gu, ' ').trim();
}

/** A part of a duration as typed, `max` at most: empty counts as 0. */
export function durationPart(value: string, max: number): number | undefined {
  const text = value.trim();
  if (text === '') return 0;
  if (!WHOLE.test(text)) return undefined;
  const number = Number(text);
  return number <= max ? number : undefined;
}

function durationSeconds(hours: string, minutes: string, seconds: string): number | undefined {
  const parts = [durationPart(hours, 24), durationPart(minutes, 59), durationPart(seconds, 59)];
  if (parts.some((part) => part === undefined)) return undefined;
  const [h = 0, m = 0, s = 0] = parts;
  return h * 3600 + m * 60 + s;
}

// Meters of a distance typed in km, or undefined when it is not one.
function distanceMeters(value: string): number | undefined {
  const text = value.trim();
  if (!KM.test(text)) return undefined;
  return Math.round(Number(text.replace(',', '.')) * 1000);
}

/**
 * A WOD chosen for a session, as far as its scores, its result and its
 * summary go. A typed WOD (with a `format`, README backend §2.3) takes a
 * result by its `scoring`; one of the model before, a score by part.
 */
export interface ChosenWod extends Omit<ResultWod, 'scoring'> {
  day: string;
  title: string | null;
  format: 'amrap' | 'for_time' | 'emom' | 'tabata' | null;
  scoring: ResultWod['scoring'] | null;
  // A part without a score type (a typed WOD's, README backend §2.5) has no
  // score of its own.
  parts: readonly (Omit<OneValuePart, 'score_type'> & {
    score_type: OneValuePart['score_type'] | 'time' | 'rounds_reps' | null;
    time_cap_seconds: number | null;
    position: number;
    description: string;
  })[];
}

// What is typed for a part: the fields of its score type only.
const typedScore = z
  .object({
    value: z.string(),
    minutes: z.string(),
    seconds: z.string(),
    not_finished: z.boolean(),
    rounds: z.string(),
    reps: z.string(),
  })
  .partial()
  .extend({ rx: z.boolean() });

type TypedScores = Record<string, z.infer<typeof typedScore>> | undefined;

// What is typed for a typed WOD's result: the fields of its scoring only.
const typedResult = typedScore.omit({ value: true });

// The typed WOD that `wod` is, null for one of the model before.
function resultWodOf(wod: ChosenWod): ResultWod | null {
  const { scoring } = wod;
  return wod.format && scoring ? { ...wod, scoring } : null;
}

// The rules of the score of `part`, by its type.
function scoreSchema({ score_type: type, ...part }: ScoredPart) {
  if (type === 'time') return timeScoreSchema(part);
  if (type === 'rounds_reps') return roundsScoreSchema(part);
  return wodScoreSchema({ ...part, score_type: type });
}

type ScoredPart = ChosenWod['parts'][number] & {
  score_type: NonNullable<ChosenWod['parts'][number]['score_type']>;
};

const isScored = (part: ChosenWod['parts'][number]): part is ScoredPart => part.score_type !== null;

// The scores typed for `wod`, part by part, each read by its rules; an empty
// part, or one without a score type, has none.
function partScores(wod: ChosenWod, typed: TypedScores) {
  return wod.parts.filter(isScored).flatMap((part) => {
    const input = typed?.[part.id];
    return input ? [{ part, result: scoreSchema(part).safeParse(input) }] : [];
  });
}

type TypedResults = Record<string, z.infer<typeof typedResult>> | undefined;

// The result typed for `wod`, read by its rules; undefined for a WOD of the
// model before, or one without fields.
function wodResult(wod: ChosenWod, typed: TypedResults) {
  const resultWod = resultWodOf(wod);
  const input = typed?.[wod.id];
  return resultWod && input ? wodResultSchema(resultWod).safeParse(input) : undefined;
}

// What is typed for `wod`, each with its form field: its result for a typed
// WOD, the scores of its parts otherwise.
function wodEntries(
  wod: ChosenWod,
  typed: { wod_scores?: Record<string, TypedScores>; wod_results?: TypedResults },
) {
  if (resultWodOf(wod)) {
    const result = wodResult(wod, typed.wod_results);
    return result ? [{ path: ['wod_results', wod.id], result }] : [];
  }
  return partScores(wod, typed.wod_scores?.[wod.id]).map(({ part, result }) => ({
    path: ['wod_scores', wod.id, part.id],
    result,
  }));
}

/** The valid scores typed for `wod`, each with its part; an empty or wrong one is left out. */
export function typedWodScores(wod: ChosenWod, typed: TypedScores) {
  return partScores(wod, typed).flatMap(({ part, result }) =>
    result.data ? [{ part, score: result.data }] : [],
  );
}

/**
 * Whether the entry takes an elevation gain: the sport allows one (the
 * catalogue says so) and a distance is typed.
 */
export function takesElevation(
  sport: ActivitySport | undefined,
  distanceKm: string | undefined,
): boolean {
  // A sport without distance hides its field: text left there is no distance.
  return (
    sport?.elevation_allowed === true &&
    sport.distance_mode !== 'none' &&
    (distanceKm ?? '').trim() !== ''
  );
}

// Meters of an elevation gain typed as a whole number, or undefined when it
// is not one.
function elevationMeters(value: string): number | undefined {
  const text = value.trim();
  if (!WHOLE.test(text)) return undefined;
  const number = Number(text);
  return number <= MAX_ELEVATION_METERS ? number : undefined;
}

// A part of the start's time of day, as typed: one or two digits.
const CLOCK_PART = /^\d{1,2}$/;

// A part of the start's time of day, `max` at most; an empty minute counts
// as 0, an empty hour is no time yet.
function clockPart(value: string, max: number, empty: number | undefined): number | undefined {
  const text = value.trim();
  if (text === '') return empty;
  if (!CLOCK_PART.test(text)) return undefined;
  const number = Number(text);
  return number <= max ? number : undefined;
}

/**
 * The start's time of day, written HH:MM, from its hour (0 to 23, required)
 * and its minutes (0 to 59, empty for 0), or undefined when they do not read
 * as one. Two numeric fields, not a native time field: that one follows the
 * browser's language (AM/PM in English) and wants the minutes typed.
 */
export function clockTime(hour: string, minute: string): string | undefined {
  const hours = clockPart(hour, 23, undefined);
  const minutes = clockPart(minute, 59, 0);
  if (hours === undefined || minutes === undefined) return undefined;
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(hours)}:${pad(minutes)}`;
}

/**
 * The start, a day as a native date field gives it and a time of day as
 * typed, read in `timeZone`; undefined until it reads as one.
 */
export function startOf(
  input: { start_date: string; start_hour: string; start_minute: string },
  timeZone: string,
): Date | undefined {
  const clock = clockTime(input.start_hour, input.start_minute);
  return clock === undefined ? undefined : zonedDateTime(`${input.start_date}T${clock}`, timeZone);
}

/**
 * Activity entry input. `now` gives the current instant at each check: the
 * activity is entered once done, so neither its start nor its end is in the
 * future. `sports` is the catalogue, whose distance mode tells whether the
 * distance is required, optional (the "other" sport) or absent, and which
 * sports take an elevation gain (optional, with a distance). The start,
 * a day as a native field gives it and a time of day typed as an hour and
 * minutes, is read in `timeZone`; its one error goes on the day.
 */
export function activityCreateSchema(
  now: () => Date,
  sports: readonly ActivitySport[],
  timeZone: string,
) {
  const sportOf = (code: string) => sports.find((sport) => sport.code === code);
  const modeOf = (code: string) => sportOf(code)?.distance_mode;
  // Typed and taken by the entry: otherwise it is neither checked nor sent.
  const elevationOf = (input: { sport_code: string; distance_km: string; elevation_m: string }) =>
    takesElevation(sportOf(input.sport_code), input.distance_km) && input.elevation_m.trim() !== ''
      ? input.elevation_m
      : undefined;

  return z
    .object({
      sport_code: z.string(),
      sport_label: z.string(),
      start_date: z.string(),
      start_hour: z.string(),
      start_minute: z.string(),
      hours: z.string(),
      minutes: z.string(),
      seconds: z.string(),
      distance_km: z.string(),
      elevation_m: z.string(),
      // In « Scores de WOD »: the WOD chosen in each CrossFit challenge of the
      // session (null for none), then what is typed, by WOD then by part, for
      // the parts shown only.
      wod_choices: z.record(z.string(), z.custom<ChosenWod | null>()).optional(),
      wod_scores: z.record(z.string(), z.record(z.string(), typedScore)).optional(),
      // What is typed for the result of a typed WOD, by WOD.
      wod_results: z.record(z.string(), typedResult).optional(),
    })
    .superRefine((input, context) => {
      const issue = (path: string, message: string) =>
        context.addIssue({ code: 'custom', path: [path], message });

      const mode = modeOf(input.sport_code);
      if (mode === undefined) issue('sport_code', 'activityForm.fields.sport.required');

      if (input.sport_code === 'other') {
        const label = cleanSportLabel(input.sport_label);
        if (characterCount(label) > LABEL_MAX || visibleCount(label) < LABEL_MIN) {
          issue('sport_label', 'activityForm.fields.sportLabel.length');
        } else if (!hasOnlyAllowedCharacters(label, new Set())) {
          issue('sport_label', 'activityForm.fields.sportLabel.characters');
        }
      }

      const start = startOf(input, timeZone);
      const current = now().getTime();
      if (!start) {
        // An hour over 23, minutes over 59, letters: typed but not a time.
        const unreadTime =
          (input.start_hour.trim() !== '' && clockPart(input.start_hour, 23, 0) === undefined) ||
          clockPart(input.start_minute, 59, 0) === undefined;
        issue(
          'start_date',
          unreadTime
            ? 'activityForm.fields.startedAt.timeFormat'
            : 'activityForm.fields.startedAt.required',
        );
      } else if (start.getTime() < EARLIEST_START || start.getTime() > current) {
        issue('start_date', 'activityForm.fields.startedAt.range');
      }

      const duration = durationSeconds(input.hours, input.minutes, input.seconds);
      // The duration's one error goes on its first part.
      if (duration === undefined) issue('hours', 'activityForm.fields.duration.invalid');
      else if (duration < 1 || duration > MAX_DURATION_SECONDS) {
        issue('hours', 'activityForm.fields.duration.range');
      } else if (start && start.getTime() + duration * 1000 > current + END_TOLERANCE_MS) {
        issue('hours', 'activityForm.fields.duration.future');
      }

      if (mode === 'required' || (mode === 'optional' && input.distance_km.trim() !== '')) {
        const meters = distanceMeters(input.distance_km);
        if (input.distance_km.trim() === '') {
          issue('distance_km', 'activityForm.fields.distance.required');
        } else if (meters === undefined || meters < 1 || meters > MAX_DISTANCE_METERS) {
          issue('distance_km', 'activityForm.fields.distance.range');
        }
      }

      const elevation = elevationOf(input);
      if (elevation !== undefined && elevationMeters(elevation) === undefined) {
        issue('elevation_m', 'activityForm.fields.elevation.range');
      }

      // Each part or result typed is checked, on its field; a WOD chosen
      // needs a score or a result.
      Object.entries(input.wod_choices ?? {}).forEach(([challengeId, wod]) => {
        if (!wod) return;
        const checked = wodEntries(wod, input);
        checked.forEach(({ path: field, result }) =>
          result.error?.issues.forEach(({ path, message }) =>
            context.addIssue({ code: 'custom', path: [...field, ...path], message }),
          ),
        );
        // Not for a WOD gone, its fields with it.
        if (
          checked.length > 0 &&
          checked.every(({ result }) => result.success && result.data === undefined)
        ) {
          context.addIssue({
            code: 'custom',
            path: ['wod_choices', challengeId],
            message: 'sessionWods.noScore',
          });
        }
      });
    })
    .transform((input) => {
      const mode = modeOf(input.sport_code);
      const meters = mode === 'none' ? undefined : distanceMeters(input.distance_km);
      // Left out when empty: on a change, that removes it.
      const elevation = elevationOf(input);
      const climb = elevation === undefined ? undefined : elevationMeters(elevation);
      // Valid by now: the refinement above passed.
      const start = startOf(input, timeZone) ?? new Date(Number.NaN);
      const wods = Object.values(input.wod_choices ?? {}).filter((wod) => wod !== null);
      const scores = wods.flatMap((wod) =>
        resultWodOf(wod)
          ? []
          : partScores(wod, input.wod_scores?.[wod.id]).flatMap(({ result }) => result.data ?? []),
      );
      const results = wods.flatMap((wod) => wodResult(wod, input.wod_results)?.data ?? []);
      return {
        sport_code: input.sport_code,
        ...(input.sport_code === 'other' && { sport_label: cleanSportLabel(input.sport_label) }),
        started_at: start.toISOString(),
        duration_seconds: durationSeconds(input.hours, input.minutes, input.seconds) ?? 0,
        ...(meters !== undefined && { distance_meters: meters }),
        ...(climb !== undefined && { elevation_gain_meters: climb }),
        ...(scores.length > 0 && { scores }),
        ...(results.length > 0 && { wod_results: results }),
      };
    });
}

/** What the form holds while it is filled in. */
export type ActivityCreateInput = z.input<ReturnType<typeof activityCreateSchema>>;
/** The request, once the form is valid. */
export type ActivityCreateValues = z.output<ReturnType<typeof activityCreateSchema>>;

/** A new entry: nothing typed yet. */
export const EMPTY_ACTIVITY_INPUT: ActivityCreateInput = {
  sport_code: '',
  sport_label: '',
  start_date: '',
  start_hour: '',
  start_minute: '',
  hours: '',
  minutes: '',
  seconds: '',
  distance_km: '',
  elevation_m: '',
};

/** What is entered so far that reads as a value, for a summary of the entry. */
interface ActivityDraft {
  start?: Date;
  durationSeconds?: number;
  distanceMeters?: number;
}

/**
 * The start, duration and distance of an entry, each once it reads as one
 * (start read in `timeZone`, duration of 1 second to 24 hours, distance
 * over 0): nothing is computed from them.
 */
export function activityDraft(input: ActivityCreateInput, timeZone: string): ActivityDraft {
  const start = startOf(input, timeZone);
  const duration = durationSeconds(input.hours, input.minutes, input.seconds);
  const meters = distanceMeters(input.distance_km);
  return {
    ...(start && { start }),
    ...(duration !== undefined &&
      duration >= 1 &&
      duration <= MAX_DURATION_SECONDS && { durationSeconds: duration }),
    ...(meters !== undefined &&
      meters >= 1 &&
      meters <= MAX_DISTANCE_METERS && { distanceMeters: meters }),
  };
}

/** A recorded WOD score, with its WOD and its part's type. */
interface RecordedWodScore extends RecordedScore {
  wod_id: string;
  score_type: ScoredPart['score_type'];
  load_unit: 'kg' | 'lbs' | null;
}

/** A recorded typed WOD result, with its WOD's scoring. */
interface RecordedWodResult extends RecordedResult {
  scoring: ResultWod['scoring'];
}

/** A recorded activity, as far as its entry goes. */
export interface RecordedActivity {
  sport_code: string;
  sport_label: string | null;
  started_at: string;
  duration_seconds: number;
  distance_meters: number | null;
  elevation_gain_meters: number | null;
  scores?: readonly RecordedWodScore[];
  wod_results?: readonly RecordedWodResult[];
}

// A decimal as typed in the user's language, `digits` decimals at most.
function decimal(value: number | null, digits: number, locale: string) {
  const options = { maximumFractionDigits: digits, useGrouping: false };
  return value === null ? '' : new Intl.NumberFormat(locale, options).format(value);
}

const text = (value: number | null) => String(value ?? '');

// A recorded result as the fields of its scoring hold it: a time without one
// is not finished at the cap, its reps typed instead.
function resultFieldsOf(result: Omit<RecordedWodResult, 'wod_id'>) {
  const { rx, time_seconds: time } = result;
  switch (result.scoring) {
    case 'time':
      return time === null
        ? { rx, not_finished: true, reps: text(result.reps) }
        : { rx, minutes: text(Math.floor(time / 60)), seconds: text(time % 60) };
    case 'rounds_reps':
      return { rx, rounds: text(result.rounds), reps: text(result.reps) };
    case 'reps':
      return { rx, reps: text(result.reps) };
  }
}

// A recorded score as the fields of its type hold it: a time or rounds and
// reps score holds the same fields as a result.
function fieldsOf(score: RecordedWodScore, locale: string) {
  const { rx } = score;
  switch (score.score_type) {
    case 'time':
    case 'rounds_reps':
      return resultFieldsOf({ ...score, scoring: score.score_type });
    case 'reps':
    case 'calories':
      return { rx, value: text(score.reps ?? score.calories) };
    case 'load':
      return { rx, value: decimal(score.load, score.load_unit === 'lbs' ? 2 : 3, locale) };
    case 'height_distance':
      return { rx, value: decimal(score.height_distance_meters, 2, locale) };
  }
}

/**
 * What the form holds to change a recorded activity: its start read in
 * `timeZone` (day, hour and minutes, as entered), its duration in parts, its distance
 * in km written in the user's language, its elevation gain in meters, its
 * WOD scores by WOD then by part, its typed WOD results by WOD.
 */
export function activityFormValues(
  activity: RecordedActivity,
  timeZone: string,
  locale: string,
): ActivityCreateInput {
  const {
    duration_seconds: duration,
    distance_meters: meters,
    elevation_gain_meters: elevation,
  } = activity;
  const part = (value: number) => (value === 0 ? '' : String(value));
  const [startDate = '', startTime = ''] = toZonedDateTime(
    new Date(activity.started_at),
    timeZone,
  ).split('T');
  const [startHour = '', startMinute = ''] = startTime.split(':');
  return {
    sport_code: activity.sport_code,
    sport_label: activity.sport_label ?? '',
    start_date: startDate,
    start_hour: startHour,
    start_minute: startMinute,
    hours: part(Math.floor(duration / 3600)),
    minutes: part(Math.floor(duration / 60) % 60),
    seconds: part(duration % 60),
    distance_km: decimal(meters && meters / 1000, 3, locale),
    elevation_m: elevation === null ? '' : String(elevation),
    ...(activity.scores && {
      wod_scores: activity.scores.reduce<NonNullable<ActivityCreateInput['wod_scores']>>(
        (typed, score) => ({
          ...typed,
          [score.wod_id]: { ...typed[score.wod_id], [score.part_id]: fieldsOf(score, locale) },
        }),
        {},
      ),
    }),
    ...(activity.wod_results && {
      wod_results: Object.fromEntries(
        activity.wod_results.map((result) => [result.wod_id, resultFieldsOf(result)]),
      ),
    }),
  };
}

// Form field of each request field: the start is three fields and the
// duration three, whose error goes on the first one; the distance is typed
// in km, the elevation gain in meters.
const FORM_FIELDS = {
  sport_code: 'sport_code',
  sport_label: 'sport_label',
  started_at: 'start_date',
  duration_seconds: 'hours',
  distance_meters: 'distance_km',
  elevation_gain_meters: 'elevation_m',
} as const;

export type ActivityFormField = (typeof FORM_FIELDS)[keyof typeof FORM_FIELDS];

type ScoreFormField = `wod_scores.${string}.${string}.${'value' | 'minutes' | 'rounds' | 'reps'}`;

type ResultFormField = `wod_results.${string}.${'minutes' | 'rounds' | 'reps'}`;

// A score of the request: `scores.<index>`, then its field, if named.
const SCORE_FIELD = /^scores\.(\d+)(?:\.(\w+))?$/;
// A typed WOD's result of the request: `wod_results.<index>`, then its field, if named.
const RESULT_FIELD = /^wod_results\.(\d+)(?:\.(\w+))?$/;

interface SentScore {
  part_id: string;
  time_seconds?: number;
}

interface SentResult {
  wod_id: string;
  time_seconds?: number;
}

interface SentActivity {
  scores?: readonly SentScore[];
  wod_results?: readonly SentResult[];
  wods: readonly (ChosenWod | null)[];
}

// The form field of a score's field, by the type of its part: a time shows
// its minutes and seconds, or, sent without one (not finished at its cap),
// the reps done.
function scoreFieldOf(
  type: ChosenWod['parts'][number]['score_type'],
  score: { time_seconds?: number },
  serverField?: string,
) {
  if (type === 'time') return score.time_seconds === undefined ? 'reps' : 'minutes';
  if (type === 'rounds_reps') return serverField === 'reps' ? 'reps' : 'rounds';
  return 'value';
}

// The form field of a refused score, `scores.<index>.<field>`, by its part.
function scoreFormFieldOf(serverField: string, sent?: SentActivity): ScoreFormField | undefined {
  const [, index, field] = SCORE_FIELD.exec(serverField) ?? [];
  const score = index === undefined ? undefined : sent?.scores?.[Number(index)];
  for (const wod of sent?.wods ?? []) {
    const part = wod?.parts.find((candidate) => candidate.id === score?.part_id);
    if (wod && part && score)
      return `wod_scores.${wod.id}.${part.id}.${scoreFieldOf(part.score_type, score, field)}`;
  }
  return undefined;
}

// The form field of a refused result, `wod_results.<index>.<field>`, by its
// typed WOD: as a score's of the same type, a result in reps on its reps.
function resultFormFieldOf(serverField: string, sent?: SentActivity): ResultFormField | undefined {
  const [, index, field] = RESULT_FIELD.exec(serverField) ?? [];
  const result = index === undefined ? undefined : sent?.wod_results?.[Number(index)];
  const wod = sent?.wods.find((candidate) => result && candidate?.id === result.wod_id);
  const resultWod = wod && resultWodOf(wod);
  if (!result || !resultWod) return undefined;
  const formField = scoreFieldOf(resultWod.scoring, result, field);
  return `wod_results.${resultWod.id}.${formField === 'value' ? 'reps' : formField}`;
}

/**
 * The form field of a field the server refused (`params.fields` of
 * validation_failed). A score's, `scores.<index>.<field>`, or a typed WOD's
 * result's, `wod_results.<index>.<field>`, is found by the `scores` or
 * `wod_results` sent and the `wods` chosen. Undefined for a field the form lacks.
 */
export function activityFormFieldOf(
  serverField: string,
  sent?: SentActivity,
): ActivityFormField | ScoreFormField | ResultFormField | undefined {
  if (Object.hasOwn(FORM_FIELDS, serverField)) {
    return FORM_FIELDS[serverField as keyof typeof FORM_FIELDS];
  }
  return scoreFormFieldOf(serverField, sent) ?? resultFormFieldOf(serverField, sent);
}
