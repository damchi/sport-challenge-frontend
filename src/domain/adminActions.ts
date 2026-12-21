import { isUuid } from './uuid';
import type { MenWomen } from './wodExercises';

export type AdminActionTargetType = 'challenge' | 'participant' | 'activity' | 'user' | 'wod';
export const ADMIN_ACTION_TARGET_TYPES: readonly AdminActionTargetType[] = [
  'challenge',
  'participant',
  'activity',
  'user',
  'wod',
];

/** The filters of the admin journal, as the API takes them; they add up. */
export interface AdminActionFilters {
  target_type?: AdminActionTargetType;
  /** One target: the changes of that challenge, account or activity. */
  target_id?: string;
  /** Every change that touches a challenge, whatever its target. */
  challenge_id?: string;
}

function isTargetType(value: unknown): value is AdminActionTargetType {
  return ADMIN_ACTION_TARGET_TYPES.includes(value as AdminActionTargetType);
}

/**
 * The filters an address holds (?target_type=&target_id=&challenge_id=),
 * each checked: a value the API would refuse (an id that is no uuid) is
 * left out.
 */
export function readAdminActionFilters(params: URLSearchParams): AdminActionFilters {
  const targetType = params.get('target_type');
  const targetId = params.get('target_id');
  const challengeId = params.get('challenge_id');
  return {
    ...(isTargetType(targetType) && { target_type: targetType }),
    ...(targetId && isUuid(targetId) && { target_id: targetId }),
    ...(challengeId && isUuid(challengeId) && { challenge_id: challengeId }),
  };
}

/**
 * The admin sheet of a target, when it has one: a participant is its
 * account; an activity or a WOD has none.
 */
export function adminTargetPath(type: AdminActionTargetType, id: string): string | undefined {
  if (type === 'challenge') return `/admin/challenges/${id}`;
  if (type === 'user' || type === 'participant') return `/admin/users/${id}`;
  return undefined;
}

export interface ChangedField {
  field: string;
  /** Absent when the change created the field (or the target). */
  before?: unknown;
  /** Absent when the change removed the field (or the target). */
  after?: unknown;
}

type Values = Record<string, unknown> | null;

/**
 * The fields a change touched, in the order the server wrote them (the old
 * value's first), each with its old and new value.
 */
export function changedFields(oldValue: Values, newValue: Values): ChangedField[] {
  const fields = [...new Set([...Object.keys(oldValue ?? {}), ...Object.keys(newValue ?? {})])];
  return fields.map((field) => ({
    field,
    ...(oldValue && field in oldValue && { before: oldValue[field] }),
    ...(newValue && field in newValue && { after: newValue[field] }),
  }));
}

/** A value of the journal as text: a string as is, anything else in JSON. */
export function journalValue(value: unknown): string {
  return typeof value === 'string' ? value : JSON.stringify(value);
}

// As WODScoring and WODVariant of openapi.yaml: to keep aligned with them.
const SCORINGS = ['time', 'rounds_reps', 'reps', 'max', 'set_times'] as const;
const VARIANTS = ['max_reps', 'death_by', 'cumulative_time', 'total', 'lowest_interval'] as const;
const MAX_UNITS = ['kg', 'lbs', 'cm', 'in'] as const;

/** A WOD result as the journal keeps it on an activity line (AdminAction). */
export interface JournalWodResult {
  scoring: (typeof SCORINGS)[number];
  variant: (typeof VARIANTS)[number] | null;
  /** Null for a Max, which has no Rx/Scaled. */
  rx: boolean | null;
  time_seconds: number | null;
  rounds: number | null;
  reps: number | null;
  max_value: number | null;
  max_unit: (typeof MAX_UNITS)[number] | null;
  /** The time of each set, null for one not finished; a `set_times` result's alone (Q-AG). */
  set_times?: (number | null)[];
}

// A value entered, or not (null, absent); anything else is unreadable.
const isValue = (value: unknown) => value == null || typeof value === 'number';
const numberOrNull = (value: unknown) => (typeof value === 'number' ? value : null);
const isNumber = (value: unknown) => typeof value === 'number';
const isSetTimes = (value: unknown): value is (number | null)[] =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.every((time) => time === null || isNumber(time));

