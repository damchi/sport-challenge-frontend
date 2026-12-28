import { render, screen, within } from '@testing-library/react';
import i18n from 'i18next';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { ChallengeSummary } from '../../api/hooks/useChallenges';
import { otherTimeZoneName } from '../../domain/format/challengeDates';
import { mockChallenges } from '../../mocks/handlers';
import { AppProviders } from '../../test/AppProviders';
import { createFakeAuth } from '../../test/fakeAuth';
import { ChallengeCard } from './ChallengeCard';

const found = mockChallenges[0];
if (!found) throw new Error('No mock challenge');
const base: ChallengeSummary = {
  ...found,
  title: 'Défi d’automne',
  visibility: 'public',
  participant_count: 8,
  my_role: 'creator',
  my_status: 'active',
  best_result: null,
};

type Ranking = NonNullable<ChallengeSummary['my_week']>['rankings'][number];

function rank(type: Ranking['type'], value: number, count: number): Ranking {
  return {
    type,
    division: null,
    rank: value,
    ranked_count: count,
    elimination: null,
    provisional_points: null,
  };
}

/** An ongoing challenge in week `week` of 4, ending on Saturday 28 November in Montréal. */
function ongoing(week: number, rankings: Ranking[]): ChallengeSummary {
  return {
    ...base,
    status: 'ongoing',
    week_count: 4,
    current_week: week,
    week_ends_at: '2026-11-28T05:00:00Z',
    my_week: { week, week_ends_at: '2026-11-28T05:00:00Z', rankings },
  };
}

