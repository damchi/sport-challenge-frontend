import {
  hashKey,
  type InfiniteData,
  type QueryClient,
  type QueryKey,
  useInfiniteQuery,
  type UseInfiniteQueryResult,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';
import type { ChallengeScope, ChallengeStatus } from '../../domain/challenge';
import { pageLimit, type PageSize } from '../../domain/pageSize';
import { useApiClient } from '../ApiClientContext';
import { ApiError } from '../errors';
import type { components } from '../generated/schema';
import { isInvalidCursor, staleTimes } from '../queryClient';
import { queryKeys } from '../queryKeys';

export type ChallengeSummary = components['schemas']['ChallengeSummary'];
export type ChallengeCreate = components['schemas']['ChallengeCreate'];
export type ChallengeDetail = components['schemas']['ChallengeDetail'];
export type ChallengeUpdate = components['schemas']['ChallengeUpdate'];
export type Participant = components['schemas']['Participant'];
export type Leaderboard = components['schemas']['Leaderboard'];
export type LeaderboardEntry = components['schemas']['LeaderboardEntry'];
export type CategoryRanking = components['schemas']['CategoryRanking'];
export type CategoryType = CategoryRanking['type'];
/** The rankings of the WOD: a division, or everyone. */
export type WodDivision = NonNullable<CategoryRanking['division']>;
export type OverallEntry = components['schemas']['OverallEntry'];
export type PointsBreakdown = components['schemas']['PointsBreakdown'];
export type WOD = components['schemas']['WOD'];
export type WODCreate = components['schemas']['WODCreate'];
export type PointsWeek = components['schemas']['PointsWeek'];
export type PointsCriterion = components['schemas']['PointsCriterion'];
export type ParticipantWeeks = components['schemas']['ParticipantWeeks'];
export type ParticipantWeek = components['schemas']['ParticipantWeek'];

/**
 * Challenges of a list, page by page (cursor) of `size` (each size cached on
 * its own): `fetchNextPage` loads the next one while `hasNextPage` says there
 * is one.
 */
export function useChallenges(
  scope: ChallengeScope,
  status: ChallengeStatus | undefined,
  size: PageSize,
) {
  const client = useApiClient();
  return useInfiniteQuery({
    queryKey: queryKeys.challenges.list(scope, status, size),
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam, signal }) => {
      const { data } = await client.GET('/api/v1/challenges', {
        params: { query: { scope, status, limit: pageLimit(size), cursor: pageParam } },
        signal,
      });
      if (!data) throw new Error('Empty challenge page');
      return data;
    },
    getNextPageParam: (page) => page.next_cursor ?? undefined,
  });
}

/**
 * A challenge as the user sees it: its categories, my role and the fields the
 * server computes from the current instant (can_join, current week). A
 * missing, deleted or hidden challenge fails with the same 404.
 */
export function useChallenge(challengeId: string) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.challenges.detail(challengeId),
    queryFn: async ({ signal }) => {
      const { data } = await client.GET('/api/v1/challenges/{challengeId}', {
        params: { path: { challengeId } },
        signal,
      });
      if (!data) throw new Error('Empty challenge response');
      return data;
    },
  });
}

/** The WODs of a CrossFit challenge the server lets the user see, by day. */
export function useWods(challengeId: string) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.challenges.wods(challengeId),
    queryFn: async ({ signal }) => {
      const { data } = await client.GET('/api/v1/challenges/{challengeId}/wods', {
        params: { path: { challengeId } },
        signal,
      });
      if (!data) throw new Error('Empty WOD list');
      return data.wods;
    },
  });
}

// Refusals meaning the program shown is out of date: a WOD scored, a week
// locked, a WOD deleted.
const STALE_PROGRAM = new Set(['wod_scored', 'week_locked', 'wod_not_found']);

// A week locked meanwhile: the challenge (its weeks, its current one) may have
// moved on, so it reloads too (alone), before its program.
async function reloadChallengeIfLocked(
  queryClient: QueryClient,
  challengeId: string,
  error: Error,
): Promise<void> {
  if (!(error instanceof ApiError) || error.code !== 'week_locked') return;
  await queryClient.invalidateQueries({
    queryKey: queryKeys.challenges.detail(challengeId),
    exact: true,
  });
}

