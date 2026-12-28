import type { ApiClient } from '../client';
import type { components } from '../generated/schema';
import type { CorrectionBody } from '../hooks/admin/useAdminCorrection';

/** The settings an admin changes, besides the reason and the preview. */
export type AdminChallengeSettingsUpdate = Omit<
  components['schemas']['AdminChallengeUpdate'],
  'reason' | 'dry_run'
>;

/**
 * Changes the settings of a challenge (`update`, the fields that change),
 * as `RecomputeFlow` sends it: previewed, then made with the reason.
 */
export async function updateAdminChallenge(
  client: ApiClient,
  challengeId: string,
  update: AdminChallengeSettingsUpdate,
  body: CorrectionBody,
) {
  const { data } = await client.PATCH('/api/v1/admin/challenges/{challengeId}', {
    params: { path: { challengeId } },
    body: { ...update, ...body },
  });
  return data;
}
