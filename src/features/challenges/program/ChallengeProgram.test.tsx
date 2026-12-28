import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import i18n from 'i18next';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider, type InitialEntry } from 'react-router';
import type { ChallengeDetail } from '../../../api/hooks/useChallenges';
import { mockChallengeDetail, mockChallenges, mockMe } from '../../../mocks/handlers';
import { server } from '../../../mocks/server';
import { routes } from '../../../routes/routes';
import { AppProviders } from '../../../test/AppProviders';
import { createFakeAuth } from '../../../test/fakeAuth';

// The program in the page of its challenge, where its access is decided.

const summary = mockChallenges[1];
if (!summary) throw new Error('No mock challenge');
const id = summary.id;

// An ongoing challenge of Montréal, in week 3, joined by the user.
const base: ChallengeDetail = {
  ...mockChallengeDetail(summary),
  status: 'ongoing',
  my_role: 'participant',
  my_status: 'active',
  can_join: false,
  current_week: 3,
  week_ends_at: '2026-11-23T05:00:00Z',
};

// A challenge of Montréal starting on Sunday 29 November 2026, for 6 weeks.
const upcoming: ChallengeDetail = {
  ...mockChallengeDetail(summary),
  status: 'upcoming',
  my_role: 'participant',
  my_status: 'active',
  visibility: 'public',
  members_can_invite: true,
  can_join: false,
  starts_at: '2026-11-29T05:00:00Z',
  ends_at: '2027-01-10T05:00:00Z',
  registration_deadline: '2026-12-06T05:00:00Z',
  current_week: null,
  week_ends_at: null,
  week_count: 6,
  reference_sport: 'run',
  categories: [
    { type: 'cumulative_time', position: 1, params: {} },
    { type: 'cumulative_distance', position: 2, params: {} },
    { type: 'elimination', position: 3, params: { sport: 'run', step_meters: 2000 } },
    { type: 'points', position: 4, params: { criteria: ['longest_duration'], podium: 10 } },
  ],
};

function answer(detail: Partial<ChallengeDetail>) {
  server.use(
    http.get('*/api/v1/challenges/:challengeId', () =>
      HttpResponse.json<ChallengeDetail>({ ...base, ...detail }),
    ),
  );
}

/** Renders the app at `path`, on a device in the given time zone. */
function renderAt(path: InitialEntry, deviceTimeZone = 'America/Montreal') {
  const resolved = Intl.DateTimeFormat.prototype.resolvedOptions;
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(function (
    this: Intl.DateTimeFormat,
  ) {
    return { ...resolved.call(this), timeZone: deviceTimeZone };
  });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <AppProviders auth={createFakeAuth({ isAuthenticated: true, user: { id: 'auth0|1' } })}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
}

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  // Unmount first: a mounted page would apply its profile language again.
  cleanup();
  await i18n.changeLanguage('fr');
});

