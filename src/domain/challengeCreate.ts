import type { ChallengeCreateValues } from './schemas/challenge';

// From the creation form to the request, and back for the fields the server
// refuses. Pure functions, free of the API types.

/** A sport of the catalogue, as far as the reference and the factors go. */
export interface CatalogueSport {
  code: string;
  distance_mode: 'required' | 'none' | 'optional';
  /** Suggested factor, against the run; null for a sport without distance. */
  suggested_factor: number | null;
  /** Codes of its exercises, in display order (the elimination by repetitions). */
  exercises?: readonly string[];
}

/**
 * Minimum session of the points' number of sessions, in minutes, by default
 * (API contract, `min_session_minutes`). Sent too when the number of sessions
 * is not chosen: the request type requires it, and the server takes it.
 */
export const DEFAULT_MIN_SESSION_MINUTES = 20;

/** The sport whose distances every other is brought back to, by default. */
export const DEFAULT_REFERENCE_SPORT = 'run';

/**
 * Sports the server refuses as the reference for now, though in the
 * catalogue: CrossFit, until its new challenge (decision of 2026-11-30, API
 * contract, `reference_sport`).
 */
const UNOFFERED_REFERENCE_SPORTS: readonly string[] = ['crossfit'];

/**
 * Sports the challenge may be run in: those whose distance is required or
 * none, never the free "other" nor one of `UNOFFERED_REFERENCE_SPORTS` (API
 * contract, `reference_sport`), but for `kept`, the reference the challenge
 * already has (admin settings), so the selector shows it. Catalogue order.
 */
