// Challenge types of the domain, shared with the mobile app in V2.

import { CROSSFIT } from './challengeCreate';
import { localDate, weekDays } from './challengeWindow';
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
 * The name of the WOD an admin just changed or added (« Fran », « AMRAP 15 min
 * du mardi 8 déc. »), kept in the history entry (`{ changedWod }` or
 * `{ addedWod }`): shown as text, 1 to 200 characters.
 */
export function readWodName(state: unknown, key: 'changedWod' | 'addedWod'): string | undefined {
  if (typeof state !== 'object' || state === null) return undefined;
  const name: unknown = Reflect.get(state, key);
  return typeof name === 'string' && name.length > 0 && name.length <= 200 ? name : undefined;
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
 * Whether the reader may enter or change WOD results of this week at `now`,
 * from the server's fields (README §2, Activités): an active participant, the
 * week started and not locked yet.
 */
export function wodResultsOpen(
  challenge: { my_status: string | null },
  week: { starts_at: string; locks_at: string },
  now: Date,
): boolean {
  return (
    challenge.my_status === 'active' &&
    new Date(week.starts_at) <= now &&
    now < new Date(week.locks_at)
  );
}

/**
 * The week of a WOD whose result the reader may enter at `now`: open to them
 * (wodResultsOpen), no result entered. Undefined otherwise.
 */
export function weekToValidate<
  Week extends { starts_at: string; ends_at: string; locks_at: string },
>(
  challenge: { my_status: string | null; weeks: readonly Week[]; timezone: string },
  wod: { day: string; my_result_activity_id: string | null },
  now: Date,
): Week | undefined {
  if (wod.my_result_activity_id !== null) return undefined;
  const week = weekContaining(challenge, wod.day);
  return week && wodResultsOpen(challenge, week, now) ? week : undefined;
}

type ChallengeDays = { weeks: { starts_at: string; ends_at: string }[]; timezone: string };

/**
 * Every day of the challenge, past ones included: those an admin may give a
 * WOD, a day taking several (README backend §2.5 and §2.12, Q-M).
 */
export function everyWodDay(challenge: ChallengeDays): string[] {
  const { weeks, timezone } = challenge;
  return weeks.flatMap((week) => weekDays(week, timezone));
}

/**
 * The days a creator may add a WOD to at `now`: those not past in the time
 * zone of the challenge, today included (decision of 2026-12-02), with WODs
 * or not (Q-M).
 */
export function wodDays(challenge: ChallengeDays, now: Date): string[] {
  const today = localDate(now, challenge.timezone);
  return everyWodDay(challenge).filter((day) => day >= today);
}

type MyStatus = 'active' | 'abandoned' | null;

/** Whether the user may add an activity from the challenge: an active participant, while it is ongoing. */
export function canAddActivity(challenge: {
  my_status: MyStatus;
  status: ChallengeStatus;
}): boolean {
  return challenge.my_status === 'active' && challenge.status === 'ongoing';
}

/** Whether the participants link to their activities: no one has any before the start. */
export function linksToParticipantActivities(challenge: {
  my_role: ChallengeRole;
  status: ChallengeStatus;
}): boolean {
  return canSeeParticipantActivities(challenge.my_role) && challenge.status !== 'upcoming';
}

/**
 * Whether the user may make `participant` a creator or exclude them: a
 * creator, of an active participant who is not one. The server refuses both on
 * a finished challenge (challenge_ended).
 */
export function canManageParticipant(
  challenge: { my_role: ChallengeRole; status: ChallengeStatus },
  participant: { status: 'active' | 'abandoned'; is_creator: boolean },
): boolean {
  return (
    challenge.my_role === 'creator' &&
    challenge.status !== 'finished' &&
    participant.status === 'active' &&
    !participant.is_creator
  );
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
  my_status: MyStatus;
  status: ChallengeStatus;
}): ChallengeAction[] {
  const actions: ChallengeAction[] = [];
  if (challenge.my_role === 'creator') actions.push('edit', 'delete');
  if (challenge.my_status === 'active' && challenge.status !== 'finished') actions.push('abandon');
  return actions;
}
