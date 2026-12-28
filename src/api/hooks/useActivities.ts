import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { pageLimit, type PageSize } from '../../domain/pageSize';
import { useApiClient } from '../ApiClientContext';
import type { components } from '../generated/schema';
import { queryKeys } from '../queryKeys';

export type ActivityCreate = components['schemas']['ActivityCreate'];
export type Activity = components['schemas']['Activity'];
export type ActivityContribution = components['schemas']['ActivityContribution'];
export type ActivityLock = components['schemas']['ActivityLock'];
export type ActivitySummary = components['schemas']['ActivitySummary'];
export type ActivityWeekTotals = components['schemas']['ActivityWeek'];
export type ChallengeActivity = components['schemas']['ChallengeActivity'];

/**
 * The user's activities, of `sport` only when given, most recent first, page
 * by page (cursor) of `size` (each size cached on its own). Each one says
 * whether it is `locked`: its week has ended in a challenge where it counts.
 */
export function useMyActivities(sport: string | undefined, size: PageSize) {
  const client = useApiClient();
  return useInfiniteQuery({
    queryKey: queryKeys.activities.mine(sport, size),
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam, signal }) => {
      const { data } = await client.GET('/api/v1/me/activities', {
        params: { query: { cursor: pageParam, sport, limit: pageLimit(size) } },
        signal,
      });
      if (!data) throw new Error('Empty activity page');
      return data;
    },
    getNextPageParam: (page) => page.next_cursor ?? undefined,
  });
}

/**
 * One activity of the user, as their list gives it; 404 `activity_not_found`
 * otherwise. Never opened from the cache: its form takes its values once.
 */
export function useMyActivity(activityId: string) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.activities.one(activityId),
    gcTime: 0,
    queryFn: async ({ signal }) => {
      const { data } = await client.GET('/api/v1/activities/{activityId}', {
        params: { path: { activityId } },
        signal,
      });
      if (!data) throw new Error('Empty activity');
      return data;
    },
  });
}

/**
 * The user's activities started in `[from, to)`, every page, each with its
 * WOD results. Waits while a bound is not known.
 */
export function useMyActivitiesBetween(from: string | undefined, to: string | undefined) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.activities.between(from ?? '', to ?? ''),
    enabled: from !== undefined && to !== undefined,
    queryFn: async ({ signal }) => {
      const activities: Activity[] = [];
      let cursor: string | undefined;
      do {
        const { data } = await client.GET('/api/v1/me/activities', {
          params: { query: { from, to, cursor, limit: 100 } }, // the largest page
          signal,
        });
        if (!data) throw new Error('Empty activity page');
        activities.push(...data.items);
        cursor = data.next_cursor ?? undefined;
      } while (cursor);
      return activities;
    },
  });
}

/**
 * Until when a session of the user starting at `start` (ISO) may change: the
 * earliest lock of its week among the challenges where it counts, with that
 * challenge's time zone; null when it counts in none (204).
 */
export function useMyActivityLock(start: string) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.activities.lock(start),
    queryFn: async ({ signal }): Promise<ActivityLock | null> => {
      const { data, response } = await client.GET('/api/v1/me/activities/lock', {
        params: { query: { start } },
        signal,
      });
      if (response.status === 204) return null;
      if (!data) throw new Error('Empty activity lock');
      return data;
    },
  });
}

/**
 * The totals of the user's current week, day by day, and the number of
 * activities of each sport, weeks and days cut in `timeZone` (Monday to
 * Sunday). Waits while the zone is not known.
 */
export function useMyActivitySummary(timeZone: string | undefined) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.activities.summary(timeZone ?? ''),
    enabled: timeZone !== undefined,
    queryFn: async ({ signal }) => {
      const { data } = await client.GET('/api/v1/me/activities/summary', {
        params: { query: { tz: timeZone ?? '' } },
        signal,
      });
      if (!data) throw new Error('Empty activity summary');
      return data;
    },
  });
}

/**
 * The totals of the user's weeks holding an activity (of `sport` only when
 * given), most recent first, page by page (cursor), cut in `timeZone`. Waits
 * while the zone is not known.
 */
export function useMyActivityWeeks(timeZone: string | undefined, sport?: string) {
  const client = useApiClient();
  return useInfiniteQuery({
    queryKey: queryKeys.activities.weeks(timeZone ?? '', sport),
    enabled: timeZone !== undefined,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam, signal }) => {
      const { data } = await client.GET('/api/v1/me/activities/weeks', {
        params: { query: { tz: timeZone ?? '', sport, cursor: pageParam } },
        signal,
      });
      if (!data) throw new Error('Empty activity week page');
      return data;
    },
    getNextPageParam: (page) => page.next_cursor ?? undefined,
  });
}

