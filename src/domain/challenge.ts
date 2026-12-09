// Challenge types of the domain, shared with the mobile app in V2.

import { CROSSFIT } from './challengeCreate';
import { isCalendarDate, localDate, weekDays } from './challengeWindow';
import { isUuid } from './uuid';

/** Which challenges a list shows: those I created or joined (the default), or the public ones. */
export type ChallengeScope = 'public' | 'mine';
export const CHALLENGE_SCOPES: readonly ChallengeScope[] = ['mine', 'public'];

/** Status filter of a list; the server computes each challenge's status. */
export type ChallengeStatus = 'upcoming' | 'ongoing' | 'finished';
export const CHALLENGE_STATUSES: readonly ChallengeStatus[] = ['upcoming', 'ongoing', 'finished'];

export function isChallengeScope(value: unknown): value is ChallengeScope {
  return CHALLENGE_SCOPES.includes(value as ChallengeScope);
}

export function isChallengeStatus(value: unknown): value is ChallengeStatus {
  return CHALLENGE_STATUSES.includes(value as ChallengeStatus);
}

/** Whether an address parameter can be a challenge id, checked before any request. */
export function isChallengeId(value: unknown): value is string {
  return isUuid(value);
}

/**
 * Challenge ids of a comma-separated server parameter (`last_creator`'s
 * `challenges`): only valid ids, each once.
 */
export function challengeIdList(value: string | undefined): string[] {
  const ids = (value ?? '').split(',').map((id) => id.trim());
  return [...new Set(ids.filter(isChallengeId))];
}

/** Whether an address parameter can be a user id, checked before any request. */
export function isUserId(value: unknown): value is string {
  return isUuid(value);
}

/**
 * The user's role in a challenge, as the server gives it (my_role); the
 * contract's enum is the reference (src/domain does not import src/api).
 */
export type ChallengeRole = 'creator' | 'participant' | 'abandoned' | 'invited' | 'outsider';

/**
 * Whether the user may open the activities of a participant, or of all of
 * them: the creators and the participants, abandoned ones included, as the
 * contract says (listParticipantActivities, listChallengeActivities); anyone
 * else gets a 404 there.
 */
export function canSeeParticipantActivities(role: ChallengeRole): boolean {
  return role === 'creator' || role === 'participant' || role === 'abandoned';
}

/** Whether the user may open the program: a CrossFit challenge's, for its members (listWods). */
export function hasProgram(challenge: {
  reference_sport: string;
  my_role: ChallengeRole;
}): boolean {
  return challenge.reference_sport === CROSSFIT && canSeeParticipantActivities(challenge.my_role);
}

/** The weeks of a challenge that have started: up to the current one, all of them once finished. */
export function startedWeeks<Week extends { number: number }>(challenge: {
  status: ChallengeStatus;
  current_week: number | null;
  weeks: Week[];
}): Week[] {
  const { status, current_week, weeks } = challenge;
  if (status === 'finished') return weeks;
  // Null before the start too: no week is open yet.
  return weeks.filter(({ number }) => current_week !== null && number <= current_week);
}

/**
 * The weeks of the program the user may open: up to the current one, and the
 * next ones for a creator, who prepares them; all of them once finished. The
 * server filters the WODs (listWods); an admin who takes part gets those of
 * the next weeks too, not shown here.
 */
export function programWeeks<Week extends { number: number }>(challenge: {
  my_role: ChallengeRole;
  status: ChallengeStatus;
  current_week: number | null;
  weeks: Week[];
}): Week[] {
  return challenge.my_role === 'creator' ? challenge.weeks : startedWeeks(challenge);
}

/** The week of the program to open first, kept in the history entry (`{ week }`). */
export function readProgramWeek(state: unknown): number | undefined {
  if (typeof state !== 'object' || state === null || !('week' in state)) return undefined;
  return typeof state.week === 'number' ? state.week : undefined;
}

/**
 * The day ("YYYY-MM-DD") of the WOD an admin just changed or added, kept in the
 * history entry (`{ changedWod }` or `{ addedWod }`).
 */
export function readWodDay(state: unknown, key: 'changedWod' | 'addedWod'): string | undefined {
  if (typeof state !== 'object' || state === null) return undefined;
  const day: unknown = Reflect.get(state, key);
  return typeof day === 'string' && isCalendarDate(day) ? day : undefined;
}