/** Renders the card at `now`, on a device set to the given time zone. */
function renderCard(
  challenge: ChallengeSummary,
  deviceTimeZone = 'America/Montreal',
  now = new Date('2026-11-20T12:00:00Z'),
) {
  const resolved = Intl.DateTimeFormat.prototype.resolvedOptions;
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(function (
    this: Intl.DateTimeFormat,
  ) {
    return { ...resolved.call(this), timeZone: deviceTimeZone };
  });
  const router = createMemoryRouter([
    { path: '/', element: <ChallengeCard challenge={challenge} now={now} /> },
  ]);
  render(
    <AppProviders auth={createFakeAuth({ isAuthenticated: true, user: { id: 'auth0|1' } })}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return screen.getByRole('link');
}

afterEach(async () => {
  vi.restoreAllMocks();
  await i18n.changeLanguage('fr');
});

describe('ChallengeCard', () => {
  it('shows the week of 4 and my rank in each category, the elimination at risk', () => {
    const card = renderCard(
      ongoing(3, [
        rank('cumulative_time', 4, 8),
        rank('cumulative_distance', 2, 8),
        {
          ...rank('elimination', 5, 8),
          elimination: {
            status: 'at_risk',
            eliminated_week: null,
            minimum_meters: 25_000,
            distance_meters: 18_000,
            week_ends_at: '2026-11-28T05:00:00Z',
            progress_meters: 43_000,
            double_or_nothing: false,
          },
        },
        { ...rank('points', 2, 8), provisional_points: 4 },
      ]),
    );

    expect(card).toHaveAttribute('href', `/challenges/${base.id}`);
    expect(card).toHaveClass('border-risk-border');
    // The card says it is at risk, and so does its elimination line.
    expect(within(card).getAllByText('À risque')).toHaveLength(2);
    expect(card).toHaveTextContent("Public · 8 participants · tu l'as créé");
    expect(card).toHaveTextContent('Sem. 3 sur 4 · se termine ven. 27 nov., 23:59');
    expect(card).toHaveTextContent('Semaine 3 sur 4 · se termine vendredi 27 nov., 23:59');
    const [time, distance, elimination, points] = within(card).getAllByRole('listitem');
    expect(time).toHaveTextContent('Temps cumulé4e sur 8');
    expect(distance).toHaveTextContent('Distance cumulée2e sur 8');
    expect(elimination).toHaveTextContent('Course avec élimination');
    expect(elimination).toHaveTextContent('18 km / 25 km');
    expect(elimination).not.toHaveTextContent('5e sur 8');
    expect(elimination).toHaveTextContent('+43 km de progression');
    expect(points).toHaveTextContent('Grand prix2e sur 8+ 4 pts provisoires');
  });

  it.each([
    [
      'fr',
      'men',
      'WOD · Hommes2e sur 5+ 33 pts provisoires',
      'WOD · Scratch6e sur 8+ 12 pts provisoires',
    ],
    [
      'en',
      'women',
      'WOD · Women2nd of 5+ 33 pts provisional',
      'WOD · Scratch6th of 8+ 12 pts provisional',
    ],
  ] as const)(
    'shows a line per ranking of a CrossFit challenge (%s)',
    async (language, division, wod, scratch) => {
      await i18n.changeLanguage(language);
      const card = renderCard(
        ongoing(2, [
          { ...rank('wod', 2, 5), division, provisional_points: 33 },
          { ...rank('wod', 6, 8), division: 'scratch', provisional_points: 12 },
        ]),
      );

      const lines = within(card).getAllByRole('listitem');
      expect(lines.map((line) => line.textContent)).toEqual([wod, scratch]);
    },
  );

  it('shows the scratch alone to a participant without a division', () => {
    const card = renderCard(ongoing(2, [{ ...rank('wod', 6, 8), division: 'scratch' }]));

    const lines = within(card).getAllByRole('listitem');
    expect(lines.map((line) => line.textContent)).toEqual(['WOD · Scratch6e sur 8']);
  });

  it('shows my double-or-nothing week, against the doubled minimum', () => {
    const card = renderCard(
      ongoing(4, [
        {
          ...rank('elimination', 7, 9),
          elimination: {
            status: 'in_progress',
            eliminated_week: null,
            minimum_meters: 20_000,
            distance_meters: 9_800,
            week_ends_at: '2026-11-28T05:00:00Z',
            progress_meters: 18_000,
            double_or_nothing: true,
          },
        },
      ]),
    );

    const [elimination] = within(card).getAllByRole('listitem') as [HTMLElement];
    expect(within(elimination).getByText('Quitte ou double')).toBeInTheDocument();
    expect(elimination).toHaveTextContent('9,8 km / 20 km');
    expect(elimination).toHaveTextContent('Quitte ou double : 20 km pour rester en lice');
    expect(elimination).toHaveTextContent('+18 km de progression');
  });

  it('shows the distance alone in a week 1 without minimum, no rank', () => {
    const card = renderCard(
      ongoing(1, [
        {
          ...rank('elimination', 1, 2),
          elimination: {
            status: null,
            eliminated_week: null,
            minimum_meters: null,
            distance_meters: 12_000,
            week_ends_at: '2026-11-28T05:00:00Z',
            progress_meters: 0,
            double_or_nothing: false,
          },
        },
      ]),
    );

    expect(card).not.toHaveClass('border-risk-border');
    expect(within(card).queryByText('À risque')).not.toBeInTheDocument();
    const [elimination] = within(card).getAllByRole('listitem');
    expect(elimination).toHaveTextContent('12 kmPas de minimum en semaine 1');
    expect(elimination).not.toHaveTextContent('1er sur 2');
  });

  it('shows the minimum and the status of a judged week 1', () => {
    const card = renderCard(
      ongoing(1, [
        {
          ...rank('elimination', 1, 2),
          elimination: {
            status: 'reached',
            eliminated_week: null,
            minimum_meters: 1_000,
            distance_meters: 1_200,
            week_ends_at: '2026-11-28T05:00:00Z',
            progress_meters: 0,
            double_or_nothing: false,
          },
        },
      ]),
    );

    const [elimination] = within(card).getAllByRole('listitem');
    expect(elimination).toHaveTextContent('Objectif atteint');
    expect(elimination).toHaveTextContent('1,2 km / 1 km');
    // The base week counts 0.
    expect(elimination).toHaveTextContent('0 km de progression');
    expect(elimination).not.toHaveTextContent('Pas de minimum en semaine 1');
  });

  it('shares a rank between tied participants, as the server gives it', () => {
    const card = renderCard(ongoing(2, [rank('cumulative_distance', 1, 2)]));

    expect(within(card).getByRole('listitem')).toHaveTextContent('Distance cumulée1er sur 2');
  });

  it('says the week of the elimination instead of a distance once eliminated', () => {
    const card = renderCard(
      ongoing(4, [
        {
          ...rank('elimination', 6, 6),
          elimination: {
            status: 'eliminated',
            eliminated_week: 3,
            minimum_meters: null,
            distance_meters: 0,
            week_ends_at: null,
            progress_meters: null,
            double_or_nothing: false,
          },
        },
      ]),
    );

    const elimination = within(card).getByRole('listitem');
    expect(elimination).toHaveTextContent('Éliminé en semaine 3');
    expect(elimination).not.toHaveTextContent('progression');
  });

  it('shows a negative total progress as is, in English', async () => {
    await i18n.changeLanguage('en');
    try {
      const card = renderCard(
        ongoing(2, [
          {
            ...rank('elimination', 3, 4),
            elimination: {
              status: 'in_progress',
              eliminated_week: null,
              minimum_meters: 12_000,
              distance_meters: 2_500,
              week_ends_at: '2026-11-28T05:00:00Z',
              progress_meters: -7_500,
              double_or_nothing: false,
            },
          },
        ]),
      );

      const elimination = within(card).getByRole('listitem');
      expect(elimination).toHaveTextContent('2.5 km / 12 km');
      expect(elimination).toHaveTextContent('-7.5 km of progress');
    } finally {
      await i18n.changeLanguage('fr');
    }
  });

  it('shows the week to someone outside the challenge, in its time zone, without lines', () => {
    const card = renderCard(
      { ...ongoing(3, []), my_role: 'outsider', my_status: null, my_week: null },
      'Europe/Paris',
    );

    // 23:59 in Montréal, not 5:59 in Paris.
    expect(card).toHaveTextContent('Semaine 3 sur 4 · se termine vendredi 27 nov., 23:59');
    expect(within(card).queryByRole('list')).not.toBeInTheDocument();
    expect(card).toHaveTextContent('Public · 8 participants');
    expect(card).not.toHaveTextContent('tu ');
  });

  it('shows no week when the server gives no current week', () => {
    const card = renderCard({
      ...ongoing(3, []),
      current_week: null,
      week_ends_at: null,
      my_week: null,
    });

    expect(card).not.toHaveTextContent('Semaine');
    expect(card).not.toHaveTextContent('Sem.');
  });

  it('counts the days before an upcoming challenge, and says I abandoned it', () => {
    // Sunday 22 November, 23:00 in Montréal (already the 23rd in UTC).
    const now = new Date('2026-11-23T04:00:00Z');
    const card = renderCard(
      {
        ...base,
        title: 'Challenge des braves',
        status: 'upcoming',
        starts_at: '2026-12-01T05:00:00Z',
        ends_at: '2027-01-12T05:00:00Z',
        participant_count: 1,
        my_status: 'abandoned',
        my_week: null,
      },
      'America/Montreal',
      now,
    );

    expect(within(card).getByText('Abandonné')).toBeInTheDocument();
    expect(within(card).getByText('Tu as abandonné')).toBeInTheDocument();
    expect(card).toHaveTextContent('Commence mardi 1 déc. · dans 9 jours');
    expect(card).toHaveTextContent(
      "Du 1 déc. 2026 au 11 janv. 2027 · Public · 1 participant · tu l'as créé",
    );
  });

  it('says an upcoming challenge starts today once its first day has come', () => {
    // Just past the start, before the server says it is ongoing.
    const now = new Date('2026-12-01T05:00:30Z');
    const card = renderCard(
      { ...base, status: 'upcoming', starts_at: '2026-12-01T05:00:00Z' },
      'America/Montreal',
      now,
    );

    expect(card).toHaveTextContent("Commence mardi 1 déc. · aujourd'hui");
  });

  it('shows my best result in a finished challenge, and its last day', () => {
    const card = renderCard({
      ...base,
      title: 'Défi d’octobre',
      status: 'finished',
      visibility: 'private',
      participant_count: 5,
      my_role: 'participant',
      starts_at: '2026-10-05T04:00:00Z',
      ends_at: '2026-11-01T04:00:00Z',
      my_week: null,
      best_result: { type: 'cumulative_distance', rank: 2, ranked_count: 5 },
    });

    expect(card).toHaveTextContent('2e en distance cumulée · ton meilleur résultat');
    expect(card).toHaveTextContent(
      'Terminé le 31 oct. 2026 · Privé · 5 participants · tu participes',
    );
  });

  it('keeps the name of the Grand prix in my best result', () => {
    const card = renderCard({
      ...base,
      status: 'finished',
      my_week: null,
      best_result: { type: 'points', rank: 1, ranked_count: 5 },
    });

    expect(card).toHaveTextContent('1er en Grand prix');
  });

  it('keeps the capitals of the total elevation gain in my best result', () => {
    const card = renderCard({
      ...base,
      status: 'finished',
      my_week: null,
      best_result: { type: 'cumulative_elevation', rank: 1, ranked_count: 5 },
    });

    expect(card).toHaveTextContent('1er en D+ cumulé');
  });

  it('shows my rank in the total elevation gain of an ongoing challenge', () => {
    const card = renderCard(
      ongoing(2, [rank('cumulative_time', 3, 6), rank('cumulative_elevation', 1, 6)]),
    );

    const rows = within(card).getAllByRole('listitem');
    expect(rows[1]).toHaveTextContent('D+ cumulé');
    expect(rows[1]).toHaveTextContent('1er sur 6');
  });

  it('says I abandoned an ongoing challenge, with its week but without my lines', () => {
    const card = renderCard({
      ...ongoing(2, []),
      my_role: 'abandoned',
      my_status: 'abandoned',
      my_week: null,
    });

    expect(within(card).getByText('Tu as abandonné')).toBeInTheDocument();
    expect(card).toHaveTextContent('Semaine 2 sur 4 · se termine vendredi 27 nov., 23:59');
    expect(within(card).queryByRole('list')).not.toBeInTheDocument();
    expect(card).not.toHaveTextContent('tu ');
  });

  it('shows the bar of an elimination in progress, without a pill', () => {
    const card = renderCard(
      ongoing(2, [
        {
          ...rank('elimination', 3, 6),
          elimination: {
            status: 'in_progress',
            eliminated_week: null,
            minimum_meters: 20_000,
            distance_meters: 5_000,
            week_ends_at: '2026-11-28T05:00:00Z',
            progress_meters: null,
            double_or_nothing: false,
          },
        },
      ]),
    );

    const row = within(card).getByRole('listitem');
    expect(row).toHaveTextContent('5 km / 20 km');
    expect(within(row).queryByText('En cours')).not.toBeInTheDocument();
    expect(card).not.toHaveClass('border-risk-border');
  });

  it('shows no best result when the server gives none', () => {
    const card = renderCard({ ...base, status: 'finished', my_week: null, best_result: null });

    expect(card).not.toHaveTextContent('meilleur résultat');
  });

  it('names the challenge time zone when the device is elsewhere', () => {
    const zone = otherTimeZoneName('America/Montreal', 'Europe/Paris', 'fr');
    const card = renderCard({ ...base, status: 'finished' }, 'Europe/Paris');

    expect(card).toHaveTextContent(`Terminé le 29 nov. 2026 · ${zone} · Public`);
  });
});
