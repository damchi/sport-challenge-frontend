import { describe, expect, it } from 'vitest';
import { fold } from './text';

describe('fold', () => {
  it('sets case, accents and punctuation aside', () => {
    expect(fold('Heure de l’Est')).toBe('heure de l est');
    expect(fold('  RÏNG-Rows ')).toBe('ring rows');
  });
});
