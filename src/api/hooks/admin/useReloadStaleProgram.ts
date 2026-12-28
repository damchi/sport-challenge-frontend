import { useQueryClient } from '@tanstack/react-query';
import { ApiError } from '../../errors';
import { queryKeys } from '../../queryKeys';

// Refusals of an admin WOD change meaning the program shown is out of date
// (not those of a creator's: an admin may change a scored or locked week).
const ADMIN_STALE_PROGRAM = new Set(['wod_session_separated']);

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
