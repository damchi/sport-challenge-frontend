import { createFakeAuth } from '../../test/fakeAuth';
import { sessionFromAuth } from './session';

describe('sessionFromAuth', () => {
  it('renews with a new token, not the one kept', async () => {
    const getAccessToken = vi.fn(() => Promise.resolve('fresh'));
    const session = sessionFromAuth({ ...createFakeAuth(), getAccessToken });

    await expect(session.renew()).resolves.toBe(true);
    expect(getAccessToken).toHaveBeenCalledWith({ forceRefresh: true });
  });

  it('says the session is lost when Auth0 gives no token', async () => {
    const session = sessionFromAuth({
      ...createFakeAuth(),
      getAccessToken: () => Promise.resolve(undefined),
    });

    await expect(session.renew()).resolves.toBe(false);
  });

  it('lets a network failure through: the session may still be valid', async () => {
    const offline = new TypeError('Failed to fetch');
    const session = sessionFromAuth({
      ...createFakeAuth(),
      getAccessToken: () => Promise.reject(offline),
    });

    await expect(session.renew()).rejects.toBe(offline);
  });
});
