import { signInReturnTo } from './onboarding';

describe('signInReturnTo', () => {
  const invitation = { search: '', hash: '', state: { returnTo: '/invite#token' } };

  it.each(['/onboarding', '/onboarding/', '/Onboarding'])(
    'asks for the invitation again from %s, as the router reads it',
    (pathname) => {
      expect(signInReturnTo({ pathname, ...invitation })).toBe('/invite#token');
    },
  );

  it('comes back to any other page', () => {
    expect(signInReturnTo({ pathname: '/challenges', ...invitation })).toBe('/challenges');
  });
});