/** The week a calendar day of the challenge is in, in its time zone. */
function weekContaining<Week extends { starts_at: string; ends_at: string }>(
  challenge: { weeks: readonly Week[]; timezone: string },
  day: string,
): Week | undefined {
  const { weeks, timezone } = challenge;
  return weeks.find((week) => weekDays(week, timezone).includes(day));
}

/** The number of the week a calendar day of the challenge is in, in its time zone. */
export function weekOfDay(
  challenge: { weeks: { number: number; starts_at: string; ends_at: string }[]; timezone: string },
  day: string,
): number | undefined {
  return weekContaining(challenge, day)?.number;
}

/**
 * Whether its creators may still change a WOD at `now`: while every part is
 * `editable`, which the server sets to false once a part is scored or once the
 * week of the WOD is locked. `editable` does not tell them apart: a scored WOD
 * keeps its descriptions until its week locks (`locks_at`, decision of
 * 2026-12-09).
 */
export function isWodChangeable(
  wod: { day: string; parts: readonly { editable: boolean }[] },
  challenge: {
    weeks: { starts_at: string; ends_at: string; locks_at: string }[];
    timezone: string;
  },
  now: Date,
): boolean {
  if (wod.parts.every((part) => part.editable)) return true;
  const week = weekContaining(challenge, wod.day);
  return week !== undefined && now < new Date(week.locks_at);
}

type ChallengeDays = { weeks: { starts_at: string; ends_at: string }[]; timezone: string };

/**
 * The days of the challenge without a WOD yet (`wods`: one per day at most),
 * past ones included: those an admin may give a WOD (README backend §2.12).
 */
export function freeWodDays(challenge: ChallengeDays, wods: readonly { day: string }[]): string[] {
  const { weeks, timezone } = challenge;
  return weeks
    .flatMap((week) => weekDays(week, timezone))
    .filter((day) => !wods.some((wod) => wod.day === day));
}

/**
 * The days of the week of `day` without another WOD: those an admin may move a
 * WOD to once a part is not editable, scored or in a locked week (README
 * backend §2.12, decision of 2026-12-04). None for a day out of the challenge.
 */
export function freeWodDaysOfWeek(
  challenge: ChallengeDays,
  wods: readonly { day: string }[],
  day: string,
): string[] {
  const { weeks, timezone } = challenge;
  const week = weeks.find((candidate) => weekDays(candidate, timezone).includes(day));
  return week ? freeWodDays({ weeks: [week], timezone }, wods) : [];
}

/**
 * The days a creator may add a WOD to at `now`: the free ones not past in the
 * time zone of the challenge, today included (decision of 2026-12-02).
 */
export function wodDays(
  challenge: ChallengeDays,
  wods: readonly { day: string }[],
  now: Date,
): string[] {
  const today = localDate(now, challenge.timezone);
  return freeWodDays(challenge, wods).filter((day) => day >= today);
}

/** An action of the challenge page's menu. */
export type ChallengeAction = 'edit' | 'delete' | 'abandon';

/**
 * The actions of the user's role in a challenge, read from the server's
 * my_role, my_status and status: a creator edits and deletes; an active
 * participant (creator included) abandons a challenge not finished yet
 * (decision of 2026-11-20: the contract has no can_abandon).
 */
export function challengeActions(challenge: {
  my_role: ChallengeRole;
  my_status: 'active' | 'abandoned' | null;
  status: ChallengeStatus;
}): ChallengeAction[] {
  const actions: ChallengeAction[] = [];
  if (challenge.my_role === 'creator') actions.push('edit', 'delete');
  if (challenge.my_status === 'active' && challenge.status !== 'finished') actions.push('abandon');
  return actions;
}

/** Distance factors by sport code, as the contract gives them. */
export type DistanceFactors = Record<string, number>;

/**
 * The distance factors a challenge shows: those of its total distance, else
 * those of its points when a criterion uses them (the longest session by
 * distance), else none.
 */
export function shownFactors(
  categories: readonly {
    type: string;
    params: { factors?: DistanceFactors; criteria?: readonly string[] };
  }[],
): DistanceFactors | undefined {
  const distance = categories.find((category) => category.type === 'cumulative_distance');
  if (distance) return distance.params.factors;
  const points = categories.find((category) => category.type === 'points')?.params;
  return points?.criteria?.includes('longest_distance') ? points.factors : undefined;
}