// A WOD changed or deleted: the activities show it. The challenge's key holds
// its program, its activities and its participants' ones.
function reloadChallengeAndActivities(queryClient: QueryClient, challengeId: string) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.challenges.detail(challengeId) }),
    queryClient.invalidateQueries({ queryKey: queryKeys.activities.all }),
  ]);
}

/**
 * Adds a WOD to a CrossFit challenge, or changes the one of `wodId` (creators
 * only; every field replaced): its program reloads, as it does when a refusal
 * says it is out of date. A change also reloads the challenge and the
 * activities, which show its title. Its errors are shown by the form
 * (by field), not the global banner.
 */
export function useSaveWod(challengeId: string, wodId?: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const reload = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.challenges.wods(challengeId) });
  return useMutation({
    meta: { handlesError: true },
    // A creation and a change send the same body (WODCreate).
    mutationFn: async (wod: WODCreate) => {
      if (wodId) {
        await client.PATCH('/api/v1/challenges/{challengeId}/wods/{wodId}', {
          params: { path: { challengeId, wodId } },
          body: wod,
        });
        return;
      }
      await client.POST('/api/v1/challenges/{challengeId}/wods', {
        params: { path: { challengeId } },
        body: wod,
      });
    },
    onSuccess: () => (wodId ? reloadChallengeAndActivities(queryClient, challengeId) : reload()),
    onError: async (error) => {
      await reloadChallengeIfLocked(queryClient, challengeId, error);
      if (error instanceof ApiError && STALE_PROGRAM.has(error.code)) void reload();
    },
  });
}

/**
 * Deletes a WOD (creators only): it leaves the program at once, which then
 * reloads, after a refusal too. The challenge and the activities reload once
 * it is deleted: the results of those who left go with it. Its errors are
 * shown by the form.
 */
export function useDeleteWod(challengeId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const key = queryKeys.challenges.wods(challengeId);
  return useMutation({
    meta: { handlesError: true },
    mutationFn: async (wod: WOD) => {
      await client.DELETE('/api/v1/challenges/{challengeId}/wods/{wodId}', {
        params: { path: { challengeId, wodId: wod.id } },
      });
    },
    onSuccess: async (_data, deleted) => {
      await queryClient.cancelQueries({ queryKey: key }); // A load sent before would bring it back.
      queryClient.setQueryData<WOD[]>(key, (wods) => wods?.filter(({ id }) => id !== deleted.id));
      void reloadChallengeAndActivities(queryClient, challengeId);
    },
    onError: async (error) => {
      // Awaited: the program reloads once the challenge is back.
      await reloadChallengeIfLocked(queryClient, challengeId, error);
      void queryClient.invalidateQueries({ queryKey: key });
    },
  });
}

/**
 * Participants of a challenge, in order of registration, page by page
 * (cursor) of `size` (each size cached on its own). Those who abandoned or
 * were excluded are listed as abandoned; a deleted account is not listed. Joining or abandoning reloads it (its key
 * starts with the challenge's).
 */
export function useParticipants(challengeId: string, size: PageSize) {
  const client = useApiClient();
  return useInfiniteQuery({
    queryKey: queryKeys.challenges.participants(challengeId, size),
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam, signal }) => {
      const { data } = await client.GET('/api/v1/challenges/{challengeId}/participants', {
        params: { path: { challengeId }, query: { limit: pageLimit(size), cursor: pageParam } },
        signal,
      });
      if (!data) throw new Error('Empty participant page');
      return data;
    },
    getNextPageParam: (page) => page.next_cursor ?? undefined,
  });
}

/**
 * The ranking of the categories of a challenge, as the server computes it:
 * ranks with their ties (1, 1, 3), then the participants who abandoned,
 * without a rank. Joining or abandoning reloads it (its key starts with the
 * challenge's).
 */
export function useLeaderboard(challengeId: string) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.challenges.leaderboard(challengeId),
    // V1, no live update: reloaded when the tab opens or the page comes back
    // into view (refetch on mount and on visibility, once stale).
    staleTime: staleTimes.leaderboard,
    queryFn: async ({ signal }) => {
      const { data } = await client.GET('/api/v1/challenges/{challengeId}/leaderboard', {
        params: { path: { challengeId } },
        signal,
      });
      if (!data) throw new Error('Empty leaderboard response');
      return data;
    },
  });
}

