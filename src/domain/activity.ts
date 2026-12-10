// Time zone of an activity's start: an activity belongs to no challenge, but
// its start is read in the device's time zone, its equivalent shown in the
// one the user's ongoing challenges share, where it counts (owner's
// decision, 2026-11-30). The server then counts it in every challenge
// whose window holds it.

import { CROSSFIT } from './challengeCreate';
import { localDate } from './challengeWindow';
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

/**
 * The CrossFit challenges a session started at `start` counts in: the user
 * takes part and their window, its end excluded, holds it, even once finished.
 */
export function crossfitChallengesAt<
  Challenge extends Pick<ZonedChallenge, 'my_status'> & {
    reference_sport: string;
    starts_at: string;
    ends_at: string;
  },
>(challenges: readonly Challenge[], start: Date): Challenge[] {
  return challenges.filter(
    (challenge) =>
      challenge.reference_sport === CROSSFIT &&
      challenge.my_status === 'active' &&
      weekAt([challenge], start) !== undefined,
  );
}

/**
 * A session's WODs: its part scores and its typed WODs' results alike (a
 * WOD has one or the other, never both).
 */
function sessionWods<Wod>(session: {
  scores?: readonly Wod[];
  wod_results?: readonly Wod[];
}): Wod[] {
  return [...(session.scores ?? []), ...(session.wod_results ?? [])];
}

/**
 * The WODs of a challenge these sessions already carry, by part scores or a
 * typed WOD's result, each with the start of its session: a WOD is carried
 * once only, whatever the day of its session (README backend §2.5, Q3).
 */
export function carriedWods(
  sessions: readonly {
    started_at: string;
    scores?: readonly { challenge_id: string; wod_id: string }[];
    wod_results?: readonly { challenge_id: string; wod_id: string }[];
  }[],
  challengeId: string,
): Map<string, string> {
  const carried = new Map<string, string>();
  for (const session of sessions) {
    for (const { challenge_id, wod_id } of sessionWods(session)) {
      if (challenge_id === challengeId && !carried.has(wod_id)) {
        carried.set(wod_id, session.started_at);
      }
    }
  }
  return carried;
}

/**
 * Finds the WOD of a challenge that a session of the same day as `start`, in
 * the challenge's `timeZone`, already carries, by part scores or a typed
 * WOD's result, and returns its day with the start of that session: one
 * session a day carries a WOD of a challenge, the others count for the
 * attendance only (README backend §2.5, Q3).
 */
export function wodOfTheDay(
  sessions: readonly {
    started_at: string;
    scores?: readonly { challenge_id: string; day: string }[];
    wod_results?: readonly { challenge_id: string; day: string }[];
  }[],
  challengeId: string,
  start: Date,
  timeZone: string,
): { day: string; startedAt: string } | undefined {
  const startDay = localDate(start, timeZone);
  for (const session of sessions) {
    const wod = sessionWods(session).find(({ challenge_id }) => challenge_id === challengeId);
    if (wod && localDate(new Date(session.started_at), timeZone) === startDay) {
      return { day: wod.day, startedAt: session.started_at };
    }
  }
  return undefined;
}

/** The week, or window, of the API that holds an instant, its end excluded. */
export function weekAt<Week extends { starts_at: string; ends_at: string }>(
  weeks: readonly Week[],
  instant: Date,
): Week | undefined {
  return weeks.find(
    ({ starts_at, ends_at }) => new Date(starts_at) <= instant && instant < new Date(ends_at),
  );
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
}

/**
 * Whether the activity the server recorded holds `entry`: same sport, label,
 * start, duration, distance and elevation gain (left out or null alike).
 */
export function holdsEntry(recorded: EntryFields, entry: EntryFields): boolean {
  return (
    recorded.sport_code === entry.sport_code &&
    (recorded.sport_label ?? null) === (entry.sport_label ?? null) &&
    Date.parse(recorded.started_at) === Date.parse(entry.started_at) &&
    recorded.duration_seconds === entry.duration_seconds &&
    (recorded.distance_meters ?? null) === (entry.distance_meters ?? null) &&
    (recorded.elevation_gain_meters ?? null) === (entry.elevation_gain_meters ?? null)
  );
}

/** The values of a WOD score, as recorded: null when not entered. */
export interface RecordedScore {
  part_id: string;
  rx: boolean;
  time_seconds: number | null;
  rounds: number | null;
  reps: number | null;
  calories: number | null;
  load: number | null;
  height_distance_meters: number | null;
}

/**
 * The WOD scores an activity carries, as a change sends them back: a value
 * not entered is left out (undefined, never written in the request).
 */
export function scoresToKeep(scores: readonly RecordedScore[]) {
  return scores.map((score) => ({
    part_id: score.part_id,
    rx: score.rx,
    time_seconds: score.time_seconds ?? undefined,
    rounds: score.rounds ?? undefined,
    reps: score.reps ?? undefined,
    calories: score.calories ?? undefined,
    load: score.load ?? undefined,
    height_distance_meters: score.height_distance_meters ?? undefined,
  }));
}

/** The values of a typed WOD's result, as recorded: null when not entered. */
export interface RecordedResult {
  wod_id: string;
  rx: boolean;
  time_seconds: number | null;
  rounds: number | null;
  reps: number | null;
}

/**
 * The typed WOD results an activity carries, as a change sends them back: a
 * value not entered is left out (undefined, never written in the request).
 */
export function resultsToKeep(results: readonly RecordedResult[]) {
  return results.map((result) => ({
    wod_id: result.wod_id,
    rx: result.rx,
    time_seconds: result.time_seconds ?? undefined,
    rounds: result.rounds ?? undefined,
    reps: result.reps ?? undefined,
  }));
}