function journalWodResult(item: unknown): JournalWodResult | undefined {
  if (typeof item !== 'object' || item === null) return undefined;
  const fields = item as Record<string, unknown>;
  const scoring = SCORINGS.find((known) => known === fields.scoring);
  const variant = VARIANTS.find((known) => known === fields.variant);
  const maxUnit = MAX_UNITS.find((known) => known === fields.max_unit);
  const setTimes =
    scoring === 'set_times' && isSetTimes(fields.set_times) ? fields.set_times : undefined;
  // An unknown variant is not « none »: it may count otherwise. A Max needs its
  // value and its unit (older lines may lack them), never a guessed « 0 kg ».
  const values = [fields.time_seconds, fields.rounds, fields.reps, fields.max_value];
  if (
    !scoring ||
    (fields.variant != null && !variant) ||
    (scoring === 'max'
      ? !maxUnit || typeof fields.max_value !== 'number'
      : typeof fields.rx !== 'boolean') ||
    (scoring === 'set_times' && !setTimes) ||
    !values.every(isValue)
  ) {
    return undefined;
  }
  return {
    scoring,
    variant: variant ?? null,
    rx: typeof fields.rx === 'boolean' ? fields.rx : null,
    time_seconds: numberOrNull(fields.time_seconds),
    rounds: numberOrNull(fields.rounds),
    reps: numberOrNull(fields.reps),
    max_value: numberOrNull(fields.max_value),
    max_unit: maxUnit ?? null,
    ...(setTimes && { set_times: setTimes }),
  };
}

/**
 * The WOD results of a journal value (`wod_results` of an activity line),
 * each with how its WOD counted when the line was written; undefined when one
 * has no `scoring` (a line written before SC-API-673), shown as is.
 */
export function journalWodResults(value: unknown): JournalWodResult[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const results = value.map(journalWodResult);
  return results.every((result) => result !== undefined) ? results : undefined;
}

// As ExerciseUnit, WODLoad and WODHeight of openapi.yaml: to keep aligned with them.
const EXERCISE_UNITS = ['reps', 'meters', 'calories'] as const;
const LOAD_UNITS = ['kg', 'lbs'] as const;
const HEIGHT_UNITS = ['cm', 'in'] as const;

interface JournalExerciseValues {
  code?: string;
  name?: string;
  quantity?: MenWomen;
  load?: MenWomen & { unit: (typeof LOAD_UNITS)[number] };
  height?: MenWomen & { unit: (typeof HEIGHT_UNITS)[number] };
}

/** A part of a WOD as the journal keeps it on a WOD line (WODPart). */
export interface JournalPart {
  exercises: (JournalExerciseValues & {
    unit: (typeof EXERCISE_UNITS)[number];
    scaled?: JournalExerciseValues;
  })[];
  rounds?: number;
  reps_scheme?: number[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isOptional = (value: unknown, check: (value: unknown) => boolean) =>
  value === undefined || check(value);

/** A quantity, a load or a height, in one of `units` when it has one. */
function isMenWomen(value: unknown, units?: readonly string[]): boolean {
  return (
    isRecord(value) &&
    isNumber(value.men) &&
    isOptional(value.women, isNumber) &&
    (!units || units.some((unit) => unit === value.unit))
  );
}

const isText = (value: unknown) => typeof value === 'string';

function isExerciseValues(fields: Record<string, unknown>): boolean {
  return (
    isOptional(fields.code, isText) &&
    isOptional(fields.name, isText) &&
    isOptional(fields.quantity, (value) => isMenWomen(value)) &&
    isOptional(fields.load, (value) => isMenWomen(value, LOAD_UNITS)) &&
    isOptional(fields.height, (value) => isMenWomen(value, HEIGHT_UNITS))
  );
}

// An exercise is named by its code or its own name (Q-AC); its scaled version may keep both.
const isExercise = (item: unknown) =>
  isRecord(item) &&
  EXERCISE_UNITS.some((unit) => unit === item.unit) &&
  (isText(item.code) || isText(item.name)) &&
  isExerciseValues(item) &&
  isOptional(item.scaled, (scaled) => isRecord(scaled) && isExerciseValues(scaled));

const isPart = (item: unknown): item is JournalPart =>
  isRecord(item) &&
  Array.isArray(item.exercises) &&
  item.exercises.every(isExercise) &&
  isOptional(item.rounds, isNumber) &&
  isOptional(item.reps_scheme, (scheme) => Array.isArray(scheme) && scheme.every(isNumber));

/**
 * The parts of a WOD of a journal value (`parts` of a WOD line, SC-API-767);
 * undefined for another value (null, that of a WOD without exercises, or a
 * shape this app does not know), shown as is.
 */
export function journalParts(value: unknown): JournalPart[] | undefined {
  return Array.isArray(value) && value.every(isPart) ? value : undefined;
}
