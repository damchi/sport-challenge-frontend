import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { withPlainWorker } from './plainAuth0Worker.ts';

const sdk = readFileSync('node_modules/@auth0/auth0-react/dist/auth0-react.esm.js', 'utf8');

describe('withPlainWorker', () => {
  it('gives the installed SDK the same worker, as text', () => {
    const base64 = /["']([A-Za-z0-9+/]{2000,}={0,2})["']/.exec(sdk)?.[1] ?? '';
    const plain = withPlainWorker(sdk);

    const text = /btoa\(("(?:[^"\\]|\\.)*")\)/.exec(plain)?.[1] ?? '""';
    expect(btoa(JSON.parse(text) as string)).toBe(base64);
    expect(plain).not.toContain(base64);
    // Nothing else changes.
    expect(plain.replace(`btoa(${text})`, () => `"${base64}"`).length).toBe(sdk.length);
  });

  it('refuses an SDK of another shape', () => {
    const worker = `"${'QUJD'.repeat(600)}"`;

    expect(() => withPlainWorker('const worker = null;')).toThrow(/no longer embeds one worker/);
    expect(() => withPlainWorker(`f(${worker}, ${worker})`)).toThrow(/no longer embeds one worker/);
  });
});
