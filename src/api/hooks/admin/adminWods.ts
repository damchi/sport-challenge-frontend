import { creatorWod, type WodValues } from '../../../domain/schemas/wod';
import type { ApiClient } from '../../client';
import type { CorrectionBody } from './useAdminCorrection';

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
