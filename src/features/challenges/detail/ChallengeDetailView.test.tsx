import { focusManager } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import i18n from 'i18next';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { createMemoryRouter, RouterProvider, type InitialEntry } from 'react-router';
import type { ChallengeDetail } from '../../../api/hooks/useChallenges';
import { mockChallengeDetail, mockChallenges, mockMe } from '../../../mocks/handlers';
import { server } from '../../../mocks/server';
import { routes } from '../../../routes/routes';
import { AppProviders } from '../../../test/AppProviders';
import { ChallengeDetailView } from './ChallengeDetailView';
import { createFakeAuth } from '../../../test/fakeAuth';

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

let requests = 0;

function answer(detail: Partial<ChallengeDetail>) {
  server.use(
    http.get('*/api/v1/challenges/:challengeId', () => {
      requests += 1;
      return HttpResponse.json<ChallengeDetail>({ ...base, ...detail });
    }),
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

const title = () => screen.findByRole('heading', { level: 1, name: summary.title });

beforeEach(() => {
  requests = 0;
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  // Unmount first: a mounted page would apply its profile language again.
  cleanup();
  await i18n.changeLanguage('fr');
});

describe('ChallengeDetailView', () => {
  it('keeps its header and shows the loading state while the code of a section loads', async () => {
    answer({});
    let loaded: (section: { Component: () => ReactNode }) => void = () => undefined;
    const router = createMemoryRouter(
      [
        {
          path: '/challenges/:challengeId',
          element: <ChallengeDetailView />,
          children: [
            { index: true, element: <p>first section</p> },
            { path: 'participants', lazy: () => new Promise((resolve) => (loaded = resolve)) },
          ],
        },
      ],
      { initialEntries: [`/challenges/${id}`] },
    );
    render(
      <AppProviders auth={createFakeAuth({ isAuthenticated: true, user: { id: 'auth0|1' } })}>
        <RouterProvider router={router} />
      </AppProviders>,
    );
    expect(await screen.findByText('first section')).toBeInTheDocument();

    act(() => void router.navigate(`/challenges/${id}/participants`));
    expect(await screen.findByRole('status', { busy: true })).toHaveTextContent(/^Chargement…$/);
    expect(screen.queryByText('first section')).not.toBeInTheDocument();
    expect(await title()).toBeInTheDocument();

    await act(async () => loaded({ Component: () => <p>participants section</p> }));
    expect(await screen.findByText('participants section')).toBeInTheDocument();
  });

  it('shows the header: facts, week of the weeks, description, and the week in a banner', async () => {
    answer({ description: 'Bougez !', participant_count: 8 });
    renderAt(`/challenges/${id}`);

    expect(await title()).toBeInTheDocument();
    // The server's numbers: participants, categories, current and total weeks.
    expect(screen.getByText('8 participants')).toBeInTheDocument();
    expect(screen.getByText('3 catégories')).toBeInTheDocument();
    expect(screen.getByText('Semaine 3 sur 4')).toBeInTheDocument();
    expect(screen.getByText('Tu participes')).toBeInTheDocument();
    expect(screen.getByText('Bougez !')).toBeInTheDocument();
    // In the challenge time zone, the device's here: not named.
    expect(
      screen.getByText('Semaine 3 · se termine dimanche 22 novembre à 23:59'),
    ).toBeInTheDocument();
    expect(await screen.findByText('Classements mis à jour : 18 nov., 10:00')).toBeInTheDocument();
    // Gone from the header: the status and role pills.
    expect(screen.queryByText('En cours')).not.toBeInTheDocument();
    expect(screen.queryByText('Participant')).not.toBeInTheDocument();
  });

  it('names the challenge time zone in the banner when the device is elsewhere', async () => {
    answer({});
    renderAt(`/challenges/${id}`, 'Europe/Paris');

    expect(await title()).toBeInTheDocument();
    // Still the hour of Montréal, not of Paris, and said so.
    expect(
      screen.getByText(/^Semaine 3 · se termine dimanche 22 novembre à 23:59, \S/),
    ).toBeInTheDocument();
  });

  it('says the results are final in place of the banner once finished', async () => {
    answer({ status: 'finished', current_week: null, week_ends_at: null });
    renderAt(`/challenges/${id}`);

    expect(await screen.findByText(/^Résultats définitifs/)).toBeInTheDocument();
    expect(screen.queryByText(/se termine/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Semaine \d sur/)).not.toBeInTheDocument();
  });

  it('names a single category in the singular', async () => {
    answer({ categories: [{ type: 'cumulative_time', position: 1, params: {} }] });
    renderAt(`/challenges/${id}`);

    expect(await screen.findByText('1 catégorie')).toBeInTheDocument();
  });

  it.each([
    ['participant', 'active', true],
    ['creator', 'active', true],
    ['abandoned', 'abandoned', false],
    ['creator', 'abandoned', false],
    ['outsider', null, false],
  ] as const)('shows « Tu participes » to a %s (%s): %s', async (role, status, shown) => {
    answer({ my_role: role, my_status: status });
    renderAt(`/challenges/${id}`);

    expect(await title()).toBeInTheDocument();
    if (shown) expect(screen.getByText('Tu participes')).toBeInTheDocument();
    else expect(screen.queryByText('Tu participes')).not.toBeInTheDocument();
  });

  it('offers an active participant of an ongoing challenge to add an activity', async () => {
    // In week 1, before the end of the registrations: the user may invite too.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-05T12:00:00Z'));
    answer({ current_week: 1, members_can_invite: true });
    renderAt(`/challenges/${id}`);

    expect(await title()).toBeInTheDocument();
    const add = screen.getByRole('link', { name: 'Ajouter une activité' });
    expect(add).toHaveAttribute('href', `/activities/new?from=${id}`);
    expect(add).toHaveClass('bg-accent');
    // One primary action: inviting stays secondary during the challenge.
    expect(screen.getByRole('button', { name: 'Inviter des amis' })).not.toHaveClass('bg-accent');
  });

  it.each([
    ['an upcoming challenge', { status: 'upcoming', current_week: null, week_ends_at: null }],
    ['a finished challenge', { status: 'finished', current_week: null, week_ends_at: null }],
    ['a visitor', { my_role: 'outsider', my_status: null }],
    // Left or excluded: the API says abandoned for both.
    ['a participant who left', { my_role: 'abandoned', my_status: 'abandoned' }],
    ['a creator who does not take part', { my_role: 'creator', my_status: null }],
  ] as const)('offers no activity to add for %s', async (_, detail) => {
    answer(detail);
    renderAt(`/challenges/${id}`);

    expect(await title()).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Ajouter une activité' })).not.toBeInTheDocument();
  });

  it('says the registration is open only when the server allows joining', async () => {
    answer({ my_role: 'outsider', my_status: null, can_join: true });
    renderAt(`/challenges/${id}`);

    expect(await title()).toBeInTheDocument();
    expect(
      screen.getByText("Inscriptions ouvertes jusqu'au lundi 9 novembre à 00 h."),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Rejoindre le défi' })).toBeInTheDocument();
  });

  it.each([
    [
      'abandoned',
      'abandoned',
      "Tu as abandonné ce défi : c'est définitif, tu ne peux plus le rejoindre.",
    ],
    [
      'creator',
      'abandoned',
      "Tu as abandonné ce défi : c'est définitif, tu ne peux plus le rejoindre.",
    ],
    [
      'outsider',
      null,
      'Les inscriptions sont closes depuis la fin de la semaine 1, le lundi 9 novembre à 00 h.',
    ],
    [
      'invited',
      null,
      'Les inscriptions sont closes depuis la fin de la semaine 1, le lundi 9 novembre à 00 h.',
    ],
  ] as const)('explains why a %s (%s) cannot join', async (role, status, reason) => {
    // can_join and my_status decide: the page compares no date.
    answer({ my_role: role, my_status: status, can_join: false });
    renderAt(`/challenges/${id}`);

    expect(await title()).toBeInTheDocument();
    expect(screen.getByText(reason)).toBeInTheDocument();
    expect(screen.queryByText(/Inscriptions ouvertes/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Rejoindre le défi' })).not.toBeInTheDocument();
  });

  describe('joining', () => {
    let joins = 0;

    beforeEach(() => {
      joins = 0;
      answer({ my_role: 'outsider', my_status: null, can_join: true });
    });

    function joinAnswers(response: () => Response) {
      server.use(
        http.post('*/api/v1/challenges/:challengeId/join', () => {
          joins += 1;
          return response();
        }),
      );
    }

    // An arrow, not a hoisted function, so that `summary` stays narrowed.
    const openConfirmation = async () => {
      // A section without statuses of its own (the leaderboard and the
      // participants show theirs), so the outcome is the only one.
      renderAt(`/challenges/${id}/activities`);
      fireEvent.click(await screen.findByRole('button', { name: 'Rejoindre le défi' }));
      return screen.getByRole('dialog', { name: `Rejoindre « ${summary.title} » ?` });
    };

    it('asks for a confirmation that says the activities will be visible', async () => {
      joinAnswers(() => HttpResponse.json({ ...base }, { status: 201 }));
      const dialog = await openConfirmation();

      expect(dialog).toHaveAccessibleDescription(
        'Tes activités (date, sport, durée, distance) seront visibles par les autres participants du défi.',
      );
      fireEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(joins).toBe(0);
    });

    it('joins on confirmation and reloads the challenge, its lists and leaderboards', async () => {
      const joined: ChallengeDetail = {
        ...base,
        my_role: 'participant',
        my_status: 'active',
        can_join: false,
      };
      joinAnswers(() => HttpResponse.json(joined, { status: 201 }));
      const dialog = await openConfirmation();
      const before = requests;
      answer(joined);

      fireEvent.click(within(dialog).getByRole('button', { name: 'Rejoindre' }));

      // Found by its text: the abandon's status, empty, is on the page too.
      const outcome = await screen.findByText('Tu participes à ce défi.');
      await vi.waitFor(() => expect(outcome).toHaveAttribute('role', 'status'));
      // The button is gone: the focus moves to the outcome.
      expect(outcome).toHaveFocus();
      expect(screen.getByText('Tu participes')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Rejoindre le défi' })).not.toBeInTheDocument();
      expect(joins).toBe(1);
      // Every challenge query is invalidated: the page's, so the lists and
      // the leaderboards (same root key) reload too.
      await vi.waitFor(() => expect(requests).toBeGreaterThan(before));
    });

    it('keeps the button focusable but inert while the join is sent', async () => {
      let release: () => void = () => undefined;
      const sent = new Promise<void>((resolve) => {
        release = resolve;
      });
      server.use(
        http.post('*/api/v1/challenges/:challengeId/join', async () => {
          joins += 1;
          await sent;
          return HttpResponse.json({ ...base }, { status: 201 });
        }),
      );
      const dialog = await openConfirmation();
      fireEvent.click(within(dialog).getByRole('button', { name: 'Rejoindre' }));

      const busy = await screen.findByRole('button', { name: 'Inscription…' });
      expect(busy).toHaveAttribute('aria-disabled', 'true');
      expect(busy).toBeEnabled();
      fireEvent.click(busy);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(joins).toBe(1);
      answer({});
      release();
      expect(await screen.findByText('Tu participes à ce défi.')).toBeInTheDocument();
    });

    it.each([
      [409, 'already_participant', 'Tu participes déjà à ce défi.'],
      [
        422,
        'registration_closed',
        'Les inscriptions à ce défi sont closes depuis la fin de la semaine 1.',
      ],
      [422, 'participation_abandoned', 'Tu as abandonné ce défi : tu ne peux plus le rejoindre.'],
      [422, 'profile_incomplete', "Complète d'abord ton profil : prénom, nom et division."],
    ] as const)('translates a refusal %i %s', async (status, code, message) => {
      joinAnswers(() => HttpResponse.json({ error: { code, message: 'Raw' } }, { status }));
      const dialog = await openConfirmation();

      fireEvent.click(within(dialog).getByRole('button', { name: 'Rejoindre' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(message);
      expect(screen.queryByText('Raw')).not.toBeInTheDocument();
    });

    it('shows why once the reloaded challenge refuses joining', async () => {
      joinAnswers(() =>
        HttpResponse.json(
          { error: { code: 'registration_closed', message: 'Closed' } },
          { status: 422 },
        ),
      );
      const dialog = await openConfirmation();
      answer({ my_role: 'outsider', my_status: null, can_join: false });

      fireEvent.click(within(dialog).getByRole('button', { name: 'Rejoindre' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Les inscriptions sont closes depuis la fin de la semaine 1, le lundi 9 novembre à 00 h.',
      );
      expect(screen.queryByRole('button', { name: 'Rejoindre le défi' })).not.toBeInTheDocument();
    });
  });

  describe('abandoning', () => {
    let abandons = 0;
    const abandoned: ChallengeDetail = {
      ...base,
      my_role: 'abandoned',
      my_status: 'abandoned',
      can_join: false,
    };

    beforeEach(() => {
      abandons = 0;
      answer({});
    });

    function abandonAnswers(response: () => Response | Promise<Response>) {
      server.use(
        http.post('*/api/v1/challenges/:challengeId/abandon', () => {
          abandons += 1;
          return response();
        }),
      );
    }

    // An arrow, not a hoisted function, so that `summary` stays narrowed.
    const openConfirmation = async (render = true) => {
      // A section without statuses of its own (the leaderboard and the
      // participants show theirs), so the outcome is the only one.
      if (render) renderAt(`/challenges/${id}/activities`);
      fireEvent.click(await screen.findByRole('button', { name: "Plus d'actions" }));
      fireEvent.click(screen.getByRole('button', { name: 'Abandonner le défi' }));
      return screen.getByRole('dialog', { name: `Abandonner « ${summary.title} » ?` });
    };

    it('asks for a confirmation that says it is final and off the podium', async () => {
      abandonAnswers(() => HttpResponse.json(abandoned));
      const dialog = await openConfirmation();

      expect(dialog).toHaveAccessibleDescription(
        "C'est définitif : tu es éliminé de toutes les catégories et tu apparais « A abandonné » dans les classements, hors podium. Tu ne pourras plus rejoindre ce défi.",
      );
      fireEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(abandons).toBe(0);
      // The focus is back on the menu's button.
      expect(screen.getByRole('button', { name: "Plus d'actions" })).toHaveFocus();
    });

    it('abandons on confirmation and reloads the challenge, its lists and leaderboards', async () => {
      abandonAnswers(() => HttpResponse.json(abandoned));
      const before = requests;
      const dialog = await openConfirmation();
      answer(abandoned);

      fireEvent.click(within(dialog).getByRole('button', { name: 'Abandonner' }));

      // The reloaded challenge may say it first: it becomes the announced
      // outcome once the abandon has answered.
      const outcome = await screen.findByText(
        "Tu as abandonné ce défi : c'est définitif, tu ne peux plus le rejoindre.",
      );
      await vi.waitFor(() => expect(outcome).toHaveAttribute('role', 'status'));
      // Sent: no longer said to be on its way.
      expect(screen.queryByText('Abandon en cours…')).not.toBeInTheDocument();
      // The button is gone: the focus moves to the outcome.
      expect(outcome).toHaveFocus();
      expect(screen.queryByText('Tu participes')).not.toBeInTheDocument();
      // A participant has no other action: the menu is gone.
      expect(screen.queryByRole('button', { name: "Plus d'actions" })).not.toBeInTheDocument();
      expect(abandons).toBe(1);
      // The lists and the leaderboards (same root key) reload too.
      await vi.waitFor(() => expect(requests).toBeGreaterThan(before));
    });

    it('sends the abandon once when clicked again while it is sent', async () => {
      let release: () => void = () => undefined;
      const sent = new Promise<void>((resolve) => {
        release = resolve;
      });
      abandonAnswers(async () => {
        await sent;
        return HttpResponse.json(abandoned);
      });
      const dialog = await openConfirmation();
      fireEvent.click(within(dialog).getByRole('button', { name: 'Abandonner' }));
      await vi.waitFor(() => expect(abandons).toBe(1));
      // Said while it is sent.
      expect(await screen.findByText('Abandon en cours…')).toHaveAttribute('role', 'status');

      // Asked again from the menu while it is sent: nothing more is sent.
      const again = await openConfirmation(false);
      fireEvent.click(within(again).getByRole('button', { name: 'Abandonner' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(abandons).toBe(1);
      answer(abandoned);
      release();
      expect(
        await screen.findByText(
          "Tu as abandonné ce défi : c'est définitif, tu ne peux plus le rejoindre.",
        ),
      ).toBeInTheDocument();
    });

    it('says the challenge is over when the server refuses', async () => {
      abandonAnswers(() =>
        HttpResponse.json({ error: { code: 'challenge_ended', message: 'Raw' } }, { status: 422 }),
      );
      const dialog = await openConfirmation();
      answer({ status: 'finished', current_week: null, week_ends_at: null });

      fireEvent.click(within(dialog).getByRole('button', { name: 'Abandonner' }));

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('Ce défi est terminé.');
      // The dialog is closed: the focus moves to the message; the reloaded
      // challenge is finished, the menu is gone.
      expect(screen.getByRole('alert')).toHaveFocus();
      await vi.waitFor(() =>
        expect(screen.queryByRole('button', { name: "Plus d'actions" })).not.toBeInTheDocument(),
      );
      expect(screen.queryByText('Raw')).not.toBeInTheDocument();
    });

    it('keeps the creator role of a creator who abandons', async () => {
      const creator = { my_role: 'creator', my_status: 'active' } as const;
      answer(creator);
      abandonAnswers(() => HttpResponse.json({ ...base, ...creator, my_status: 'abandoned' }));
      const dialog = await openConfirmation();
      answer({ ...creator, my_status: 'abandoned' });

      fireEvent.click(within(dialog).getByRole('button', { name: 'Abandonner' }));

      // A creator's page has a second status line, the edit form's: the
      // outcome is found by its text, then becomes a status once answered.
      await vi.waitFor(() =>
        expect(
          screen.getByText(
            "Tu as abandonné ce défi : c'est définitif, tu ne peux plus le rejoindre.",
          ),
        ).toHaveAttribute('role', 'status'),
      );
      // Still a creator: the menu keeps editing and deleting, not abandoning.
      fireEvent.click(screen.getByRole('button', { name: "Plus d'actions" }));
      expect(screen.getByRole('button', { name: 'Supprimer le défi' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Abandonner le défi' })).not.toBeInTheDocument();
    });

    it('keeps the button to try again after a network error', async () => {
      abandonAnswers(() => HttpResponse.error());
      const dialog = await openConfirmation();

      fireEvent.click(within(dialog).getByRole('button', { name: 'Abandonner' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('Connexion impossible.');
      fireEvent.click(screen.getByRole('button', { name: "Plus d'actions" }));
      expect(screen.getByRole('button', { name: 'Abandonner le défi' })).toBeInTheDocument();
    });

    it.each([
      ['a finished challenge', { status: 'finished' }],
      ['an abandoned participation', { my_role: 'abandoned', my_status: 'abandoned' }],
      ['a creator who does not take part', { my_role: 'creator', my_status: null }],
    ] as const)('offers no abandon for %s', async (_, detail) => {
      answer(detail);
      renderAt(`/challenges/${id}`);

      expect(await title()).toBeInTheDocument();
      const menu = screen.queryByRole('button', { name: "Plus d'actions" });
      if (menu) fireEvent.click(menu);
      expect(screen.queryByRole('button', { name: 'Abandonner le défi' })).not.toBeInTheDocument();
    });
  });

  /** « Comment on gagne » of the page. */
  async function howToWin(name = 'Comment on gagne') {
    return (await screen.findByRole('heading', { name })).parentElement as HTMLElement;
  }

  /** The names of the categories, in their order. */
  const categoryNames = (section: HTMLElement) =>
    within(section)
      .getAllByRole('heading', { level: 3 })
      .map((heading) => heading.textContent);

  /** The rows of « Détails », as [term, value]. */
  const detailRows = (section: HTMLElement) =>
    within(section)
      .getAllByRole('term')
      .map((term) => [term.textContent, term.nextElementSibling?.textContent]);

  it('says how each category is won, with its frozen settings, below the sections', async () => {
    answer({});
    renderAt(`/challenges/${id}`);

    const section = await howToWin();
    expect(categoryNames(section)).toEqual([
      'Général',
      'Temps cumulé',
      'Distance cumulée',
      'Course avec élimination',
    ]);
    // The overall ranking first, by medals.
    expect(
      within(section).getByText(
        'Chaque semaine, chaque catégorie a son podium de la semaine, sur le résultat de la semaine : or pour le 1er, argent pour le 2e, bronze pour le 3e, ex æquo compris. À la fin du défi, le podium final de chaque catégorie donne aussi ses médailles. Toutes les médailles se valent.',
      ),
    ).toBeInTheDocument();
    expect(
      within(section).getByText(
        "Le plus d'or gagne, puis le plus d'argent, puis le plus de bronze",
      ),
    ).toBeInTheDocument();
    expect(
      within(section).getByText('Le plus de temps cumulé, tous sports confondus, gagne'),
    ).toBeInTheDocument();
    expect(within(section).getByText('Incrément X : 2 km')).toBeInTheDocument();
    expect(within(section).queryByText(/×0,3/)).not.toBeInTheDocument();
    // Under the title on a phone, in « Détails » from md: one shown at a time.
    expect(screen.getAllByRole('navigation', { name: 'Sections du défi' })).toHaveLength(2);
  });

  it.each([
    ['an ongoing challenge', {}],
    ['an upcoming challenge', { status: 'upcoming', current_week: null, week_ends_at: null }],
  ] as const)(
    'shows no overall card in %s without an overall ranking',
    async (_situation, detail) => {
      answer({ ...detail, has_overall: false });
      renderAt(`/challenges/${id}`);

      const section = await howToWin();
      expect(categoryNames(section)).toEqual([
        'Temps cumulé',
        'Distance cumulée',
        'Course avec élimination',
      ]);
    },
  );

  it('shows the details of an ongoing challenge, read only, without factors', async () => {
    answer({ visibility: 'private' });
    renderAt(`/challenges/${id}`);

    const details = await screen.findByRole('region', { name: 'Détails' });
    expect(detailRows(details)).toEqual([
      ['Période', 'Du 2 nov. au 29 nov.'],
      ['Durée', '4 semaines'],
      ['Fuseau', 'heure de l’Est nord-américain'],
      ['Visibilité', 'Privé'],
      ['Invitations', 'Les participants peuvent inviter'],
      ['Sport de référence', 'Course'],
    ]);
    expect(within(details).queryByText(/×/)).not.toBeInTheDocument();
    expect(within(details).queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('shows only the cumulative time of a challenge that has no other category', async () => {
    answer({ categories: [{ type: 'cumulative_time', position: 1, params: {} }] });
    renderAt(`/challenges/${id}`);

    const section = await howToWin();
    expect(categoryNames(section)).toEqual(['Général', 'Temps cumulé']);
    expect(
      within(section).getByText(
        '1 catégorie, avec son classement et son podium. Fixée à la création.',
      ),
    ).toBeInTheDocument();
  });

  it('shows two categories in their order, without the missing one', async () => {
    answer({
      categories: [
        { type: 'cumulative_time', position: 1, params: {} },
        { type: 'elimination', position: 3, params: { sport: 'run', step_meters: 3000 } },
      ],
    });
    renderAt(`/challenges/${id}`);

    const section = await howToWin();
    expect(categoryNames(section)).toEqual(['Général', 'Temps cumulé', 'Course avec élimination']);
    expect(within(section).getByText('Incrément X : 3 km')).toBeInTheDocument();
  });

  it('names the reference sport of a cycling challenge, in the elimination and the details', async () => {
    answer({
      reference_sport: 'ride',
      categories: [
        { type: 'cumulative_time', position: 1, params: {} },
        { type: 'cumulative_distance', position: 2, params: {} },
        { type: 'elimination', position: 3, params: { sport: 'ride', step_meters: 10_000 } },
      ],
    });
    renderAt(`/challenges/${id}`);

    const section = await howToWin();
    expect(within(section).getByText('Vélo avec élimination')).toBeInTheDocument();
    expect(within(section).getByText(/^Vélo seulement, en distance réelle/)).toBeInTheDocument();
    const details = await screen.findByRole('region', { name: 'Détails' });
    expect(detailRows(details)).toContainEqual(['Sport de référence', 'Vélo']);
  });

  it('shows the criteria, the scale and the minimum of the points, without factors', async () => {
    answer({
      categories: [
        { type: 'cumulative_time', position: 1, params: {} },
        {
          type: 'points',
          position: 4,
          params: {
            criteria: ['longest_distance', 'session_count'],
            podium: 10,
            min_session_seconds: 1200,
          },
        },
      ],
    });
    renderAt(`/challenges/${id}`);

    const section = await howToWin();
    for (const text of [
      'Séance la plus longue en distance',
      'Nombre de séances',
      'Top 10 de chaque semaine et critère : 25, 18, 15, 12, 10, 8, 6, 4, 2 et 1 point',
      'Une séance compte à partir de 20 min',
    ]) {
      expect(within(section).getByText(text)).toBeInTheDocument();
    }
    const details = await screen.findByRole('region', { name: 'Détails' });
    expect(within(details).queryByText(/×/)).not.toBeInTheDocument();
  });

  it('explains the elevation gain of the week among the criteria of the points', async () => {
    answer({
      categories: [
        { type: 'cumulative_time', position: 1, params: {} },
        {
          type: 'points',
          position: 4,
          params: { criteria: ['weekly_elevation'], podium: 5, min_session_seconds: 1200 },
        },
      ],
    });
    renderAt(`/challenges/${id}`);

    const section = await howToWin();
    expect(within(section).getByText('D+ de la semaine')).toBeInTheDocument();
    expect(
      within(section).getByText(
        'Le D+ de la semaine se cumule sur tous les sports qui en ont un, en mètres réels',
      ),
    ).toBeInTheDocument();
    expect(within(section).queryByText(/Une séance compte/)).not.toBeInTheDocument();
  });

  it('explains the elevation gain and the fastest run in English', async () => {
    server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language: 'en' })));
    answer({
      categories: [
        { type: 'cumulative_time', position: 1, params: {} },
        {
          type: 'points',
          position: 4,
          params: { criteria: ['weekly_elevation', 'fastest_run'], podium: 10 },
        },
      ],
    });
    renderAt(`/challenges/${id}`);

    const section = await howToWin('How to win');
    expect(within(section).getByText('Elevation gain of the week')).toBeInTheDocument();
    expect(
      within(section).getByText(
        'The elevation gain of the week adds up every sport that has one, in real meters',
      ),
    ).toBeInTheDocument();
    expect(within(section).getByText('Fastest run')).toBeInTheDocument();
    expect(
      within(section).getByText(
        'The fastest run keeps the best pace of a single run, in real distance, whatever the reference sport',
      ),
    ).toBeInTheDocument();
  });

  it('gives no minimum session without the number of sessions', async () => {
    answer({
      categories: [
        { type: 'cumulative_time', position: 1, params: {} },
        {
          type: 'points',
          position: 4,
          params: {
            criteria: ['longest_duration', 'longest_distance'],
            podium: 5,
            min_session_seconds: 1200,
          },
        },
      ],
    });
    renderAt(`/challenges/${id}`);

    const section = await howToWin();
    expect(
      within(section).getByText('Top 5 de chaque semaine et critère : 10, 8, 6, 4 et 2 points'),
    ).toBeInTheDocument();
    expect(within(section).queryByText(/Une séance compte/)).not.toBeInTheDocument();
  });

  it('names the elimination in English after the reference sport', async () => {
    server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language: 'en' })));
    answer({
      reference_sport: 'ride',
      categories: [
        { type: 'cumulative_time', position: 1, params: {} },
        { type: 'elimination', position: 3, params: { sport: 'ride', step_meters: 10_000 } },
      ],
    });
    renderAt(`/challenges/${id}`);

    const section = await howToWin('How to win');
    expect(within(section).getByText('Cycling with elimination')).toBeInTheDocument();
    expect(categoryNames(section)[0]).toBe('Overall');
    expect(
      within(section).getByText(
        'Each week, each category has its podium of the week, on the result of the week: gold for 1st, silver for 2nd, bronze for 3rd, ties included. At the end of the challenge, the final podium of each category gives its medals too. All medals are worth the same.',
      ),
    ).toBeInTheDocument();
    expect(
      within(section).getByText('The most gold wins, then the most silver, then the most bronze'),
    ).toBeInTheDocument();
  });

  it('links the activities and the participants, their cards leading back to the leaderboard', async () => {
    answer({ participant_count: 9 });
    renderAt(`/challenges/${id}/participants`);

    const [nav] = await screen.findAllByRole('navigation', { name: 'Sections du défi' });
    const links = within(nav as HTMLElement).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(['Activités', 'Participants 9']);
    expect(links[0]).toHaveAttribute('href', `/challenges/${id}/activities`);
    expect(links[0]).not.toHaveAttribute('aria-current');
    expect(links[1]).toHaveAttribute('aria-current', 'page');
    expect(links[1]).toHaveClass('border-accent');
    expect(screen.getByRole('heading', { level: 2, name: 'Participants' })).toBeInTheDocument();
  });

  it('links the leaderboard first without cards, for one who abandoned', async () => {
    answer({ my_role: 'abandoned', my_status: 'abandoned' });
    renderAt(`/challenges/${id}`);

    const [nav] = await screen.findAllByRole('navigation', { name: 'Sections du défi' });
    const links = within(nav as HTMLElement).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual([
      'Classement',
      'Activités',
      `Participants ${base.participant_count}`,
    ]);
    expect(links[0]).toHaveAttribute('href', `/challenges/${id}`);
    expect(links[0]).toHaveAttribute('aria-current', 'page');
  });

  it('speaks English in its sections', async () => {
    server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language: 'en' })));
    answer({ my_role: 'outsider', my_status: null });
    renderAt(`/challenges/${id}`);

    const [nav] = await screen.findAllByRole('navigation', { name: 'Challenge sections' });
    expect(
      within(nav as HTMLElement)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Leaderboard', `Participants ${base.participant_count}`]);
  });

  describe('program', () => {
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

  it('keeps the link just created and the focus on the tab across its sections', async () => {
    // In week 1, before the end of the registrations: the user may invite.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-05T12:00:00Z'));
    answer({ current_week: 1, members_can_invite: true });
    renderAt(`/challenges/${id}`);
    const heading = await title();

    fireEvent.click(await screen.findByRole('button', { name: 'Inviter des amis' }));
    const link = await screen.findByRole('textbox', { name: 'Lien à partager' });

    const [nav] = screen.getAllByRole('navigation', { name: 'Sections du défi' });
    for (const name of [/^Participants/, /^Activités/]) {
      const button = within(nav as HTMLElement).getByRole('link', { name });
      button.focus();
      fireEvent.click(button);
      await vi.waitFor(() => expect(button).toHaveAttribute('aria-current', 'page'));
      expect(button).toHaveFocus();
    }

    expect(screen.getByRole('textbox', { name: 'Lien à partager' })).toBe(link);
    expect(await title()).toBe(heading);
  });

  it('shows the same page for a missing, deleted or hidden challenge', async () => {
    renderAt('/challenges/00000000-0000-4000-8000-999999999999');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Défi introuvable' }),
    ).toBeInTheDocument();
    expect(screen.getByText("Ce défi n'existe pas ou tu n'y as pas accès.")).toBeInTheDocument();
  });

  it('shows the not found page when a refresh finds the challenge gone', async () => {
    answer({});
    renderAt(`/challenges/${id}`);
    expect(await title()).toBeInTheDocument();

    server.use(
      http.get('*/api/v1/challenges/:challengeId', () =>
        HttpResponse.json(
          { error: { code: 'challenge_not_found', message: 'Not found' } },
          { status: 404 },
        ),
      ),
    );
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Défi introuvable' }),
    ).toBeInTheDocument();
  });

  it('does not ask the API for an id that cannot be one', async () => {
    answer({});
    renderAt('/challenges/not-an-id');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Défi introuvable' }),
    ).toBeInTheDocument();
    expect(requests).toBe(0);
  });

  it('offers a retry when the challenge cannot load', async () => {
    server.use(
      http.get('*/api/v1/challenges/:challengeId', () =>
        HttpResponse.json({ error: { code: 'internal_error', message: 'Boom' } }, { status: 500 }),
      ),
    );
    renderAt(`/challenges/${id}`);

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    answer({});
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await title()).toBeInTheDocument();
  });
});