export function referenceSports<S extends CatalogueSport>(
  sports: readonly S[],
  kept?: string,
): S[] {
  return sports.filter(
    (sport) =>
      sport.distance_mode !== 'optional' &&
      (sport.code === kept || !UNOFFERED_REFERENCE_SPORTS.includes(sport.code)),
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

/** The exercises of the reference sport, those its elimination by repetitions may count. */
export function referenceExercises(
  sports: readonly CatalogueSport[],
  code: string,
): readonly string[] {
  return sports.find((sport) => sport.code === code)?.exercises ?? [];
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
 * Suggested factor of a sport brought back to the reference, the backend's
 * rule: min(1, factor / factor of the reference), two decimals (half up),
 * never under 0.1. The catalogue's factors are against the run. Computed in
 * hundredths, in integers, as the backend does, so the rounding is the same.
 * A reference without a positive factor counts as ×1, as in the backend
 * (`referenceFactors`): the catalogue gives one to every reference sport.
 */
export function relativeFactor(factor: number, referenceFactor: number): number {
  const hundredths = Math.round(factor * 100);
  const referenceHundredths = Math.round(referenceFactor * 100);
  const reference = referenceHundredths > 0 ? referenceHundredths : 100;
  // Half up: floor(100 f / ref + 1/2).
  const ratio = Math.floor((200 * hundredths + reference) / (2 * reference));
  return Math.min(Math.max(ratio, 10), 100) / 100;
}

/** A sport whose factor the creator may change, with its suggestion. */
export interface FactorSport {
  code: string;
  suggested: number;
}

/**
 * Sports whose factor the creator may change: those with a distance, but the
 * reference, which always counts ×1 (API contract). Catalogue order.
 */
export function factorSports(sports: readonly CatalogueSport[], reference: string): FactorSport[] {
  const referenceFactor = sports.find((sport) => sport.code === reference)?.suggested_factor ?? 1;
  return sports.flatMap(({ code, suggested_factor: factor }) =>
    factor === null || code === reference
      ? []
      : [{ code, suggested: relativeFactor(factor, referenceFactor) }],
  );
}

/**
 * The factors once the reference changes from `from` to `to`: a factor still
 * at its former suggestion, never set, or the former reference's (which had
 * no field) takes the new one; a factor the creator changed stays as they
 * set it. Only the changed entries are given.
 */
export function rebaseFactors(
  factors: Readonly<Record<string, number>>,
  sports: readonly CatalogueSport[],
  from: string,
  to: string,
): Record<string, number> {
  const before = new Map(factorSports(sports, from).map((sport) => [sport.code, sport.suggested]));
  const changes: Record<string, number> = {};
  for (const { code, suggested } of factorSports(sports, to)) {
    const current = factors[code];
    if (current === undefined || code === from || current === before.get(code)) {
      if (current !== suggested) changes[code] = suggested;
    }
  }
  return changes;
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

/**
 * Whether the distance factors count: for the cumulative distance and for
 * the points' longest session by distance (API contract, `distance_factors`).
 */
export function usesDistanceFactors(values: {
  cumulative_distance: boolean;
  points: boolean;
  points_criteria: readonly string[];
}): boolean {
  return (
    values.cumulative_distance ||
    (values.points && values.points_criteria.includes('longest_distance'))
  );
}

/** The choices of the categories, as the form holds them. */
export type CategoryChoices = Pick<
  ChallengeCreateValues,
  | 'cumulative_distance'
  | 'elimination'
  | 'elimination_step_km'
  | 'elimination_exercise'
  | 'elimination_step_repetitions'
  | 'points'
  | 'points_criteria'
  | 'points_podium'
  | 'points_min_session_minutes'
  | 'cumulative_elevation'
>;

/**
 * The optional categories of a request (the cumulative time is always
 * there): only those chosen, X in meters (in repetitions of the exercise
 * under a reference sport without distance, `withDistance` false), the
 * minimum session entered with the number of sessions alone (the default
 * otherwise).
 */
export function challengeCategories(values: CategoryChoices, withDistance: boolean) {
  const stepKm = values.elimination_step_km;
  const exercise = values.elimination_exercise;
  const stepRepetitions = values.elimination_step_repetitions;
  const podium = values.points_podium;
  const criteria = values.points_criteria;
  return {
    ...(values.cumulative_distance && { cumulative_distance: {} }),
    ...(values.elimination &&
      withDistance &&
      stepKm !== undefined && { elimination: { step_meters: Math.round(stepKm * 1000) } }),
    ...(values.elimination &&
      !withDistance &&
      exercise &&
      stepRepetitions !== undefined && {
        elimination: { exercise, step_repetitions: stepRepetitions },
      }),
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
 * The creation request. The cumulative time is always there: only the
 * categories chosen are sent (`challengeCategories`). The factors go with the categories that use
 * them, and only those the creator changed from the suggestions brought back
 * to the reference.
 */
export function challengeCreateRequest(
  values: ChallengeCreateValues,
  sports: readonly CatalogueSport[],
) {
  const suggested = new Map(
    factorSports(sports, values.reference_sport).map((sport) => [sport.code, sport.suggested]),
  );
  const changed = usesDistanceFactors(values)
    ? Object.entries(values.factors).filter(
        ([code, factor]) => suggested.has(code) && suggested.get(code) !== factor,
      )
    : [];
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
    ...(changed.length > 0 && { distance_factors: Object.fromEntries(changed) }),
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
 * (".exercise" and ".step_repetitions" its exercise and X in repetitions),
 * "categories.points.*" a setting of the points, "categories.cumulative_elevation"
 * the total elevation gain itself (it has no settings), "distance_factors.ride" a
 * factor, "distance_factors" the factors as a whole; the cumulative distance and
 * the elimination are refused as a whole too. Undefined for a field
 * the form lacks.
 */
export function formFieldOf(serverField: string): string | undefined {
  if (serverField === 'categories.elimination.step_meters') return 'elimination_step_km';
  if (serverField === 'categories.elimination.exercise') return 'elimination_exercise';
  if (serverField === 'categories.elimination.step_repetitions') {
    return 'elimination_step_repetitions';
  }
  // A category refused as a whole, under a reference sport without distance.
  const category = /^categories\.(cumulative_distance|elimination|cumulative_elevation)$/.exec(
    serverField,
  );
  if (category) return category[1];
  const points = POINTS_FIELDS[serverField];
  if (points) return points;
  if (serverField === 'distance_factors') return 'factors';
  if (serverField.startsWith('distance_factors.')) {
    return `factors.${serverField.slice('distance_factors.'.length)}`;
  }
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
