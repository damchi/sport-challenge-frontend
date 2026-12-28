import { describe, expect, it } from 'vitest';
import { asRead, fold } from './text';

describe('fold', () => {
  it('sets case, accents and punctuation aside', () => {
    expect(fold('Heure de l’Est')).toBe('heure de l est');
    expect(fold('  RÏNG-Rows ')).toBe('ring rows');
  });
});

describe('asRead', () => {
  it.each([
    ['repeated spaces', '  Course  du   lundi ', 'Course du lundi'],
    ['non-breaking spaces', 'Prêts\u202f? Go\u00a0!', 'Prêts ? Go !'],
    ['decomposed letters', 'De\u0301fi', 'Défi'],
    ['invisible characters', 'Cou\u200drse\u200e', 'Course'],
  ])('reads the same with %s', (_, text, read) => {
    expect(asRead(text)).toBe(read);
  });

  it('keeps case, accents and punctuation', () => {
    expect(asRead('Défi n° 1 !')).toBe('Défi n° 1 !');
  });
});
