// Time zone of an activity's start: an activity belongs to no challenge, but
// its start is read in the device's time zone, its equivalent shown in the
// one the user's ongoing challenges share, where it counts (owner's
// decision, 2026-11-30). The server then counts it in every ongoing
// challenge whose window holds it.

import { isUuid } from './uuid';

/** A challenge of the user, as far as the time zone of an entry goes. */
export interface ZonedChallenge {
  timezone: string;
  my_status: 'active' | 'abandoned' | null;
}

/**
 * The time zone the ongoing challenges where the user takes part share; the
 * device's otherwise (none, or several zones). Administration reads a
 * user's activities in it.
 */
export function activityTimeZone(
  ongoing: readonly ZonedChallenge[],
  deviceTimeZone: string,
): string {
  const zones = new Set(
    ongoing
      .filter((challenge) => challenge.my_status === 'active')
      .map((challenge) => challenge.timezone),
  );
  const [only] = zones;
  return zones.size === 1 && only !== undefined ? only : deviceTimeZone;
}

/**
 * The time zone an entry's equivalent is shown in: the one the ongoing
 * challenges where the user takes part share, when it is not the device's;
 * undefined otherwise (none, several, or the device's).
 */
export function challengeTimeZone(
  ongoing: readonly ZonedChallenge[],
  deviceTimeZone: string,
): string | undefined {
  const zone = activityTimeZone(ongoing, deviceTimeZone);
  return zone === deviceTimeZone ? undefined : zone;
}

/** A challenge of the user, as far as the exercises of an entry go. */
export interface ExerciseChallenge {
  reference_sport: string;
  /** The exercise of its elimination by repetitions; null without one. */
  exercise: string | null;
  starts_at: string;
  ends_at: string;
  my_status: 'active' | 'abandoned' | null;
}

/**
 * The exercises an entry of `sportCode` started at `start` takes
 * repetitions of, each once, in the order of the challenges: those of the
 * eliminations by repetitions where the user takes part, run in that sport,
 * whose window [starts_at, ends_at) holds the start (README backend §2.5).
 * The server refuses any other (unknown_exercise).
 */
export function offeredExercises(
  challenges: readonly ExerciseChallenge[],
  sportCode: string,
  start: Date,
): string[] {
  const at = start.getTime();
  const offered = challenges.flatMap((challenge) =>
    challenge.exercise !== null &&
    challenge.my_status === 'active' &&
    challenge.reference_sport === sportCode &&
    Date.parse(challenge.starts_at) <= at &&
    at < Date.parse(challenge.ends_at)
      ? [challenge.exercise]
      : [],
  );
  return [...new Set(offered)];
}

/** Whether an address parameter can be an activity id, checked before any request. */
export function isActivityId(value: unknown): value is string {
  return isUuid(value);
}

// A sport code of the catalogue, as the API accepts it in a filter.
const SPORT_CODE = /^[a-z][a-z0-9_]{0,31}$/;

/** Whether an address parameter can be a sport code, checked before any request. */
export function isSportCode(value: unknown): value is string {
  return typeof value === 'string' && SPORT_CODE.test(value);
}

/**
 * The sport "My activities" is filtered on: the one asked for in the address
 * when it is a sport code the user still has activities of (`sports`, once
 * known); every sport (`undefined`) otherwise, e.g. once the last activity of
 * that sport is deleted.
 */
export function keptSport(
  asked: unknown,
  sports: readonly { sport_code: string }[] | undefined,
): string | undefined {
  if (!isSportCode(asked)) return undefined;
  return sports && sports.every(({ sport_code }) => sport_code !== asked) ? undefined : asked;
}

// Sports in the order an entry offers them (mockups AjoutActivite and
// WebAjoutActivite, owner's decision of 2026-11-22).
const ENTRY_ORDER = [
  'run',
  'ride',
  'walk',
  'hike',
  'swim',
  'rowing',
  'roller',
  'xc_ski',
  'yoga',
  'climbing',
  'strength',
];

/**
 * The catalogue as an entry offers it: the sports of the mockups in their
 * order, then any other sport of the catalogue by its `name` in `locale`,
 * "other" last.
 */
export function sortSportsForEntry<S extends { code: string }>(
  sports: readonly S[],
  name: (code: string) => string,
  locale: string,
): S[] {
  const rank = (sport: S) => {
    if (sport.code === 'other') return ENTRY_ORDER.length + 1;
    const index = ENTRY_ORDER.indexOf(sport.code);
    return index === -1 ? ENTRY_ORDER.length : index;
  };
  return [...sports].sort(
    (a, b) => rank(a) - rank(b) || name(a.code).localeCompare(name(b.code), locale),
  );
}

/** An entry as sent, or an activity as recorded: what the user types. */
interface EntryFields {
  sport_code: string;
  sport_label?: string | null;
  started_at: string;
  duration_seconds: number;
  distance_meters?: number | null;
  elevation_gain_meters?: number | null;
  repetitions?: readonly { exercise: string; repetitions: number }[];
}

// The same repetitions by exercise, in any order (left out or none alike).
function sameRepetitions(recorded: EntryFields, entry: EntryFields): boolean {
  const kept = recorded.repetitions ?? [];
  const sent = entry.repetitions ?? [];
  const counts = new Map(kept.map(({ exercise, repetitions }) => [exercise, repetitions]));
  return (
    kept.length === sent.length &&
    sent.every(({ exercise, repetitions }) => counts.get(exercise) === repetitions)
  );
}

/**
 * Whether the activity the server recorded holds `entry`: same sport, label,
 * start, duration, distance, elevation gain (left out or null alike) and
 * repetitions.
 */
export function holdsEntry(recorded: EntryFields, entry: EntryFields): boolean {
  return (
    recorded.sport_code === entry.sport_code &&
    (recorded.sport_label ?? null) === (entry.sport_label ?? null) &&
    Date.parse(recorded.started_at) === Date.parse(entry.started_at) &&
    recorded.duration_seconds === entry.duration_seconds &&
    (recorded.distance_meters ?? null) === (entry.distance_meters ?? null) &&
    (recorded.elevation_gain_meters ?? null) === (entry.elevation_gain_meters ?? null) &&
    sameRepetitions(recorded, entry)
  );
}