/**
 * Where the grand prix points of a participant come from, week by week and
 * criterion by criterion, as the server computes them with the leaderboard
 * (the frozen ones once the results are final). Nothing is read without a
 * participant (`userId` null).
 */
export function useParticipantPoints(challengeId: string, userId: string | null) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.challenges.participantPoints(challengeId, userId ?? ''),
    enabled: userId !== null,
    staleTime: staleTimes.leaderboard,
    queryFn: async ({ signal }) => {
      const { data } = await client.GET(
        '/api/v1/challenges/{challengeId}/participants/{userId}/points',
        { params: { path: { challengeId, userId: userId ?? '' } }, signal },
      );
      if (!data) throw new Error('Empty points breakdown');
      return data;
    },
  });
}

/**
 * The ranking of a WOD in one `division`, page by page (cursor) of `size`
 * after its podium, with the user's line (`me`) wherever it is: rank, points
 * and, for the members and the admins, the result (Q-J). Each page carries
 * how the WOD counts (`wod`) and when it was computed. A participant without
 * a result is not listed, but is in `unscored` until the week locks. Each
 * size is cached on its own, under the leaderboard; a stale cursor starts it
 * again, as `useCategoryLeaderboard`.
 */
export function useWodLeaderboard(
  challengeId: string,
  wodId: string,
  division: WodDivision,
  size: PageSize,
) {
  const client = useApiClient();
  const queryKey = queryKeys.challenges.wodLeaderboard(challengeId, wodId, division, size);
  const query = useInfiniteQuery({
    queryKey,
    staleTime: staleTimes.leaderboard,
    meta: { restartsOnInvalidCursor: true },
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam, signal }) => {
      const { data } = await client.GET(
        '/api/v1/challenges/{challengeId}/wods/{wodId}/leaderboard',
        {
          params: {
            path: { challengeId, wodId },
            query: { division, limit: pageLimit(size), cursor: pageParam },
          },
          signal,
        },
      );
      const ranking = data?.categories[0];
      if (!ranking || !data.wod) throw new Error('Empty WOD leaderboard page');
      return { ...ranking, computed_at: data.computed_at, wod: data.wod };
    },
    getNextPageParam: (page) => page.next_cursor ?? undefined,
  });
  return useRestartOnStaleCursor(query, queryKey);
}

/**
 * The value of a participant in each week of a category (time, distance, D+
 * or elimination), as the server computes them with the leaderboard (the
 * frozen ones once the results are final).
 */
export function useParticipantWeeks(
  challengeId: string,
  userId: string,
  category: ParticipantWeeks['category'],
) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.challenges.participantWeeks(challengeId, userId, category),
    staleTime: staleTimes.leaderboard,
    queryFn: async ({ signal }) => {
      const { data } = await client.GET(
        '/api/v1/challenges/{challengeId}/participants/{userId}/weeks',
        { params: { path: { challengeId, userId }, query: { category } }, signal },
      );
      if (!data) throw new Error('Empty participant weeks');
      return data;
    },
  });
}

/**
 * The ranking of one category, page by page (cursor) of `size` after its
 * podium, which every page gives whole (ties included), with the user's line
 * (`me`) wherever it is; the WOD has a ranking per `division`, always given
 * with it. With `week`, the ranking of that week, each page with the week
 * ranked (`locked`: no longer provisional). Each size of each ranking is
 * cached on its own, under the leaderboard (reloaded with it). The ranking
 * changed since a cursor was given (`cursor_invalid`): it starts again from
 * the first page, without a banner.
 */
export function useCategoryLeaderboard(
  challengeId: string,
  category: CategoryType,
  size: PageSize,
  division?: WodDivision,
  week?: number,
) {
  return usePagedRanking(challengeId, category, size, (data) => data.categories[0], division, week);
}

/**
 * The overall ranking, by medals, page by page like a category's (see
 * useCategoryLeaderboard), each with the instant it was computed at. A
 * challenge without one (CrossFit) never asks it.
 */
export function useOverallLeaderboard(challengeId: string, size: PageSize) {
  return usePagedRanking(
    challengeId,
    'overall',
    size,
    (data) => data.overall && { ...data.overall, computed_at: data.computed_at },
  );
}

