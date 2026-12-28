import { addToDate } from './challengeWindow';
import type { ChallengeCreateValues } from './schemas/challenge';
import type { WodValues } from './schemas/wod';

// From the creation form to the request, and back for the fields the server
// refuses. Pure functions, free of the API types.

/** A sport of the catalogue, as far as the reference goes. */
export interface CatalogueSport {
  code: string;
  distance_mode: 'required' | 'none' | 'optional';
}

/**
 * Minimum session of the points' number of sessions, in minutes, by default
 * (API contract, `min_session_minutes`). Sent too when the number of sessions
 * is not chosen: the request type requires it, and the server takes it.
 */
export const DEFAULT_MIN_SESSION_MINUTES = 20;

/**
 * Minimum of week 1 of the elimination of a challenge created now, in meters
 * (README backend §2.3): the server freezes it on the challenge, which gives
 * it back as `elimination_first_week_minimum_meters`.
 */
export const ELIMINATION_FIRST_WEEK_MINIMUM_METERS = 1000;

/** The reference sport, by default. */
export const DEFAULT_REFERENCE_SPORT = 'run';

/** The reference of a challenge with the WOD alone (README §2, Q-U). */
export const CROSSFIT = 'crossfit';

/**
 * Sports the challenge may be run in: those whose distance is required or
 * none, never the free "other" (API contract, `reference_sport`). CrossFit
 * only as `kept`: the reference the challenge already has (admin settings),
 * or what the creation passes to offer it. Catalogue order.
 */
export function referenceSports<S extends CatalogueSport>(
  sports: readonly S[],
  kept?: string,
): S[] {
  return sports.filter(
    (sport) =>
      sport.distance_mode !== 'optional' && (sport.code === kept || sport.code !== CROSSFIT),
  );
}

/** The points' criteria that need a reference sport with a distance. */
const DISTANCE_CRITERIA: readonly string[] = [
  'longest_distance',
  'weekly_elevation',
  'fastest_run',
];

/**
 * Whether the reference sport has a distance: a sport without one offers
 * neither the cumulative distance, the total elevation gain, the elimination
 * in km, nor the points' criteria of `DISTANCE_CRITERIA` (API contract,
 * `reference_sport`). A code missing from the catalogue counts as one.
 */
export function referenceHasDistance(sports: readonly CatalogueSport[], code: string): boolean {
  return sports.find((sport) => sport.code === code)?.distance_mode !== 'none';
}

/**
 * The sports whose km count for something else than 1 km in the cumulative
 * distance (catalogue's `distance_factor`, ride 0.3); none in a challenge
 * whose reference sport is one of them (README of the API §2.4).
 */
export function weightedSports<S extends { code: string; distance_factor: number }>(
  sports: readonly S[],
  referenceSport: string,
): S[] {
  const weighted = sports.filter((sport) => sport.distance_factor !== 1);
  return weighted.some((sport) => sport.code === referenceSport) ? [] : weighted;
}

/**
 * The sports whose time counts at most their distance at a pace in the
 * cumulative time (catalogue's `max_pace_seconds_per_km`, walk 900 s/km);
 * none in a challenge whose reference sport is one of them (README of the
 * API §2.4 bis).
 */
export function cappedSports<S extends { code: string; max_pace_seconds_per_km: number | null }>(
  sports: readonly S[],
  referenceSport: string,
): (S & { max_pace_seconds_per_km: number })[] {
  const capped = sports.filter(
    (sport): sport is S & { max_pace_seconds_per_km: number } =>
      sport.max_pace_seconds_per_km !== null,
  );
  return capped.some((sport) => sport.code === referenceSport) ? [] : capped;
}

/** Whether a criterion of the points is offered, given the reference sport. */
export function criterionOffered(criterion: string, withDistance: boolean): boolean {
  return withDistance || !DISTANCE_CRITERIA.includes(criterion);
}

/**
 * The choices a reference sport without distance unchecks: the categories
 * and the points' criteria it does not offer, and the points themselves once
 * no criterion is left.
 */
export function withoutDistanceChoices<C extends string>(values: {
  points: boolean;
  points_criteria: readonly C[];
}) {
  const offered = values.points_criteria.filter((criterion) => criterionOffered(criterion, false));
  return {
    cumulative_distance: false,
    elimination: false,
    cumulative_elevation: false,
    points: values.points && offered.length > 0,
    points_criteria: offered,
  };
}

/**
 * Sports in the order the user reads them: by name in their language, the
 * free "other" sport last. `name` gives a sport's name.
 */
export function sortSportsByName<S extends { code: string }>(
  sports: readonly S[],
  name: (code: string) => string,
  locale: string,
): S[] {
  const rank = (sport: S) => (sport.code === 'other' ? 1 : 0);
  return [...sports].sort(
    (a, b) => rank(a) - rank(b) || name(a.code).localeCompare(name(b.code), locale),
  );
}

/** The choices of the categories, as the form holds them. */
export type CategoryChoices = Pick<
  ChallengeCreateValues,
  | 'cumulative_distance'
  | 'elimination'
  | 'elimination_step_km'
  | 'points'
  | 'points_criteria'
  | 'points_podium'
  | 'points_min_session_minutes'
  | 'cumulative_elevation'
>;

/**
 * The optional categories of a request (the cumulative time is always
 * there): only those chosen, X in meters (the elimination only when
 * `withElimination`: a reference sport with a distance), the minimum session
 * entered with the number of sessions alone (the default otherwise).
 */
