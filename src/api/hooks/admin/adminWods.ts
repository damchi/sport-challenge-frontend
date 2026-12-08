import { useQueryClient } from '@tanstack/react-query';
import { creatorWod, type WodValues } from '../../../domain/schemas/wod';
import type { ApiClient } from '../../client';
import { ApiError } from '../../errors';
import { queryKeys } from '../../queryKeys';
import type { CorrectionBody } from './useAdminCorrection';

// Refusals of an admin WOD change meaning the program shown is out of date
// (not those of a creator's: an admin may change a scored or locked week).
const ADMIN_STALE_PROGRAM = new Set(['wod_day_taken', 'wod_session_separated', 'wod_part_scored']);

/**
 * Wraps an admin WOD change of `challengeId`: when the server refuses it
 * because the program shown is out of date, the program is reloaded before
 * the refusal is told, so the form offers days and limits read again.
 */
export function useReloadStaleProgram(challengeId: string) {
  const queryClient = useQueryClient();
  return async <Answer>(sending: Promise<Answer>): Promise<Answer> => {
    try {
      return await sending;
    } catch (error) {
      if (error instanceof ApiError && ADMIN_STALE_PROGRAM.has(error.code)) {
        await queryClient.invalidateQueries({ queryKey: queryKeys.challenges.wods(challengeId) });
      }
      throw error;
    }
  };
}

/**
 * Deletes a WOD of a CrossFit challenge for the admin, scored or in a locked
 * week included, with the reason the journal keeps (`dry_run` for the
 * preview). The server says who loses points.
 */
export async function sendAdminWodDeletion(
  client: ApiClient,
  challengeId: string,
  wodId: string,
  body: CorrectionBody,
) {
  // The reason goes in the body of the DELETE, as the contract asks.
  const { data } = await client.DELETE('/api/v1/admin/challenges/{challengeId}/wods/{wodId}', {
    params: { path: { challengeId, wodId } },
    body,
  });
  return data;
}

/**
 * Changes a WOD of a CrossFit challenge for the admin, at any time, with the
 * reason the journal keeps (`dry_run` for the preview). A part sent with its
 * `id` keeps its scores unless its score type changes; those left out lose
 * theirs. The server says who loses points.
 */
export async function sendAdminWodUpdate(
  client: ApiClient,
  challengeId: string,
  wodId: string,
  wod: WodValues,
  body: CorrectionBody,
) {
  const { data } = await client.PATCH('/api/v1/admin/challenges/{challengeId}/wods/{wodId}', {
    params: { path: { challengeId, wodId } },
    body: { ...wod, ...body },
  });
  return data;
}

/**
 * Adds a WOD to a CrossFit challenge for the admin, on any day of it, past or
 * in a locked week included, with the reason the journal keeps (`dry_run` for
 * the preview). The server says who loses or gains points.
 */
export async function sendAdminWodCreation(
  client: ApiClient,
  challengeId: string,
  wod: WodValues,
  body: CorrectionBody,
) {
  const { data } = await client.POST('/api/v1/admin/challenges/{challengeId}/wods', {
    params: { path: { challengeId } },
    body: { ...creatorWod(wod), ...body },
  });
  return data;
}