/**
 * The activities of a participant started in the window of the challenge,
 * most recent first, page by page (cursor) of `size` (each size cached on its
 * own). Only the participants and the creators of the challenge may see
 * them: anyone else, or a user who never joined it, gets a 404.
 */
export function useParticipantActivities(challengeId: string, userId: string, size: PageSize) {
  const client = useApiClient();
  return useInfiniteQuery({
    queryKey: queryKeys.challenges.participantActivities(challengeId, userId, size),
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam, signal }) => {
      const { data } = await client.GET(
        '/api/v1/challenges/{challengeId}/participants/{userId}/activities',
        {
          params: {
            path: { challengeId, userId },
            query: { cursor: pageParam, limit: pageLimit(size) },
          },
          signal,
        },
      );
      if (!data) throw new Error('Empty activity page');
      return data;
    },
    getNextPageParam: (page) => page.next_cursor ?? undefined,
  });
}

/**
 * The activities of every participant of a challenge (abandoned ones
 * included), each with its author, started in its window, most recent first,
 * page by page (cursor) of `size` (each size cached on its own). Only the
 * participants and the creators may read them; anyone else gets a 404.
 */
export function useChallengeActivities(challengeId: string, size: PageSize) {
  const client = useApiClient();
  return useInfiniteQuery({
    queryKey: queryKeys.challenges.activities(challengeId, size),
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam, signal }) => {
      const { data } = await client.GET('/api/v1/challenges/{challengeId}/activities', {
        params: { path: { challengeId }, query: { cursor: pageParam, limit: pageLimit(size) } },
        signal,
      });
      if (!data) throw new Error('Empty activity page');
      return data;
    },
    getNextPageParam: (page) => page.next_cursor ?? undefined,
  });
}

/**
 * Statuses of an activity creation (`POST /activities`, or by an admin) that
 * record nothing: the next attempt may take a new idempotency key.
 */
export const REFUSED_FOR_GOOD: ReadonlySet<number> = new Set([400, 404, 422]);

/**
 * Records an activity. The idempotency key, chosen once per entry, goes
 * with every attempt: a request sent again records nothing more. Once
 * recorded, the activities, the challenges and their leaderboards reload with
 * it. Its errors are shown by the entry form, not the global banner.
 * `replayed`: the activity recorded first with this key, given back (200),
 * not this request's body. After any failure too, like a change: a WOD
 * entered elsewhere or a week locked meanwhile shows as it now is.
 */
export function useCreateActivity() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    meta: { handlesError: true },
    mutationFn: async ({
      activity,
      idempotencyKey,
    }: {
      activity: ActivityCreate;
      idempotencyKey: string;
    }) => {
      const { data, response } = await client.POST('/api/v1/activities', {
        params: { header: { 'Idempotency-Key': idempotencyKey } },
        body: activity,
      });
      if (!data) throw new Error('Empty activity response');
      return { activity: data, replayed: response.status === 200 };
    },
    // Not awaited: the outcome shows at once, however slow the reloads.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.activities.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.challenges.all });
    },
  });
}

/**
 * Replaces an activity of the user with what the form holds. Once replaced,
 * the activities, the challenges and their leaderboards reload with it. Its
 * errors are shown by the form.
 */
export function useUpdateActivity() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    meta: { handlesError: true },
    mutationFn: async ({
      activityId,
      activity,
    }: {
      activityId: string;
      activity: ActivityCreate;
    }) => {
      const { data } = await client.PATCH('/api/v1/activities/{activityId}', {
        params: { path: { activityId } },
        body: activity,
      });
      if (!data) throw new Error('Empty activity response');
      return data;
    },
    // After a refusal too: an activity found locked or gone shows as it now is.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.activities.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.challenges.all });
    },
  });
}

/**
 * Deletes an activity of the user: it stops counting at once. The
 * activities, the challenges and their leaderboards reload, after a refusal
 * too: an activity found locked or gone shows as it now is. Its errors are
 * shown next to the activity.
 */
export function useDeleteActivity() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    meta: { handlesError: true },
    mutationFn: async (activityId: string) => {
      await client.DELETE('/api/v1/activities/{activityId}', {
        params: { path: { activityId } },
      });
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.activities.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.challenges.all });
    },
  });
}