export function challengeCategories(values: CategoryChoices, withElimination: boolean) {
  const stepKm = values.elimination_step_km;
  const podium = values.points_podium;
  const criteria = values.points_criteria;
  return {
    ...(values.cumulative_distance && { cumulative_distance: {} }),
    ...(values.elimination &&
      withElimination &&
      stepKm !== undefined && { elimination: { step_meters: Math.round(stepKm * 1000) } }),
    ...(values.points &&
      podium && {
        points: {
          criteria: [...criteria],
          podium: podium === '10' ? (10 as const) : (5 as const),
          min_session_minutes: criteria.includes('session_count')
            ? values.points_min_session_minutes
            : DEFAULT_MIN_SESSION_MINUTES,
        },
      }),
    ...(values.cumulative_elevation && { cumulative_elevation: {} }),
  };
}

/**
 * A WOD added while creating: the rank of its day in the challenge (0, its
 * first day), not its date, so it follows a change of dates (SC-WEB-450).
 */
export interface CreationWod {
  rank: number;
  wod: Omit<WodValues, 'day'>;
  /** Its fields the server refused, as the request names them, until it changes. */
  refused?: string[];
}

/** The WODs a challenge takes at its creation, at most (contract, SC-API-749). */
export const CREATION_WODS_MAX = 50;

/**
 * The WODs a validation_failed refused, by their place in the request, each
 * with its fields: `wods.1.duration_seconds` gives 1 → duration_seconds.
 */
export function refusedWodFields(serverFields: readonly string[]): Map<number, string[]> {
  const refused = new Map<number, string[]>();
  for (const serverField of serverFields) {
    const [, place, field] = /^wods\.(\d+)\.(.+)$/.exec(serverField) ?? [];
    if (place === undefined || field === undefined) continue;
    refused.set(Number(place), [...(refused.get(Number(place)) ?? []), field]);
  }
  return refused;
}

/** Week numbers in order, as ranges of weeks in a row: 2, 4, 5, 6 → [2, 2], [4, 6]. */
export function weekRanges(weeks: readonly number[]): [number, number][] {
  const ranges: [number, number][] = [];
  for (const week of weeks) {
    const last = ranges.at(-1);
    if (last && last[1] === week - 1) last[1] = week;
    else ranges.push([week, week]);
  }
  return ranges;
}

/**
 * Whether a WOD of a challenge being created no longer fits it (Q-AA): past
 * its last week once shortened, or before `today` (in its time zone) once
 * midnight passed. Its rank keeps it in its week and its day when the first
 * day moves.
 */
export function wodOutOfChallenge(
  { rank }: CreationWod,
  startDate: string,
  weeks: number,
  today: string,
): boolean {
  return rank >= weeks * 7 || addToDate(startDate, { days: rank }) < today;
}

/**
 * `wods` with the one at `index` changed: in its place among its day's, or
 * last of its new day once moved.
 */
export function changedCreationWods(
  wods: readonly CreationWod[],
  index: number,
  changed: CreationWod,
): CreationWod[] {
  return wods[index]?.rank === changed.rank
    ? wods.map((wod, position) => (position === index ? changed : wod))
    : [...wods.filter((_, position) => position !== index), changed];
}

/**
 * The creation request. The cumulative time is always there: only the
 * categories chosen are sent (`challengeCategories`); no distance factor,
 * fixed by the catalogue (README §2). The WODs go with a CrossFit challenge
 * only, in the order added, each on the first day plus its rank (Q-AA).
 */
export function challengeCreateRequest(
  values: ChallengeCreateValues,
  sports: readonly CatalogueSport[],
  wods: readonly CreationWod[] = [],
) {
  const categories = challengeCategories(
    values,
    referenceHasDistance(sports, values.reference_sport),
  );
  return {
    title: values.title,
    description: values.description,
    visibility: values.visibility,
    members_can_invite: values.members_can_invite,
    timezone: values.timezone,
    start_date: values.start_date,
    weeks: values.weeks,
    reference_sport: values.reference_sport,
    ...(Object.keys(categories).length > 0 && { categories }),
    ...(values.reference_sport === CROSSFIT &&
      wods.length > 0 && {
        wods: wods.map(({ rank, wod }) => ({
          ...wod,
          day: addToDate(values.start_date, { days: rank }),
        })),
      }),
  };
}

// The points' fields the server may refuse, with the form's.
const POINTS_FIELDS: Record<string, string> = {
  'categories.points.criteria': 'points_criteria',
  'categories.points.podium': 'points_podium',
  'categories.points.min_session_minutes': 'points_min_session_minutes',
};

/**
 * The form field of a field the server refused (`params.fields` of
 * validation_failed): "categories.elimination.step_meters" is X in km,
 * "categories.points.*" a setting of the points, "categories.cumulative_elevation"
 * the total elevation gain itself (it has no settings); the cumulative
 * distance and the elimination are refused as a whole too. Undefined for a
 * field the form lacks.
 */
export function formFieldOf(serverField: string): string | undefined {
  if (serverField === 'categories.elimination.step_meters') return 'elimination_step_km';
  // A category refused as a whole, under a reference sport without distance.
  const category = /^categories\.(cumulative_distance|elimination|cumulative_elevation)$/.exec(
    serverField,
  );
  if (category) return category[1];
  const points = POINTS_FIELDS[serverField];
  if (points) return points;
  return [
    'title',
    'description',
    'visibility',
    'members_can_invite',
    'timezone',
    'start_date',
    'weeks',
    'reference_sport',
  ].includes(serverField)
    ? serverField
    : undefined;
}
