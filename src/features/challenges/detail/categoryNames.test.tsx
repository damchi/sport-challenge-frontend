import { renderHook } from '@testing-library/react';
import i18n from 'i18next';
import { afterEach, describe, expect, it } from 'vitest';
import { useCategoryExplanation } from './categoryNames';

describe('useCategoryExplanation', () => {
  afterEach(() => i18n.changeLanguage('fr'));

  const explain = () => renderHook(() => useCategoryExplanation()).result.current;

  it('says nothing of week 1 when its minimum is not known', () => {
    const rule = explain()('elimination', 'run');
    expect(rule).toMatch(/^Course seulement, .* élimine directement\.$/);
    expect(rule).not.toMatch(/semaine 1/);
  });

  it('says week 1 eliminates no one in a challenge that does not judge it', () => {
    const rule = explain()('elimination', 'run');
    expect(explain()('elimination', 'run', null)).toBe(`${rule} Pas d'élimination en semaine 1.`);
  });

  it('gives the minimum of week 1 the challenge froze, in km', () => {
    expect(explain()('elimination', 'run', 1500)).toMatch(
      /élimine directement\. En semaine 1, il faut au moins 1,5\skm, sauf si l'on arrive après le début du défi\.$/,
    );
  });

  it('formats the minimum in English', async () => {
    await i18n.changeLanguage('en');
    expect(explain()('elimination', 'ride', 1500)).toMatch(
      /^Cycling only, .* In week 1, you need at least 1\.5\skm, unless you join after the challenge starts\.$/,
    );
  });

  it('explains the double or nothing of a first missed minimum', async () => {
    expect(explain()('elimination', 'run')).toMatch(
      /hausse\. Un premier minimum manqué donne un quitte ou double : la semaine suivante, il faut faire le double de l'objectif manqué, sinon on est éliminé de cette catégorie\. Une seule chance par défi ; manquer le minimum de la dernière semaine élimine directement\.$/,
    );
    await i18n.changeLanguage('en');
    expect(explain()('elimination', 'run')).toMatch(
      /increase\. A first missed minimum gives a double or nothing: the next week, you must do twice the missed target, or you are eliminated from this category\. One chance per challenge; missing the last week's minimum eliminates you directly\.$/,
    );
  });

  it('says the biggest total progress wins, after week 1', () => {
    expect(explain()('elimination', 'run', 1000, 'total_progress')).toMatch(
      /du défi\. La plus forte progression gagne : chaque semaine, les km au-dessus de ta semaine de départ s'additionnent ; une semaine en dessous ne retire rien\.$/,
    );
  });

  it('keeps the explanation of a challenge ranked by cumulated km', () => {
    expect(explain()('elimination', 'run', null, 'cumulative_distance')).toBe(
      explain()('elimination', 'run', null),
    );
  });

  it('says the biggest total progress wins in English', async () => {
    await i18n.changeLanguage('en');
    expect(explain()('elimination', 'ride', undefined, 'total_progress')).toMatch(
      /eliminates you directly\. The biggest progress wins: each week, the km above your starting week add up; a week below it takes nothing away\.$/,
    );
  });

  it('adds nothing to the other categories', () => {
    expect(explain()('cumulative_distance', 'run', 1000, 'total_progress')).toBe(
      explain()('cumulative_distance', 'run'),
    );
  });
});
