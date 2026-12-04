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
