import { isUuid } from './uuid';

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
const SCORINGS = ['time', 'rounds_reps', 'reps'] as const;
const VARIANTS = ['max_reps', 'death_by', 'cumulative_time', 'total', 'lowest_interval'] as const;

/** A WOD result as the journal keeps it on an activity line (AdminAction). */
export interface JournalWodResult {
  scoring: (typeof SCORINGS)[number];
  variant: (typeof VARIANTS)[number] | null;
  rx: boolean;
  time_seconds: number | null;
  rounds: number | null;
  reps: number | null;
}

// A value entered, or not (null, absent); anything else is unreadable.
const isValue = (value: unknown) => value == null || typeof value === 'number';
const numberOrNull = (value: unknown) => (typeof value === 'number' ? value : null);

function journalWodResult(item: unknown): JournalWodResult | undefined {
  if (typeof item !== 'object' || item === null) return undefined;
  const fields = item as Record<string, unknown>;
  const scoring = SCORINGS.find((known) => known === fields.scoring);
  const variant = VARIANTS.find((known) => known === fields.variant);
  // An unknown variant is not « none »: it may count otherwise.
  const values = [fields.time_seconds, fields.rounds, fields.reps];
  if (
    !scoring ||
    (fields.variant != null && !variant) ||
    typeof fields.rx !== 'boolean' ||
    !values.every(isValue)
  ) {
    return undefined;
  }
  return {
    scoring,
    variant: variant ?? null,
    rx: fields.rx,
    time_seconds: numberOrNull(fields.time_seconds),
    rounds: numberOrNull(fields.rounds),
    reps: numberOrNull(fields.reps),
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
