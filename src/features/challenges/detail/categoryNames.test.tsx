import { renderHook, waitFor } from '@testing-library/react';
import i18n from 'i18next';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { AppProviders } from '../../../test/AppProviders';
import { createFakeAuth } from '../../../test/fakeAuth';
import { useCategoryExplanation } from './categoryNames';

const wrapper = ({ children }: { children: ReactNode }) => (
  <AppProviders auth={createFakeAuth({ isAuthenticated: true, user: { id: 'auth0|1' } })}>
    {children}
  </AppProviders>
);

describe('useCategoryExplanation', () => {
  afterEach(() => i18n.changeLanguage('fr'));

  const explain = () => renderHook(() => useCategoryExplanation(), { wrapper }).result.current;

  /** The cumulative distance's sentence once the sports are loaded. */
  async function distanceRule(referenceSport: string) {
    const { result } = renderHook(() => useCategoryExplanation(), { wrapper });
    await waitFor(() =>
      expect(result.current('cumulative_distance', referenceSport)).not.toBe(
        i18n.t('challengeCreate.categories.distance.explanation'),
      ),
    );
    return result.current('cumulative_distance', referenceSport).replace(/[\u00a0\u202f]/g, ' ');
  }

  it('weighs the ride in the cumulative distance of a challenge of another sport', async () => {
    expect(await distanceRule('run')).toBe(
      'Les km de toutes les activités à distance, tous sports confondus. 1 km de vélo compte pour 0,3 km.',
    );
    await i18n.changeLanguage('en');
    expect(await distanceRule('run')).toBe(
      'The km of all distance activities, every sport included. 1 km of cycling counts as 0.3 km.',
    );
  });

  it('counts every km as 1 km in a ride challenge', async () => {
    expect(await distanceRule('ride')).toBe(
      'Les km de toutes les activités à distance, tous sports confondus. Chaque km compte pour 1 km.',
    );
    await i18n.changeLanguage('en');
    expect(await distanceRule('ride')).toBe(
      'The km of all distance activities, every sport included. Every km counts as 1 km.',
    );
  });

  /** The cumulative time's sentence once the sports are loaded. */
  async function timeRule(referenceSport: string) {
    const { result } = renderHook(() => useCategoryExplanation(), { wrapper });
    const plain = i18n.t('challengeCreate.categories.time.explanation');
    await waitFor(() => expect(result.current('cumulative_time', referenceSport)).not.toBe(plain));
    return result.current('cumulative_time', referenceSport).replace(/[\u00a0\u202f]/g, ' ');
  }

  it('caps the walk at 4 km/h in the cumulative time of a challenge of another sport', async () => {
    expect(await timeRule('run')).toBe(
      "Le temps total de toutes les activités, tous sports confondus. Une séance de marche compte au plus le temps qu'elle aurait pris à 4 km/h.",
    );
    await i18n.changeLanguage('en');
    expect(await timeRule('run')).toBe(
      'The total time of all activities, every sport included. A walking session counts at most the time it would have taken at 4 km/h.',
    );
  });

  it('has no cap in the cumulative time of a walk challenge', async () => {
    const { result } = renderHook(() => useCategoryExplanation(), { wrapper });
    await waitFor(() => expect(result.current('cumulative_distance', 'run')).toMatch(/vélo/));
    expect(result.current('cumulative_time', 'walk')).toBe(
      i18n.t('challengeCreate.categories.time.explanation'),
    );
  });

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
      /hausse\. Un premier minimum manqué donne un quitte ou double\u00a0: la semaine suivante, il faut faire le double de l'objectif manqué, sinon on est éliminé de cette catégorie\. Une seule chance par défi\u00a0; manquer le minimum de la dernière semaine élimine directement\.$/,
    );
    await i18n.changeLanguage('en');
    expect(explain()('elimination', 'run')).toMatch(
      /increase\. A first missed minimum gives a double or nothing: the next week, you must do twice the missed target, or you are eliminated from this category\. One chance per challenge; missing the last week's minimum eliminates you directly\.$/,
    );
  });

  it('says the biggest total progress wins, after week 1', () => {
    expect(explain()('elimination', 'run', 1000, 'total_progress')).toMatch(
      /du défi\. La plus forte progression gagne\u00a0: chaque semaine, les km au-dessus de la semaine d'avant s'additionnent\u00a0; une semaine en dessous ne retire rien\.$/,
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
      /eliminates you directly\. The biggest progress wins: each week, the km above the previous week add up; a week below it takes nothing away\.$/,
    );
  });

  it('adds nothing to the other categories', () => {
    expect(explain()('cumulative_distance', 'run', 1000, 'total_progress')).toBe(
      explain()('cumulative_distance', 'run'),
    );
  });
});
