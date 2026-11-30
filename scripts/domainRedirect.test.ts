import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

// The first inline script of index.html, run before the app: the Firebase
// default domains redirect to olympish.com.
// Vitest runs from the project root (import.meta.url is not a file URL under jsdom).
const html = readFileSync('index.html', 'utf8');
const firstScript = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/.exec(html);
if (!firstScript?.[1]) throw new Error('index.html has no inline script');
const redirect = firstScript[1];

function run(address: string): ReturnType<typeof vi.fn> {
  const url = new URL(address);
  const replace = vi.fn();
  const location = {
    hostname: url.hostname,
    pathname: url.pathname,
    search: url.search,
    hash: url.hash,
    replace,
  };
  // The script reads the global location; the parameter stands in for it.
  new Function('location', redirect)(location);
  return replace;
}

describe('domain redirect of index.html', () => {
  it('runs before any other script, inline or not', () => {
    expect(html.indexOf('<script')).toBe(firstScript.index);
  });

  it('sends the web.app domain to olympish.com with path, query and fragment', () => {
    expect(
      run('https://sport-challenge-prod.web.app/invite?from=mail#token-1'),
    ).toHaveBeenCalledWith('https://olympish.com/invite?from=mail#token-1');
  });

  it('sends the firebaseapp.com domain to olympish.com', () => {
    expect(run('https://sport-challenge-prod.firebaseapp.com/challenges/42')).toHaveBeenCalledWith(
      'https://olympish.com/challenges/42',
    );
  });

  it.each([
    'https://olympish.com/challenges',
    'http://localhost:5173/',
    'https://sport-challenge-prod--pr-1-abc.web.app/',
    'https://sport-challenge-prod--pr-1-abc.firebaseapp.com/',
  ])('leaves %s alone', (address) => {
    expect(run(address)).not.toHaveBeenCalled();
  });
});
