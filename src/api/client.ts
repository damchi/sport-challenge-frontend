import createClient, { type Middleware } from 'openapi-fetch';
import { ApiError, networkError, toApiError } from './errors';
import type { paths } from './generated/schema';

/**
 * What the client needs from the authentication layer, which provides it
 * (Auth0 on the web): the client stays independent of the SDK.
 */
export interface Session {
  /**
   * Current access token, or undefined when signed out. Rejects when it cannot
   * tell (network failure): the request then fails as network_error.
   */
  getAccessToken: () => Promise<string | undefined>;
  /**
   * Tries to get a new access token; resolves to false when the session is
   * lost. Rejects when it cannot tell (network failure), as `getAccessToken`:
   * the request then fails as network_error and the session is kept.
   */
  renew: () => Promise<boolean>;
}

export interface ApiClientOptions {
  baseUrl: string;
  session: Session;
  fetch?: typeof globalThis.fetch;
}

function withToken(request: Request, token: string | undefined): Request {
  const next = new Request(request);
  // A replayed request may still carry the previous token.
  if (token) next.headers.set('Authorization', `Bearer ${token}`);
  else next.headers.delete('Authorization');
  return next;
}

/**
 * Typed client of the API. A request either resolves with its data or throws
 * an ApiError. A 401 triggers one session renewal (shared by concurrent
 * requests) and one replay; the tokens still refused after it are not renewed
 * again.
 */
export function createApiClient({ baseUrl, session, fetch }: ApiClientOptions) {
  // Copies of the sent requests and their token, to replay them after a renewal.
  const sent = new Map<string, { request: Request; token: string | undefined }>();
  let renewal: Promise<boolean> | undefined;
  // Tokens of the last lost session (two at most): no new renewal. Replaced,
  // never accumulated.
  let lostTokens = new Set<string>();

  function renewOnce(): Promise<boolean> {
    renewal ??= session
      .renew()
      .catch((error: unknown) => {
        throw networkError(error);
      })
      .finally(() => {
        renewal = undefined;
      });
    return renewal;
  }

  function markLost(...tokens: (string | undefined)[]): void {
    const lost = tokens.filter((token): token is string => token !== undefined);
    if (lost.every((token) => lostTokens.has(token))) return;
    lostTokens = new Set(lost);
  }

  async function accessToken(): Promise<string | undefined> {
    try {
      return await session.getAccessToken();
    } catch (error) {
      throw networkError(error);
    }
  }

  async function replay(
    request: Request,
    fetchRequest: typeof globalThis.fetch,
  ): Promise<{ response: Response; token: string | undefined }> {
    const token = await accessToken();
    try {
      return { response: await fetchRequest(withToken(request, token)), token };
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') throw error;
      throw networkError(error);
    }
  }

  const middleware: Middleware = {
    async onRequest({ request, id }) {
      const token = await accessToken();
      const authorized = withToken(request, token);
      sent.set(id, { request: authorized.clone(), token });
      return authorized;
    },

    async onResponse({ response, id, options }) {
      const original = sent.get(id);
      sent.delete(id);

      let final = response;
      // Only a request sent with a session that is not already lost renews it;
      // a signed-out request just fails.
      const sentToken = original?.token;
      if (final.status === 401 && original && sentToken && !lostTokens.has(sentToken)) {
        // A request sent before a renewal that already ended only needs a replay.
        const current = await accessToken();
        if (current !== sentToken || (await renewOnce())) {
          const replayed = await replay(original.request, options.fetch);
          final = replayed.response;
          if (final.status === 401) markLost(sentToken, replayed.token);
        } else {
          markLost(sentToken);
        }
      }

      if (!final.ok) throw await toApiError(final);
      return final === response ? undefined : final;
    },

    onError({ error, id }) {
      sent.delete(id);
      if (error instanceof ApiError) return error;
      // A cancelled request (TanStack Query) stays an AbortError.
      if (error instanceof Error && error.name === 'AbortError') return error;
      return networkError(error);
    },
  };

  const client = createClient<paths>({ baseUrl, fetch });
  client.use(middleware);
  return client;
}

export type ApiClient = ReturnType<typeof createApiClient>;
