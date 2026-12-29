import type { Plugin } from 'vite';

const SDK = /@auth0\/auth0-react\/dist\/auth0-react\.esm\.js$/;
const BASE64_TEXT = /(["'])([A-Za-z0-9+/]{2000,}={0,2})\1/g;

/**
 * The Auth0 SDK with the code of its worker (the one that keeps the refresh
 * token) written as text: it ships it in base64, which gzip hardly shrinks.
 * The SDK gets the same value. Throws when the SDK no longer has that shape:
 * this plugin is then to be reviewed, or removed.
 */
export function withPlainWorker(code: string): string {
  const [encoded, ...others] = [...code.matchAll(BASE64_TEXT)];
  if (!encoded?.[2] || others.length > 0) {
    throw new Error('The Auth0 SDK no longer embeds one worker in base64 (plainAuth0Worker.ts)');
  }
  const text = Buffer.from(encoded[2], 'base64').toString('latin1');
  return code.replace(encoded[0], () => `btoa(${JSON.stringify(text)})`);
}

export function plainAuth0Worker(): Plugin {
  let seen = false;
  return {
    name: 'plain-auth0-worker',
    apply: 'build',
    transform(code, id) {
      if (!SDK.test(id)) return;
      seen = true;
      return { code: withPlainWorker(code), map: null };
    },
    buildEnd(error) {
      if (!error && !seen) this.error('The Auth0 SDK file was not found (plainAuth0Worker.ts)');
    },
  };
}
