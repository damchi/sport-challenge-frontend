import type { Page } from '@playwright/test';
import { AUTH0_DOMAIN, FAKE_SIGN_IN } from './fakeAuth0';
import { expect, signInAt, test } from './fixtures';

// The service worker of the installable app (public/sw.js), on a production
// build (project "pwa" of playwright.config.ts): it keeps the app shell to
// start offline, never the data.

// A page on the real clock: the fixed one of the fixtures fakes `performance`
// too, whose list of the files loaded tells the app what to keep on a first
// visit (src/lib/serviceWorker.ts). For the tests that do not sign in (the
// fake sign-in service dates its tokens on the fixed clock).
const onRealClock = test.extend({
  page: async ({ context }, use) => {
    await use(await context.newPage());
  },
});

// The names of the caches in public/sw.js: keep them the same.
const SHELL_CACHE = 'sport-challenge-shell';
const ASSETS_CACHE = 'sport-challenge-assets';

/** Once the worker controls the page and kept the shell, as after a first visit. */
async function firstVisit(page: Page, path = '/'): Promise<void> {
  await page.goto(path);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await expect
    .poll(() =>
      page.evaluate(
        async (name) => Boolean(await (await caches.open(name)).match('/')),
        SHELL_CACHE,
      ),
    )
    .toBe(true);
}

/**
 * The scripts of /assets/ the page loaded, and those no cache holds: the app
 * does not start without them (it does without a font).
 */
function scriptsKept(page: Page): Promise<{ loaded: string[]; missing: string[] }> {
  return page.evaluate(async () => {
    const loaded = performance
      .getEntriesByType('resource')
      .map(({ name }) => new URL(name))
      .filter((url) => url.origin === location.origin && url.pathname.startsWith('/assets/'))
      .map((url) => url.pathname)
      .filter((file) => file.endsWith('.js'));
    const missing: string[] = [];
    for (const file of loaded) {
      if (!(await caches.match(file, { ignoreVary: true }))) missing.push(file);
    }
    return { loaded, missing };
  });
}

/** Every address kept in the caches of the page's origin. */
function cachedUrls(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const urls: string[] = [];
    for (const name of await caches.keys()) {
      for (const request of await (await caches.open(name)).keys()) urls.push(request.url);
    }
    return urls;
  });
}

onRealClock(
  'starts offline after a first visit, says a connection is required, and waits to sign in',
  async ({ page, context }) => {
    await firstVisit(page);
    // The scripts loaded apart from index.html, the language's texts among them, kept too.
    await expect.poll(async () => (await scriptsKept(page)).missing).toEqual([]);
    expect((await scriptsKept(page)).loaded.length).toBeGreaterThan(0);
    // Every request to the sign-in service, offline or back online.
    const signIns: string[] = [];
    page.on('request', (request) => {
      if (new URL(request.url()).host === AUTH0_DOMAIN) signIns.push(request.url());
    });

    await context.setOffline(true);
    await page.goto('/challenges');

    const banner = page.getByText('Tu es hors ligne : une connexion internet est nécessaire.');
    await expect(banner).toBeVisible();
    await expect(
      page.getByText('Tu pourras te connecter dès que tu seras de nouveau en ligne.'),
    ).toBeVisible();
    // No sign-in started: nothing asked of the sign-in service, the page stays the app's.
    expect(signIns).toEqual([]);
    expect(new URL(page.url()).pathname).toBe('/challenges');

    // Back online, the banner goes and the sign-in starts.
    await context.setOffline(false);
    await expect(banner).toBeHidden();
    await expect(page.getByRole('link', { name: FAKE_SIGN_IN })).toBeVisible();
    expect(signIns.length).toBeGreaterThan(0);
  },
);

onRealClock(
  'still starts offline once many releases filled the cache, without the oldest files',
  async ({ page, context }) => {
    await firstVisit(page);
    await expect.poll(async () => (await scriptsKept(page)).missing).toEqual([]);
    const { loaded } = await scriptsKept(page);

    // 130 newer files, then a new release's own scripts: all but those of index.html.
    await page.evaluate(
      async ({ name, scripts }) => {
        const cache = await caches.open(name);
        for (let index = 0; index < 130; index += 1) {
          await cache.put(`/assets/release-${index}.js`, new Response(''));
        }
        const html = await (await fetch('/')).text();
        for (const file of scripts.filter((script) => !html.includes(script))) {
          await cache.delete(file, { ignoreVary: true });
          await (await fetch(file)).text();
        }
      },
      { name: ASSETS_CACHE, scripts: loaded },
    );
    const kept = (await cachedUrls(page)).map((url) => new URL(url).pathname);
    expect(kept).not.toContain('/assets/release-0.js');

    await context.setOffline(true);
    await page.goto('/challenges');
    await expect(
      page.getByText('Tu es hors ligne : une connexion internet est nécessaire.'),
    ).toBeVisible();
  },
);

test('keeps only the shell and the files of /assets/, never the data nor an address', async ({
  page,
}) => {
  await firstVisit(page);
  // The sign-in comes back through /callback?code=…, then loads data from the API.
  const pages: URL[] = [];
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) pages.push(new URL(frame.url()));
  });
  await signInAt(page, '/challenges');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  expect(pages.some((url) => url.pathname === '/callback' && url.searchParams.has('code'))).toBe(
    true,
  );

  const urls = (await cachedUrls(page)).map((url) => new URL(url));
  const origin = new URL(page.url()).origin;
  expect(urls.length).toBeGreaterThan(1);
  for (const url of urls) {
    expect(url.origin).toBe(origin);
    expect(url.search).toBe('');
    expect(url.pathname === '/' || url.pathname.startsWith('/assets/')).toBe(true);
  }
});

test('does not keep a page answered for a file of /assets/ that a release removed', async ({
  page,
}) => {
  await firstVisit(page);
  const removed = '/assets/removed-0123abcd.js';

  // The host answers its index.html for an address it does not have.
  const type = await page.evaluate(
    async (path) => (await fetch(path)).headers.get('content-type'),
    removed,
  );
  expect(type).toContain('text/html');

  // In no cache.
  const kept = (await cachedUrls(page)).map((url) => new URL(url).pathname);
  expect(kept).not.toContain(removed);
  expect(kept.some((path) => path.startsWith('/assets/'))).toBe(true);
});

test('says the app could not open when its texts cannot be downloaded, and tries again', async ({
  page,
}) => {
  // The French texts (the page's language is fr-CA) fail once.
  let failed = false;
  await page.route('**/assets/fr-*.js', async (route) => {
    if (failed) return route.continue();
    failed = true;
    return route.abort('internetdisconnected');
  });

  await page.goto('/');

  await expect(page.getByRole('alert')).toHaveText(
    "Impossible d'ouvrir l'application. Vérifie ta connexion et réessaie.",
  );
  await page.getByRole('button', { name: 'Réessayer' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('alert')).toBeHidden();
});
