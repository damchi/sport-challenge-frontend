import type { AdminActionFilters } from '../domain/adminActions';
import type { AdminChallengeFilters } from '../domain/adminChallenges';

// Query keys of the whole app, in one place. They are hierarchical: invalidating
// a key also invalidates every key that starts with it (a challenge, then its
// leaderboards). Each ticket adds the keys of its hooks.

export const queryKeys = {
  me: ['me'] as const,
  sports: ['sports'] as const,
  exercises: {
    // The base catalogue, the same for everyone.
    base: ['exercises', 'base'] as const,
    // The user's own exercises.
    mine: ['exercises', 'mine'] as const,
  },
  activities: {
    // Reloaded once an activity is recorded, changed or deleted.
    all: ['activities'] as const,
    // Of one sport, or of every sport (`undefined`).
    // One cache per page size (10, 50, all).
    mine: (sport: string | undefined, size: string) =>
      ['activities', 'mine', sport ?? 'all', size] as const,
    one: (activityId: string) => ['activities', 'one', activityId] as const,
    // Every zone's summary: it also counts the challenges joined, so joining,
    // accepting an invitation or deleting a challenge reloads it.
    summaries: ['activities', 'summary'] as const,
    // Weeks and days cut in `timeZone`.
    summary: (timeZone: string) => ['activities', 'summary', timeZone] as const,
    weeks: (timeZone: string, sport?: string) =>
      ['activities', 'weeks', timeZone, sport ?? 'all'] as const,
    // Started in `[from, to)`.
    between: (from: string, to: string) => ['activities', 'between', from, to] as const,
    // Until when a session starting at `start` (ISO) may change.
    lock: (start: string) => ['activities', 'lock', start] as const,
  },
  invitations: {
    // The preview of a link; the token stays in memory only (gcTime 0).
    open: (token: string) => ['invitations', 'open', token] as const,
  },
  challenges: {
    all: ['challenges'] as const,
    // One cache per page size (10, 50, all).
    list: (scope: string, status: string | undefined, size: string) =>
      ['challenges', 'list', scope, status ?? 'all', size] as const,
    detail: (challengeId: string) => ['challenges', challengeId] as const,
    // One cache per page size; an object, so that it never reads as a user id.
    participants: (challengeId: string, size: string) =>
      ['challenges', challengeId, 'participants', { size }] as const,
    wods: (challengeId: string) => ['challenges', challengeId, 'wods'] as const,
    leaderboard: (challengeId: string) => ['challenges', challengeId, 'leaderboard'] as const,
    // One category (one division of the WOD), one cache per page size, under the
    // leaderboard: invalidating it reloads them too. Their data is paged (infinite
    // query), not a whole Leaderboard: never read them by the leaderboard's prefix.
    // The overall ranking is one of them (category "overall"); a week of a
    // category has its own cache too.
    leaderboardCategory: (
      challengeId: string,
      category: string,
      size: string,
      division?: string,
      week?: number,
    ) => ['challenges', challengeId, 'leaderboard', category, { size, division, week }] as const,
    // Each ranking of a WOD, by division and page size, under the leaderboard: they
    // reload with it. Not a category: never read them by the leaderboard's prefix.
    wodLeaderboard: (challengeId: string, wodId: string, division: string, size: string) =>
      ['challenges', challengeId, 'leaderboard', 'wod-ranking', wodId, { division, size }] as const,
    // Where the grand prix points of a participant come from, under the
    // leaderboard: it reloads with it, so that both always add up. Not a
    // category either: never read it by the leaderboard's prefix.
    participantPoints: (challengeId: string, userId: string) =>
      ['challenges', challengeId, 'leaderboard', 'breakdown', userId] as const,
    // The weeks of a participant in a category, under the leaderboard too.
    participantWeeks: (challengeId: string, userId: string, category: string) =>
      ['challenges', challengeId, 'leaderboard', 'weeks', userId, category] as const,
    // Under the challenge: it reloads with the challenges once an activity changes.
    participantActivities: (challengeId: string, userId: string, size: string) =>
      ['challenges', challengeId, 'participants', userId, 'activities', size] as const,
    // Every participant's: under the challenge as well.
    activities: (challengeId: string, size: string) =>
      ['challenges', challengeId, 'activities', size] as const,
  },
  admin: {
    // Stale at once (useAdminStats): read again on each opening of the dashboard.
    stats: ['admin', 'stats'] as const,
    challenges: {
      // One cache per filters and page size; objects, never read as an id.
      list: (filters: AdminChallengeFilters, size: string) =>
        ['admin', 'challenges', 'list', filters, { size }] as const,
      detail: (challengeId: string) => ['admin', 'challenges', challengeId] as const,
    },
    activity: (activityId: string) => ['admin', 'activities', activityId] as const,
    users: {
      // The search (maybe an e-mail) stays in the memory cache, never stored.
      list: (q: string | undefined, size: string, notInChallengeId?: string) =>
        ['admin', 'users', 'list', { q, size, notInChallengeId }] as const,
      detail: (userId: string) => ['admin', 'users', userId] as const,
      challenges: (userId: string, size: string) =>
        ['admin', 'users', userId, 'challenges', size] as const,
      activities: (userId: string, size: string) =>
        ['admin', 'users', userId, 'activities', size] as const,
      // Started in `[from, to)`.
      activitiesBetween: (userId: string, from: string, to: string) =>
        ['admin', 'users', userId, 'activities', 'between', from, to] as const,
    },
    // One cache per filters and page size; objects, never read as an id.
    actions: (filters: AdminActionFilters, size: string) =>
      ['admin', 'actions', filters, { size }] as const,
  },
};
