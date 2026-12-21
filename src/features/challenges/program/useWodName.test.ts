import { renderHook } from '@testing-library/react';
import i18n from 'i18next';
import { afterEach, describe, expect, it } from 'vitest';
import { useWodName, type NamedWod } from './useWodName';

describe('useWodName', () => {
  afterEach(() => i18n.changeLanguage('fr'));

  const name = (wod: NamedWod) => renderHook(() => useWodName()).result.current(wod);
  const untitled = { title: null, day: '2026-12-08' } as const;

  it('keeps the title of a titled WOD', () => {
    expect(name({ ...untitled, title: 'Fran', format: 'for_time' })).toBe('Fran');
  });

  it.each([
    [{ format: 'amrap', duration_seconds: 900 }, 'AMRAP 15\u00a0min du mardi 8 déc.'],
    [{ format: 'emom', duration_seconds: 720 }, 'EMOM 12\u00a0min du mardi 8 déc.'],
    [{ format: 'for_time' }, 'For Time du mardi 8 déc.'],
    [{ format: 'tabata' }, 'Tabata du mardi 8 déc.'],
    // A Max's optional time given (Q-Y).
    [{ format: 'max', duration_seconds: 600 }, 'Max 10\u00a0min du mardi 8 déc.'],
    [{ format: 'max' }, 'Max du mardi 8 déc.'],
    // The duration not given: the type and day alone.
    [{ format: 'amrap' }, 'AMRAP du mardi 8 déc.'],
  ] as const)('names an untitled %o by its type and day', (format, expected) => {
    expect(name({ ...untitled, ...format })).toBe(expected);
  });

  it('names it in English', async () => {
    await i18n.changeLanguage('en');
    expect(name({ ...untitled, format: 'amrap', duration_seconds: 900 })).toBe(
      'AMRAP 15 min on Tuesday, Dec 8',
    );
    expect(name({ ...untitled, format: 'for_time' })).toBe('For Time on Tuesday, Dec 8');
  });
});
