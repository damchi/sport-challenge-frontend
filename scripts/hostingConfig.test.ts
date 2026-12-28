import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy, hostingConfig, inlineScriptHashes } from './hostingConfig.ts';

const theme = "\n      document.documentElement.dataset.theme = 'light';\n    ";
const html = `<!doctype html>
<html>
  <head>
    <script>${theme}</script>
    <script type="module" crossorigin src="/assets/app-a.js"></script>
  </head>
</html>`;
const themeHash = `'sha256-${createHash('sha256').update(theme).digest('base64')}'`;

const env = {
  VITE_API_URL: 'https://api.example.com',
  VITE_AUTH0_DOMAIN: 'auth.example.com',
  VITE_SENTRY_DSN: 'https://key@o1.ingest.sentry.io/2',
};

function directive(csp: string, name: string): string | undefined {
  return csp.split('; ').find((entry) => entry.startsWith(`${name} `));
}

describe('inlineScriptHashes', () => {
  it('hashes the inline scripts only, as written', () => {
    expect(inlineScriptHashes(html)).toEqual([themeHash]);
  });
});

describe('contentSecurityPolicy', () => {
  const csp = contentSecurityPolicy(env, [themeHash]);

  it('runs only the site scripts and the hashed inline one', () => {
    expect(directive(csp, 'script-src')).toBe(`script-src 'self' ${themeHash}`);
  });

  it('connects only to the site, the API, Auth0 and the Sentry host', () => {
    expect(directive(csp, 'connect-src')).toBe(
      "connect-src 'self' https://api.example.com https://auth.example.com https://o1.ingest.sentry.io",
    );
    expect(directive(csp, 'frame-src')).toBe('frame-src https://auth.example.com');
  });

  it('leaves Sentry out without a DSN', () => {
    const withoutSentry = contentSecurityPolicy({ ...env, VITE_SENTRY_DSN: undefined }, []);

    expect(directive(withoutSentry, 'connect-src')).toBe(
      "connect-src 'self' https://api.example.com https://auth.example.com",
    );
  });

  it('forbids framing the app and allows its worker and manifest', () => {
    expect(directive(csp, 'frame-ancestors')).toBe("frame-ancestors 'none'");
    expect(directive(csp, 'worker-src')).toBe("worker-src 'self' blob:");
    expect(directive(csp, 'manifest-src')).toBe("manifest-src 'self'");
  });

  it.each([
    ['VITE_API_URL', 'api', 'VITE_API_URL is not an https address: api'],
    ['VITE_API_URL', 'localhost:8080', 'VITE_API_URL is not an https address: localhost:8080'],
    ['VITE_API_URL', 'http://api.example.com', 'VITE_API_URL is not an https address'],
    ['VITE_API_URL', 'https://https://api.example.com', 'VITE_API_URL is not an https address'],
    ['VITE_API_URL', ' https://api.example.com', 'VITE_API_URL is not an https address'],
    ['VITE_AUTH0_DOMAIN', 'https://x.auth0.com', 'VITE_AUTH0_DOMAIN must be a host name'],
    ['VITE_AUTH0_DOMAIN', 'x.auth0.com/login', 'VITE_AUTH0_DOMAIN must be a host name'],
    ['VITE_AUTH0_DOMAIN', 'auth0', 'VITE_AUTH0_DOMAIN is not an https address: https://auth0'],
    ['VITE_SENTRY_DSN', 'key@o1.ingest.sentry.io/2', 'VITE_SENTRY_DSN is not an https address'],
  ])('refuses %s set to %s', (name, value, message) => {
    expect(() => contentSecurityPolicy({ ...env, [name]: value }, [])).toThrow(message);
  });
});

describe('hostingConfig', () => {
  const { hosting } = hostingConfig(env, html);
  const [first] = hosting.rewrites;
  if (!first) throw new Error('No rewrite');
  const rewrite = new RegExp(first.regex);

  // The deploy workflow refuses any other key (step "Check firebase.json").
  it('writes only the keys the deploy workflow accepts', () => {
    expect(Object.keys(hostingConfig(env, html))).toEqual(['hosting']);
    expect(Object.keys(hosting).sort()).toEqual(['headers', 'ignore', 'public', 'rewrites']);
    expect(hosting.public).toBe('dist');
    expect(hosting.rewrites.every((entry) => 'destination' in entry)).toBe(true);
  });

  it('serves index.html for the app addresses, never for a file', () => {
    expect(
      ['/', '/callback', '/challenges/42/participants', '/invite'].every((path) =>
        rewrite.test(path),
      ),
    ).toBe(true);
    expect(
      ['/assets/app-old.js', '/sw.js', '/manifest.webmanifest', '/icon-192.png'].some((path) =>
        rewrite.test(path),
      ),
    ).toBe(false);
  });

  it('never caches the pages or the service worker, and caches assets for good', () => {
    const cacheOf = (pattern: string) =>
      hosting.headers
        .find((rule) => ('source' in rule ? rule.source : rule.regex) === pattern)
        ?.headers.find(({ key }) => key === 'Cache-Control')?.value;

    expect(cacheOf('^[^.]*$')).toBe('no-cache');
    expect(cacheOf('/index.html')).toBe('no-cache');
    expect(cacheOf('/sw.js')).toBe('no-cache');
    expect(cacheOf('/assets/**')).toBe('public, max-age=31536000, immutable');
  });

  it('sends the security headers with every response', () => {
    const all = hosting.headers.find((rule) => 'source' in rule && rule.source === '**');

    expect(all?.headers.map(({ key }) => key)).toEqual([
      'Content-Security-Policy',
      'X-Frame-Options',
      'X-Content-Type-Options',
      'Referrer-Policy',
      'Permissions-Policy',
    ]);
    expect(all?.headers.at(-1)?.value).toBe('camera=(), microphone=(), geolocation=()');
  });
});