describe('ChallengeProgram', () => {
  describe('once started', () => {
    const wod = {
      id: 'w1',
      day: '2026-10-27',
      title: 'Fran',
      coach_note: 'Rythme régulier',
    };
    const open = (detail: Partial<ChallengeDetail>, ...answers: Response[]) => {
      const list = vi.fn(() => answers.shift() ?? HttpResponse.json({ wods: [wod] }));
      server.use(http.get('*/api/v1/challenges/:challengeId/wods', list));
      answer({ reference_sport: 'crossfit', ...detail });
      renderAt(`/challenges/${id}/program`, 'Europe/Paris');
      return list;
    };
    const refusal = (status: number) =>
      HttpResponse.json({ error: { code: 'not_found', message: '' } }, { status });
    it.each([3, null])('shows the current week, else the last (%s)', async (current_week) => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-11-20T12:00:00Z'));
      const week = {
        starts_at: '2026-10-26T04:00:00Z',
        ends_at: '2026-11-02T05:00:00Z',
        locks_at: '2026-11-02T12:00:00Z',
      };
      const weeks = [3, 4].map((number) => ({ number, ...week }));
      open({ weeks, current_week, status: current_week ? 'ongoing' : 'finished' }, refusal(500));
      fireEvent.click(await screen.findByRole('button', { name: 'Réessayer' }));
      const name = `Programme · Semaine ${current_week ?? 4}`;
      const region = await screen.findByRole('region', { name });
      expect(region).toHaveTextContent(/Du 26 oct\. au 1 nov\. · Chaque.*heure de l’Est/);
      const days = within(region).getAllByRole('listitem');
      // The 7 days.
      expect(days).toHaveLength(7);
      expect(days[0]).toHaveTextContent(/^lundi 26 oct\. · Pas de WOD$/);
      // Its card: title, coach note, then its ranking.
      expect(days[1]).toHaveTextContent(/^mardi 27 oct\.FranCoachRythme régulierClassement$/);
      // Under the title on a phone and in « Détails » from md.
      expect(screen.getAllByRole('link', { name: 'Programme', current: 'page' })).toHaveLength(2);
      // Not a creator: no copy.
      expect(screen.queryByRole('link', { name: /^Dupliquer/ })).not.toBeInTheDocument();
    });

    const threeWeeks = {
      current_week: 2,
      weeks: [
        {
          number: 1,
          starts_at: '2026-10-19T04:00:00Z',
          ends_at: '2026-10-26T04:00:00Z',
          locks_at: '2026-10-26T11:00:00Z',
        },
        {
          number: 2,
          starts_at: '2026-10-26T04:00:00Z',
          ends_at: '2026-11-02T05:00:00Z',
          locks_at: '2026-11-02T12:00:00Z',
        },
        {
          number: 3,
          starts_at: '2026-11-02T05:00:00Z',
          ends_at: '2026-11-09T05:00:00Z',
          locks_at: '2026-11-09T12:00:00Z',
        },
      ],
    };
    const weekChoices = async () => {
      const picker = await screen.findByRole('group', { name: 'Semaines du défi' });
      return within(picker).getAllByRole('button');
    };

    it('opens the past weeks to a participant, not the next ones', async () => {
      open(threeWeeks);
      const [first, current, ...others] = await weekChoices();
      expect(others).toHaveLength(0);
      expect(current).toHaveAccessibleName('S2');
      expect(current).toHaveAttribute('aria-pressed', 'true');
      fireEvent.click(first as HTMLElement);
      expect(first).toHaveAttribute('aria-pressed', 'true');
      const region = screen.getByRole('region', { name: 'Programme · Semaine 1' });
      expect(within(region).getAllByRole('listitem')[0]).toHaveTextContent(/^lundi 19 oct\./);
    });

    it('opens the next weeks to a creator, said as upcoming', async () => {
      open({ ...threeWeeks, my_role: 'creator' });
      const next = (await weekChoices())[2] as HTMLElement;
      expect(next).toHaveAccessibleName('S3 (à venir)');
      fireEvent.click(next);
      expect(screen.getByRole('region', { name: 'Programme · Semaine 3' })).toBeInTheDocument();
    });

    it.each([
      ['creator', { week: 3 }, 3],
      ['creator', { week: 1 }, 1],
      ['participant', { week: 3 }, 2],
      ['creator', { week: 99 }, 2],
      ['creator', { week: '3' }, 2],
      ['creator', undefined, 2],
    ] as const)(
      'opens to a %s with the history state %o the week %i',
      async (my_role, state, week) => {
        server.use(
          http.get('*/api/v1/challenges/:challengeId/wods', () => HttpResponse.json({ wods: [] })),
        );
        answer({ reference_sport: 'crossfit', ...threeWeeks, my_role });
        renderAt({ pathname: `/challenges/${id}/program`, state });
        const name = `Programme · Semaine ${week}`;
        expect(await screen.findByRole('region', { name })).toBeInTheDocument();
      },
    );

    it('shows no choice when a single week is open', async () => {
      open({ ...threeWeeks, current_week: 1 });
      await screen.findByRole('region', { name: 'Programme · Semaine 1' });
      expect(screen.queryByRole('group', { name: 'Semaines du défi' })).not.toBeInTheDocument();
    });

    it('marks today in the time zone of the challenge, read again on return', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      // Still Tuesday 27 in Montréal, Wednesday 28 in Paris.
      vi.setSystemTime(new Date('2026-10-28T02:00:00Z'));
      open(threeWeeks);
      const marked = async () => (await screen.findByText("Aujourd'hui")).closest('li');
      expect(await marked()).toHaveTextContent(/^mardi 27 oct\.Aujourd'huiFran/);
      expect(await marked()).toHaveClass('border-accent');

      vi.setSystemTime(new Date('2026-10-28T12:00:00Z'));
      act(() => void document.dispatchEvent(new Event('visibilitychange')));
      expect(await marked()).toHaveTextContent(/^mercredi 28 oct\.Aujourd'hui · Pas de WOD$/);
      expect(await marked()).toHaveClass('border-dashed', 'border-accent');
      expect(screen.getAllByText("Aujourd'hui")).toHaveLength(1);

      // Not in another week.
      fireEvent.click((await weekChoices())[0] as HTMLElement);
      expect(screen.queryByText("Aujourd'hui")).not.toBeInTheDocument();
    });

    it.each([
      // The last day of the challenge in Montréal, already over in Paris.
      ['creator', '2026-11-09T04:59:00Z', true],
      ['creator', '2026-11-09T05:00:00Z', false],
      ['participant', '2026-10-27T12:00:00Z', false],
      ['abandoned', '2026-10-27T12:00:00Z', false],
    ] as const)('links a %s at %s to the page to add a WOD: %s', async (my_role, now, linked) => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(now));
      open({ ...threeWeeks, my_role });
      await screen.findByRole('region', { name: 'Programme · Semaine 2' });
      const link = screen.queryByRole('link', { name: 'Ajouter un WOD' });
      if (linked) expect(link).toHaveAttribute('href', `/challenges/${id}/program/new`);
      else expect(link).not.toBeInTheDocument();
    });

    it('shows the WODs of a day under it, in the order of the server', async () => {
      const grace = { ...wod, id: 'w2', title: 'Grace' };
      open(threeWeeks, HttpResponse.json({ wods: [wod, grace] }));
      const region = await screen.findByRole('region', { name: 'Programme · Semaine 2' });
      const tuesday = within(region).getByRole('heading', { level: 3, name: 'mardi 27 oct.' });
      const day = tuesday.closest('li');
      if (!day) throw new Error('No day');
      const rankings = within(day).getAllByRole('link', { name: /^Classement du WOD / });
      expect(rankings.map((link) => link.getAttribute('href'))).toEqual(
        ['w1', 'w2'].map((wodId) => `/challenges/${id}/program/${wodId}/ranking`),
      );
    });

    describe('result of a WOD', () => {
      const grace = { ...wod, id: 'w2', title: 'Grace', my_result_activity_id: 'a1' };
      const openAt = async (now: string, detail: Partial<ChallengeDetail> = {}) => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date(now));
        open({ ...threeWeeks, ...detail }, HttpResponse.json({ wods: [wod, grace] }));
        fireEvent.click((await weekChoices())[1] as HTMLElement);
      };
      const resultLinks = () =>
        screen
          .queryAllByRole('link', { name: /^(Valider ce WOD|Modifier mon résultat)/ })
          .map((link) => [link.getAttribute('aria-label'), link.getAttribute('href')]);
      const bothLinks = [
        ['Valider ce WOD\u00a0: Fran', `/activities/new?from=${id}&wod=w1`],
        ['Modifier mon résultat du WOD Grace', '/activities/a1/edit'],
      ];

      it.each([
        ['during the week', '2026-10-27T12:00:00Z', {}],
        ['once the week is over, not locked', '2026-11-02T11:59:59Z', { current_week: 3 }],
        [
          'once the challenge is finished, not locked',
          '2026-11-02T11:59:59Z',
          { status: 'finished', current_week: null, weeks: threeWeeks.weeks.slice(0, 2) },
        ],
        ['to a creator who takes part', '2026-10-27T12:00:00Z', { my_role: 'creator' }],
      ] as const)('is entered or changed from its card %s', async (_when, now, detail) => {
        await openAt(now, detail);
        expect(resultLinks()).toEqual(bothLinks);
        expect(screen.getByText('Valider ce WOD')).toBeInTheDocument();
        expect(screen.getByText('Modifier mon résultat')).toBeInTheDocument();
      });

      it.each([
        ['from the lock of the week', '2026-11-02T12:00:00Z', { current_week: 3 }],
        [
          'by a creator not taking part',
          '2026-10-27T12:00:00Z',
          { my_role: 'creator', my_status: null },
        ],
        ['by one who abandoned', '2026-10-27T12:00:00Z', { my_status: 'abandoned' }],
      ] as const)('is neither entered nor changed %s', async (_when, now, detail) => {
        await openAt(now, detail);
        expect(resultLinks()).toEqual([]);
        // The ranking stays.
        expect(screen.getAllByRole('link', { name: /^Classement du WOD / })).toHaveLength(2);
      });

      it('is not entered for a week to come', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-10-27T12:00:00Z'));
        const coming = { ...wod, day: '2026-11-03' };
        open({ ...threeWeeks, my_role: 'creator' }, HttpResponse.json({ wods: [coming] }));
        fireEvent.click((await weekChoices())[2] as HTMLElement);
        expect(screen.getByText('Fran')).toBeInTheDocument();
        expect(resultLinks()).toEqual([]);
      });
    });

    it('links a creator who abandoned to the page to add a WOD', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-10-27T12:00:00Z'));
      open({ ...threeWeeks, my_role: 'creator', my_status: 'abandoned' });
      expect(await screen.findByRole('link', { name: 'Ajouter un WOD' })).toBeInTheDocument();
    });

    it('still links to the page to add a WOD once every day left has one', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-11-08T12:00:00Z'));
      const last = { ...wod, day: '2026-11-08' };
      open({ ...threeWeeks, my_role: 'creator' }, HttpResponse.json({ wods: [last] }));
      await screen.findByRole('region', { name: 'Programme · Semaine 2' });
      // A day takes several WODs.
      expect(screen.getByRole('link', { name: 'Ajouter un WOD' })).toBeInTheDocument();
    });

    it('is in English too', async () => {
      server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language: 'en' })));
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-10-27T12:00:00Z'));
      open({ ...threeWeeks, my_role: 'creator' });
      expect(await screen.findByRole('button', { name: 'W3 (upcoming)' })).toBeInTheDocument();
      expect(screen.getByText('Today')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Add a WOD' })).toBeInTheDocument();
    });

    it.each([{ my_role: 'outsider' }, { reference_sport: 'run' }] as const)(
      'is neither shown nor asked for with %o',
      async (detail) => {
        const list = open(detail);
        expect(await screen.findByText("Ce programme n'est pas disponible.")).toBeInTheDocument();
        expect(screen.queryByRole('link', { name: 'Programme' })).not.toBeInTheDocument();
        expect(list).not.toHaveBeenCalled();
      },
    );

    it('says the same when the API refuses, in English too', async () => {
      server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language: 'en' })));
      open({}, refusal(404));
      expect(await screen.findByText("This program isn't available.")).toBeInTheDocument();
      expect(screen.getAllByRole('link', { name: 'Program' })).toHaveLength(2);
    });
  });

  describe('before the start', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      // 7 days, 1 h and 31 min before the start.
      vi.setSystemTime(new Date('2026-11-22T03:28:30Z'));
    });

    const crossfit: Partial<ChallengeDetail> = {
      reference_sport: 'crossfit',
      weeks: [
        {
          number: 1,
          starts_at: '2026-11-29T05:00:00Z',
          ends_at: '2026-12-06T05:00:00Z',
          locks_at: '2026-12-06T12:00:00Z',
        },
        {
          number: 2,
          starts_at: '2026-12-06T05:00:00Z',
          ends_at: '2026-12-13T05:00:00Z',
          locks_at: '2026-12-13T12:00:00Z',
        },
      ],
    };
    const open = (section: string, detail: Partial<ChallengeDetail>, state?: unknown) => {
      const list = vi.fn(() => HttpResponse.json({ wods: [] }));
      server.use(http.get('*/api/v1/challenges/:challengeId/wods', list));
      answer({ ...upcoming, ...crossfit, ...detail });
      renderAt({ pathname: `/challenges/${id}${section}`, state });
      return list;
    };

    it.each(['', '/program'])('opens to a creator at its first week (%s)', async (section) => {
      open(section, { my_role: 'creator' });

      const program = await screen.findByRole('region', { name: 'Programme · Semaine 1' });
      expect(within(program).getByRole('button', { name: 'S1 (à venir)' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(within(program).getByRole('link', { name: 'Ajouter un WOD' })).toHaveAttribute(
        'href',
        `/challenges/${id}/program/new`,
      );
      expect(
        screen.queryByRole('navigation', { name: 'Sections du défi' }),
      ).not.toBeInTheDocument();
    });

    it('opens at the week of the WOD just published, for a creator who abandoned too', async () => {
      open('/program', { my_role: 'creator', my_status: 'abandoned' }, { week: 2 });

      expect(
        await screen.findByRole('region', { name: 'Programme · Semaine 2' }),
      ).toBeInTheDocument();
    });

    it('is in English too', async () => {
      server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language: 'en' })));
      open('/program', { my_role: 'creator' });

      const program = await screen.findByRole('region', { name: 'Program · Week 1' });
      expect(within(program).getByRole('link', { name: 'Add a WOD' })).toBeInTheDocument();
    });

    it.each([
      { my_role: 'participant' },
      { my_role: 'abandoned' },
      { my_role: 'invited' },
      { my_role: 'outsider' },
      { my_role: 'creator', reference_sport: 'run' },
    ] as const)('is neither shown nor asked for with %o, even at its address', async (detail) => {
      const list = open('/program', detail);

      expect(await screen.findByRole('heading', { name: 'Comment on gagne' })).toBeInTheDocument();
      expect(screen.queryByText(/Programme/)).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Ajouter un WOD' })).not.toBeInTheDocument();
      expect(list).not.toHaveBeenCalled();
    });
  });
});
