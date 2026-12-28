import { z } from 'zod';
import type { RecordedResult } from '../activity';
import { CROSSFIT } from '../challengeCreate';
import { localDate, toZonedDateTime, zonedDateTime } from '../challengeWindow';
import { twoDigits } from '../format/duration';
import { typedSetTimes, wodResultSchema, type ResultWod } from './score';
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
 * A WOD chosen for a session, as far as its result and its summary go: it
 * takes a result by its `scoring` (README backend §2.3).
 */
export interface ChosenWod extends ResultWod {
  day: string;
  title: string | null;
  format: 'amrap' | 'for_time' | 'emom' | 'tabata' | 'max';
}

// What is typed for a typed WOD's result: the fields of its scoring only.
const typedResult = z
  .object({
    minutes: z.string(),
    seconds: z.string(),
    not_finished: z.boolean(),
    rounds: z.string(),
    reps: z.string(),
    value: z.string(),
    // A time per set of a `set_times` WOD (Q-AG).
    sets: typedSetTimes,
    // None for a Max (Q-T).
    rx: z.boolean(),
  })
  .partial();

type TypedResults = Record<string, z.infer<typeof typedResult>> | undefined;

// The result typed for `wod`, read by its rules; undefined for one without fields.
function wodResult(wod: ChosenWod, typed: TypedResults) {
  const input = typed?.[wod.id];
  return input ? wodResultSchema(wod).safeParse(input) : undefined;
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
  return `${twoDigits(hours)}:${twoDigits(minutes)}`;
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
      // In « Scores de WOD »: the WODs checked in each CrossFit challenge of
      // the session (README backend §2.5, Q-S), then what is typed for the
      // result of a typed WOD, by WOD.
      wod_choices: z.record(z.string(), z.custom<ChosenWod[]>()).optional(),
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
        // A time every day has but this one: the clocks go forward over it.
        const skipped = startOf(input, 'UTC') !== undefined;
        issue(
          'start_date',
          unreadTime
            ? 'activityForm.fields.startedAt.timeFormat'
            : skipped
              ? 'activityForm.fields.startedAt.skipped'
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

      // Each result typed is checked, on its field; a WOD checked needs a
      // result, said once for its challenge.
      Object.entries(input.wod_choices ?? {}).forEach(([challengeId, wods]) => {
        let missing = false;
        for (const wod of wods) {
          const result = wodResult(wod, input.wod_results);
          result?.error?.issues.forEach(({ path, message }) =>
            context.addIssue({ code: 'custom', path: ['wod_results', wod.id, ...path], message }),
          );
          // Not for a WOD gone, its fields with it.
          if (result?.success && result.data === undefined) missing = true;
        }
        if (missing) {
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
      const wods = Object.values(input.wod_choices ?? {}).flat();
      const results = wods.flatMap((wod) => wodResult(wod, input.wod_results)?.data ?? []);
      return {
        sport_code: input.sport_code,
        ...(input.sport_code === 'other' && { sport_label: cleanSportLabel(input.sport_label) }),
        started_at: start.toISOString(),
        duration_seconds: durationSeconds(input.hours, input.minutes, input.seconds) ?? 0,
        ...(meters !== undefined && { distance_meters: meters }),
        ...(climb !== undefined && { elevation_gain_meters: climb }),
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

/** The start's fields for `instant`, in `timeZone`. */
function startFields(instant: Date, timeZone: string) {
  const [start_date = '', time = ''] = toZonedDateTime(instant, timeZone).split('T');
  const [start_hour = '', start_minute = ''] = time.split(':');
  return { start_date, start_hour, start_minute };
}

/**
 * The entry that validates `wod`, opened at `now`: CrossFit, this WOD
 * checked, started now. Its `week` over but not locked yet: the last day of
 * that week in the challenge, the time left to type (owner's decision of
 * 2026-12-20).
 */
export function wodEntryValues(
  {
    challenge,
    wod,
    week,
  }: { challenge: { id: string; timezone: string }; wod: ChosenWod; week: { ends_at: string } },
  now: Date,
  timeZone: string,
): ActivityCreateInput {
  const weekEnd = Date.parse(week.ends_at);
  const start =
    now.getTime() < weekEnd
      ? startFields(now, timeZone)
      : { start_date: localDate(new Date(weekEnd - 1), challenge.timezone) };
  return {
    ...EMPTY_ACTIVITY_INPUT,
    ...start,
    sport_code: CROSSFIT,
    wod_choices: { [challenge.id]: [wod] },
  };
}

/**
 * The start of a session that ends at `now`, for the duration typed: once
 * recorded, it is over (owner's decision of 2026-12-20). Undefined while the
 * duration or the start does not read as one.
 */
export function startBeforeNow(input: ActivityCreateInput, now: Date, timeZone: string) {
  const { start, durationSeconds: duration } = activityDraft(input, timeZone);
  if (!start || duration === undefined) return undefined;
  return startFields(new Date(now.getTime() - duration * 1000), timeZone);
}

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
function resultFieldsOf(result: Omit<RecordedWodResult, 'wod_id'>, locale: string) {
  const { time_seconds: time } = result;
  const rx = result.rx ?? false;
  switch (result.scoring) {
    case 'max':
      return { value: decimal(result.max_value, 1, locale) };
    case 'time':
      return time === null
        ? { rx, not_finished: true, reps: text(result.reps) }
        : { rx, minutes: text(Math.floor(time / 60)), seconds: text(time % 60) };
    case 'rounds_reps':
      return { rx, rounds: text(result.rounds), reps: text(result.reps) };
    case 'reps':
      return { rx, reps: text(result.reps) };
    // A set not finished is empty, and says so in its box.
    case 'set_times': {
      const times = result.set_times ?? [];
      return {
        rx,
        not_finished: times.includes(null),
        sets: times.map((time) =>
          time === null
            ? { minutes: '', seconds: '' }
            : { minutes: text(Math.floor(time / 60)), seconds: text(time % 60) },
        ),
      };
    }
  }
}

/**
 * What the form holds to change a recorded activity: its start read in
 * `timeZone` (day, hour and minutes, as entered), its duration in parts, its distance
 * in km written in the user's language, its elevation gain in meters, its
 * typed WOD results by WOD.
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
  return {
    sport_code: activity.sport_code,
    sport_label: activity.sport_label ?? '',
    ...startFields(new Date(activity.started_at), timeZone),
    hours: part(Math.floor(duration / 3600)),
    minutes: part(Math.floor(duration / 60) % 60),
    seconds: part(duration % 60),
    distance_km: decimal(meters && meters / 1000, 3, locale),
    elevation_m: elevation === null ? '' : String(elevation),
    ...(activity.wod_results && {
      wod_results: Object.fromEntries(
        activity.wod_results.map((result) => [result.wod_id, resultFieldsOf(result, locale)]),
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

type ResultFormField =
  | `wod_results.${string}.${'minutes' | 'rounds' | 'reps' | 'value'}`
  | `wod_results.${string}.sets.0.minutes`;

// A typed WOD's result of the request: `wod_results.<index>`, then its field, if named.
const RESULT_FIELD = /^wod_results\.(\d+)(?:\.(\w+))?$/;

interface SentResult {
  wod_id: string;
  time_seconds?: number;
}

interface SentActivity {
  wod_results?: readonly SentResult[];
  wods: readonly (ChosenWod | null)[];
}

// The form field of a refused result, `wod_results.<index>.<field>`, by the
// scoring of its typed WOD: a time shows its minutes and seconds, or, sent
// without one (not finished at its cap), the reps done; times per set, the first set.
function resultFormFieldOf(serverField: string, sent?: SentActivity): ResultFormField | undefined {
  const [, index, field] = RESULT_FIELD.exec(serverField) ?? [];
  const result = index === undefined ? undefined : sent?.wod_results?.[Number(index)];
  const wod = sent?.wods.find((candidate) => result && candidate?.id === result.wod_id);
  if (!result || !wod) return undefined;
  const path = `wod_results.${wod.id}` as const;
  switch (wod.scoring) {
    case 'time':
      return `${path}.${result.time_seconds === undefined ? 'reps' : 'minutes'}`;
    case 'rounds_reps':
      return `${path}.${field === 'reps' ? 'reps' : 'rounds'}`;
    case 'reps':
      return `${path}.reps`;
    case 'max':
      return `${path}.value`;
    case 'set_times':
      return `${path}.sets.0.minutes`;
  }
}

/**
 * The form field of a field the server refused (`params.fields` of
 * validation_failed). A typed WOD's result's, `wod_results.<index>.<field>`,
 * is found by the `wod_results` sent and the `wods` chosen. Undefined for a
 * field the form lacks.
 */
export function activityFormFieldOf(
  serverField: string,
  sent?: SentActivity,
): ActivityFormField | ResultFormField | undefined {
  if (Object.hasOwn(FORM_FIELDS, serverField)) {
    return FORM_FIELDS[serverField as keyof typeof FORM_FIELDS];
  }
  return resultFormFieldOf(serverField, sent);
}
