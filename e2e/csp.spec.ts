import { hostingConfig } from '../scripts/hostingConfig.ts';
import { API_AUDIENCE, AUTH0_DOMAIN } from './fakeAuth0';
import { expect, signInAt, test } from './fixtures';

// The production build under the headers of firebase.json (project "csp" of
// playwright.config.ts): a source missing from the content security policy
// would stop the app once published, which happens on its own after a merge.
// Not run here, only compared as text (scripts/hostingConfig.test.ts): the
// frame of Auth0's silent sign-in, Sentry, the service worker, the manifest.

test('starts and signs in under the production content security policy', async ({
  page,
  baseURL,
}) => {
  const index = await page.request.get('/');
  // The API of the build (playwright.config.ts) is at its audience's address.
  const env = { VITE_API_URL: API_AUDIENCE, VITE_AUTH0_DOMAIN: AUTH0_DOMAIN };
  const everywhere = hostingConfig(env, await index.text()).hosting.headers.find(
    (rule) => 'source' in rule && rule.source === '**',
  );
  const production = Object.fromEntries(
    (everywhere?.headers ?? []).map(({ key, value }) => [key.toLowerCase(), value]),
  );
  expect(production).toHaveProperty('content-security-policy');
  await page.route(`${baseURL}/**`, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, headers: { ...response.headers(), ...production } });
  });

  const violations: string[] = [];
  page.on('console', (message) => {
    if (message.text().startsWith('CSP violation')) violations.push(message.text());
  });
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      console.error(`CSP violation: ${event.effectiveDirective} ${event.blockedURI}`);
    });
  });

  const landing = await page.goto('/');
  expect(landing?.headers()['content-security-policy']).toBe(production['content-security-policy']);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  // The session, then the API's data; `soft`, to name the violation behind a failure.
  await signInAt(page, '/challenges');
  await expect.soft(page.getByRole('heading', { name: 'Défi 23' })).toBeVisible();
  // The Auth0 SDK's worker, whose code the build rewrites
  // (scripts/plainAuth0Worker.ts), still starts.
  await expect
    .poll(() => page.workers().filter((worker) => worker.url().startsWith('blob:')).length)
    .toBe(1);
  expect(violations).toEqual([]);
});