function usePagedRanking<Page extends { next_cursor: string | null }>(
  challengeId: string,
  category: CategoryType | 'overall',
  size: PageSize,
  pageOf: (data: Leaderboard) => Page | null | undefined,
  division?: WodDivision,
  week?: number,
) {
  const client = useApiClient();
  const queryKey = queryKeys.challenges.leaderboardCategory(
    challengeId,
    category,
    size,
    division,
    week,
  );
  const query = useInfiniteQuery({
    queryKey,
    staleTime: staleTimes.leaderboard,
    meta: { restartsOnInvalidCursor: true },
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam, signal }) => {
      const { data } = await client.GET('/api/v1/challenges/{challengeId}/leaderboard', {
        params: {
          path: { challengeId },
          query: { category, division, week, limit: pageLimit(size), cursor: pageParam },
        },
        signal,
      });
      const ranking = data && pageOf(data);
      if (!ranking) throw new Error('Empty leaderboard page');
      return { ...ranking, week: data.week };
    },
    getNextPageParam: (page) => page.next_cursor ?? undefined,
  });
  return useRestartOnStaleCursor(query, queryKey);
}

/**
 * A paged ranking (`queryKey`) changed since a cursor was given
 * (`cursor_invalid`): it starts again from the first page, without a banner.
 */
function useRestartOnStaleCursor<Query extends UseInfiniteQueryResult<InfiniteData<unknown>>>(
  query: Query,
  queryKey: QueryKey,
): Omit<Query, 'fetchNextPage'> & { fetchNextPage: () => Promise<unknown> } {
  const queryClient = useQueryClient();
  // The key is rebuilt on each render: its content says when it changes.
  const hash = hashKey(queryKey);
  const reset = useCallback(
    () => queryClient.resetQueries({ queryKey, exact: true }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `hash` stands for `queryKey`.
    [queryClient, hash],
  );
  // Restarts in a row, without a next page read in between: a ranking that
  // keeps moving (or a server that keeps refusing) stops them, the list then
  // offering its retry, which starts again too.
  const restarts = useRef(0);
  const pages = query.data?.pages.length ?? 0;
  useEffect(() => {
    if (pages > 1) restarts.current = 0;
  }, [pages]);
  // A next page, or a refetch of the pages read, met a stale cursor.
  const restart = isInvalidCursor(query.error) && !query.isFetching;
  useEffect(() => {
    if (!restart || restarts.current >= MAX_RESTARTS) return;
    restarts.current += 1;
    void reset();
  }, [restart, reset]);
  const { fetchNextPage } = query;
  const stale = isInvalidCursor(query.error);
  const next = useCallback((): Promise<unknown> => {
    if (!stale) return fetchNextPage();
    restarts.current = 0;
    return reset();
  }, [stale, fetchNextPage, reset]);
  return { ...query, fetchNextPage: next };
}

/** Restarts from the first page in a row on a stale cursor, before giving up. */
const MAX_RESTARTS = 2;

/**
 * Creates a challenge; the lists then reload to show it, and the profile's
 * challenge count, as its creator is its first participant. Its errors are
 * shown by the creation form (by field), not the global banner.
 */
export function useCreateChallenge() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    meta: { handlesError: true },
    mutationFn: async (challenge: ChallengeCreate) => {
      const { data } = await client.POST('/api/v1/challenges', { body: challenge });
      if (!data) throw new Error('Empty challenge response');
      return data;
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.challenges.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.activities.summaries }),
      ]),
  });
}

/**
 * Edits the title and the description of a challenge (creators only): its
 * page shows the answer, and the lists reload with the new title. Its errors
 * are shown by the edit form (by field), not the global banner.
 */
export function useUpdateChallenge(challengeId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    meta: { handlesError: true },
    mutationFn: async (update: ChallengeUpdate) => {
      const { data } = await client.PATCH('/api/v1/challenges/{challengeId}', {
        params: { path: { challengeId } },
        body: update,
      });
      if (!data) throw new Error('Empty challenge response');
      return data;
    },
    onSuccess: (challenge) => {
      queryClient.setQueryData(queryKeys.challenges.detail(challengeId), challenge);
      return queryClient.invalidateQueries({ queryKey: queryKeys.challenges.all });
    },
  });
}

/**
 * Joins a challenge: its page shows the answer, and the lists and the
 * leaderboards reload with the new participant. Its errors (registration
 * closed, already in, abandoned, incomplete profile) are shown by the page,
 * not the global banner; the challenge then reloads, so the page also says
 * why joining is no longer possible.
 */
export function useJoinChallenge(challengeId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    meta: { handlesError: true },
    mutationFn: async () => {
      const { data } = await client.POST('/api/v1/challenges/{challengeId}/join', {
        params: { path: { challengeId } },
      });
      if (!data) throw new Error('Empty challenge response');
      return data;
    },
    onSuccess: (challenge) => {
      queryClient.setQueryData(queryKeys.challenges.detail(challengeId), challenge);
      // The summary counts the challenges joined (profile).
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.challenges.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.activities.summaries }),
      ]);
    },
    onError: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.challenges.detail(challengeId) }),
  });
}

/**
 * Abandons a challenge, for good: its page shows the answer, and the lists
 * and the leaderboards reload without the user competing. Abandoning again
 * succeeds and changes nothing. Its errors (challenge finished, not a
 * participant) are shown by the page, not the global banner; the challenge
 * then reloads, so the page shows the participation as it now is.
 */
export function useAbandonChallenge(challengeId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    meta: { handlesError: true },
    mutationFn: async () => {
      const { data } = await client.POST('/api/v1/challenges/{challengeId}/abandon', {
        params: { path: { challengeId } },
      });
      if (!data) throw new Error('Empty challenge response');
      return data;
    },
    onSuccess: (challenge) => {
      queryClient.setQueryData(queryKeys.challenges.detail(challengeId), challenge);
      return queryClient.invalidateQueries({ queryKey: queryKeys.challenges.all });
    },
    onError: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.challenges.detail(challengeId) }),
  });
}

/**
 * Deletes a challenge (creators only), at any time: it disappears for
 * everyone. Deleting it again answers 404, as for a missing challenge: a
 * retry after a lost answer counts as deleted. Every challenge query is then
 * marked stale without being reloaded here (the deleted one would answer
 * 404 while its page is still on screen): the lists reload once shown. Its
 * errors are shown by the page, not the global banner.
 */
export function useDeleteChallenge(challengeId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    meta: { handlesError: true },
    mutationFn: async () => {
      try {
        await client.DELETE('/api/v1/challenges/{challengeId}', {
          params: { path: { challengeId } },
        });
      } catch (error) {
        if (!(error instanceof ApiError && error.code === 'challenge_not_found')) throw error;
      }
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.challenges.all, refetchType: 'none' }),
        // The summary counts the challenges joined (profile).
        queryClient.invalidateQueries({ queryKey: queryKeys.activities.summaries }),
      ]),
  });
}

/**
 * Makes an active participant a creator (creators only): the challenge's
 * page shows the answer and its participants reload with the new role. Its
 * errors (not an active participant, challenge finished) are shown by the
 * participants tab, not the global banner; the participants then reload, so
 * the tab shows them as they now are.
 */
export function useAddCreator(challengeId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    meta: { handlesError: true },
    mutationFn: async (userId: string) => {
      const { data } = await client.POST('/api/v1/challenges/{challengeId}/creators', {
        params: { path: { challengeId } },
        body: { user_id: userId },
      });
      if (!data) throw new Error('Empty challenge response');
      return data;
    },
    onSuccess: (challenge) => {
      queryClient.setQueryData(queryKeys.challenges.detail(challengeId), challenge);
      return queryClient.invalidateQueries({ queryKey: queryKeys.challenges.all });
    },
    onError: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.challenges.detail(challengeId) }),
  });
}

/**
 * Excludes a participant (creators only), for good: they are then listed and
 * ranked as abandoned, so the challenge, its participants and leaderboards
 * reload. Its errors (a creator, challenge finished) are shown by the
 * participants tab, not the global banner; the participants then reload.
 */
export function useExcludeParticipant(challengeId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    meta: { handlesError: true },
    mutationFn: async (userId: string) => {
      await client.DELETE('/api/v1/challenges/{challengeId}/participants/{userId}', {
        params: { path: { challengeId, userId } },
      });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.challenges.all }),
    onError: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.challenges.detail(challengeId) }),
  });
}
