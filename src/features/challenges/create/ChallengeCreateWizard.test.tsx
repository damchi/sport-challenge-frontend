import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18n from 'i18next';
import { http, HttpResponse } from 'msw';
import { StrictMode } from 'react';
import { createMemoryRouter, Link, RouterProvider, useParams } from 'react-router';
import type { ChallengeCreate } from '../../../api/hooks/useChallenges';
import { server } from '../../../mocks/server';
import { timeZoneName } from '../../../domain/format/challengeDates';
import { AppProviders } from '../../../test/AppProviders';
import { createFakeAuth } from '../../../test/fakeAuth';
import { failure, refreshAll } from '../../../test/refresh';
import { createTestQueryClient } from '../../../test/render';
import { ChallengeCreateWizard } from './ChallengeCreateWizard';

// A title the steps let through and the last check refuses, which the real
// rules never do: the recap's safety net needs it.
const refused = vi.hoisted(() => ({ title: false }));
vi.mock('../../../domain/schemas/challenge', async (original) => {
  const actual = await original<typeof import('../../../domain/schemas/challenge')>();
  return {
    ...actual,
    challengeCreateSchema: (now: Date) =>
      actual.challengeCreateSchema(now).superRefine((_values, context) => {
        if (refused.title)
          context.addIssue({ code: 'custom', path: ['title'], message: 'refused' });
      }),
  };
});

// Wednesday 30 September 2026, 11:00 in Montréal.
const NOW = new Date('2026-09-30T15:00:00Z');
const ZONES = ['America/Toronto', 'Europe/Paris', 'Asia/Tokyo'];

function ChallengePage() {
  return <p>Défi {useParams().id}</p>;
}

function renderWizard({
  timeZones = ZONES,
  deviceZone = 'America/Toronto',
  queryClient = createTestQueryClient(),
  systemClock = false,
}: {
  timeZones?: readonly string[];
  deviceZone?: string;
  queryClient?: ReturnType<typeof createTestQueryClient>;
  /** The clock read, faked by the test (vi.setSystemTime), in place of NOW. */
  systemClock?: boolean;
} = {}) {
  const router = createMemoryRouter(
    [
      {
        path: '/challenges/new',
        element: (
          <>
            <Link to="/">Accueil</Link>
            <ChallengeCreateWizard
              now={systemClock ? undefined : NOW}
              timeZones={timeZones}
              deviceZone={deviceZone}
            />
          </>
        ),
      },
      { path: '/', element: <p>Page d'accueil</p> },
      { path: '/challenges/:id', element: <ChallengePage /> },
    ],
    { initialEntries: ['/challenges/new'] },
  );
  // StrictMode, as in the app: its double mount must not count as input.
  render(
    <StrictMode>
      <AppProviders
        auth={createFakeAuth({ isAuthenticated: true, user: { id: 'auth0|1' } })}
        queryClient={queryClient}
      >
        <RouterProvider router={router} />
      </AppProviders>
    </StrictMode>,
  );
  return router;
}

const title = () => screen.getByRole('textbox', { name: 'Titre' });
const description = () => screen.getByRole('textbox', { name: 'Description (facultative)' });
const next = () => fireEvent.click(screen.getByRole('button', { name: 'Suivant' }));
const weeks = () => screen.getByRole('spinbutton', { name: 'Durée' });
const startDate = () => screen.getByLabelText('Premier jour');
const timeZone = () => screen.getByRole('combobox', { name: 'Fuseau horaire' });
const zoneLabel = (city: string, id: string, country: string) =>
  `${city} — ${timeZoneName(id, 'fr')} · ${country}`;
const searchZone = (text: string) => fireEvent.change(timeZone(), { target: { value: text } });
function chooseTimeZone(city: string) {
  searchZone(city);
  fireEvent.click(screen.getByRole('option', { name: new RegExp(`^${city} — `) }));
}
const preview = () => screen.getByRole('region', { name: 'Calendrier du défi' });

async function fillInfoStep() {
  type(title(), 'Défi de printemps');
  fireEvent.click(screen.getByRole('radio', { name: 'Public' }));
  next();
  await screen.findByRole('heading', { level: 2, name: 'Quand ça se passe' });
}

async function fillDurationStep() {
  type(weeks(), '6');
  type(startDate(), '2026-10-05');
  next();
  await screen.findByRole('heading', { level: 2, name: 'Comment on gagne' });
}

const stepKm = () =>
  screen.getByRole('spinbutton', { name: "Hausse minimale d'une semaine à l'autre (en km)" });
const reference = () => screen.getByRole('combobox', { name: 'Sport de référence' });
const addDistance = async () =>
  fireEvent.click(await screen.findByRole('switch', { name: 'Distance cumulée' }));
const addElimination = async () =>
  fireEvent.click(await screen.findByRole('switch', { name: / avec élimination$/ }));
const addPoints = async () =>
  fireEvent.click(await screen.findByRole('switch', { name: 'Grand prix' }));
const addElevation = async () =>
  fireEvent.click(await screen.findByRole('switch', { name: 'D+ cumulé' }));
const criterion = (name: string) => screen.getByRole('checkbox', { name });
const minSession = () =>
  screen.queryByRole('spinbutton', { name: "Durée minimale d'une séance (en min)" });
const top10 = () => screen.getByRole('radio', { name: /^Top 10/ });
/** The current step, without the side column. */
const step = () => {
  const heading = screen.getByRole('heading', { level: 2 });
  if (!heading.parentElement) throw new Error('no step');
  return within(heading.parentElement);
};
/** Value and detail of a line of the recap. */
const row = (label: string) => step().getByText(label, { selector: 'dt' }).nextElementSibling;
const send = () => fireEvent.click(screen.getByRole('button', { name: 'Créer le défi' }));

/** Up to the recap, with both optional categories unless told otherwise. */
async function reachRecap({ distance = true, elimination = true } = {}) {
  renderWizard();
  await fillInfoStep();
  await fillDurationStep();
  if (distance) await addDistance();
  if (elimination) {
    await addElimination();
    type(stepKm(), '2.5');
  }
  next();
  await screen.findByRole('heading', { level: 2, name: 'Tout vérifier' });
}

/** Answers the creation and keeps each request body. */
function answerCreation(
  response: () => Response | Promise<Response> = () =>
    HttpResponse.json({ id: 'c42' }, { status: 201 }),
) {
  const bodies: ChallengeCreate[] = [];
  server.use(
    http.post('*/api/v1/challenges', async ({ request }) => {
      bodies.push((await request.json()) as ChallengeCreate);
      return response();
    }),
  );
  return bodies;
}

function type(field: HTMLElement, value: string) {
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
}

describe('ChallengeCreateWizard', () => {
  it('opens on the information step', () => {
    renderWizard();

    expect(screen.getByText(/^Étape 1 sur 4/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Le défi' })).toBeInTheDocument();
    expect(title()).toHaveAccessibleDescription('Entre 3 et 80 caractères.');
    expect(screen.getByRole('radio', { name: 'Privé' })).toHaveAccessibleDescription(
      'Seules les personnes invitées le voient et peuvent le rejoindre.',
    );
    expect(screen.getByRole('radio', { name: 'Privé' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'Public' })).not.toBeChecked();
    // On by default (decision of 2026-11-22).
    expect(screen.getByRole('switch', { name: 'Les participants peuvent inviter' })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Suivant' })).toBeInTheDocument();
  });

  it('counts the characters of the title', () => {
    renderWizard();
    expect(screen.getByText('0 / 80')).toBeInTheDocument();

    fireEvent.change(title(), { target: { value: "Défi d'automne" } });

    expect(screen.getByText('14 / 80')).toBeInTheDocument();
  });

  it('checks the title once left, then as it is typed', async () => {
    renderWizard();

    type(title(), 'ab');
    expect(
      await screen.findByText('Le titre doit faire entre 3 et 80 caractères.'),
    ).toBeInTheDocument();
    expect(title()).toHaveAttribute('aria-invalid', 'true');

    fireEvent.change(title(), { target: { value: 'abc' } });
    await waitFor(() => expect(title()).not.toHaveAttribute('aria-invalid'));

    type(title(), 'a'.repeat(81));
    expect(
      await screen.findByText('Le titre doit faire entre 3 et 80 caractères.'),
    ).toBeInTheDocument();

    type(title(), 'Spring\u200brun');
    expect(
      await screen.findByText(/Le titre contient un caractère non autorisé/),
    ).toBeInTheDocument();
  });

  it('checks the description length', async () => {
    renderWizard();

    type(description(), 'a'.repeat(2001));

    expect(
      await screen.findByText('La description doit faire 2000 caractères au plus.'),
    ).toBeInTheDocument();
    expect(description()).toHaveAccessibleDescription(
      '2000 caractères au plus. La description doit faire 2000 caractères au plus.',
    );
  });

  it('shows every error of the step on Next and focuses the first field', async () => {
    renderWizard();

    next();

    expect(
      await screen.findByText('Le titre doit faire entre 3 et 80 caractères.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Choisis la visibilité du défi.')).toBeInTheDocument();
    expect(title()).toHaveFocus();
  });

  it('moves on to the duration once the step is complete, and back without loss', async () => {
    renderWizard();
    next();
    expect(await screen.findByText('Choisis la visibilité du défi.')).toBeInTheDocument();

    await fillInfoStep();
    expect(screen.getByText(/^Étape 2 sur 4/)).toBeInTheDocument();
    type(weeks(), '6');

    fireEvent.click(screen.getByRole('button', { name: 'Retour' }));
    expect(await screen.findByRole('textbox', { name: 'Titre' })).toHaveValue('Défi de printemps');
    expect(screen.getByRole('radio', { name: 'Public' })).toBeChecked();
    next();
    expect(await screen.findByRole('spinbutton', { name: 'Durée' })).toHaveValue(6);
  });

  describe('duration and time zone step', () => {
    it("starts on the device's time zone, and sends it", async () => {
      const bodies = answerCreation();
      renderWizard({ deviceZone: 'Europe/Paris' });
      await fillInfoStep();

      expect(timeZone()).toHaveValue(zoneLabel('Paris', 'Europe/Paris', 'France'));
      await fillDurationStep();
      next();
      await screen.findByRole('heading', { level: 2, name: 'Tout vérifier' });
      send();

      await screen.findByText('Défi c42');
      expect(bodies[0]?.timezone).toBe('Europe/Paris');
    });

    it("starts on Montréal's time zone when the device gives none valid", async () => {
      renderWizard({ deviceZone: 'Mars/Olympus' });
      await fillInfoStep();

      expect(timeZone()).toHaveValue(zoneLabel('Toronto', 'America/Toronto', 'Canada'));
    });

    it('starts on today as the earliest date, in the time zone chosen', async () => {
      renderWizard();
      await fillInfoStep();

      expect(timeZone()).toHaveValue(zoneLabel('Toronto', 'America/Toronto', 'Canada'));
      expect(startDate()).toHaveAttribute('min', '2026-09-30');
      expect(startDate()).toHaveAttribute('max', '2027-09-30');
      expect(weeks()).toHaveValue(null);
      expect(preview()).toHaveTextContent(
        "Le calendrier s'affiche une fois la durée, le premier jour et le fuseau choisis.",
      );
    });

    it.each(['0', '53', '2.5'])('refuses %s weeks', async (value) => {
      renderWizard();
      await fillInfoStep();

      type(weeks(), value);

      expect(
        await screen.findByText('La durée doit être un nombre entier de semaines, de 1 à 52.'),
      ).toBeInTheDocument();
      expect(weeks()).toHaveAttribute('aria-invalid', 'true');
    });

    it('asks for every field on Enter', async () => {
      renderWizard();
      await fillInfoStep();
      searchZone('Toronto');

      fireEvent.submit(weeks());

      expect(
        await screen.findByText('La durée doit être un nombre entier de semaines, de 1 à 52.'),
      ).toBeInTheDocument();
      expect(screen.getByText('Choisis la date de début.')).toBeInTheDocument();
      expect(screen.getByText('Choisis un fuseau horaire dans la liste.')).toBeInTheDocument();
      expect(weeks()).toHaveFocus();
    });

    it('refuses a start date before today in the chosen time zone', async () => {
      renderWizard();
      await fillInfoStep();

      type(startDate(), '2026-09-29');

      expect(
        await screen.findByText(
          "La date de début doit être entre aujourd'hui et la même date l'an prochain.",
        ),
      ).toBeInTheDocument();
    });

    it('checks the start date again when the time zone changes', async () => {
      renderWizard();
      await fillInfoStep();
      // Today in Montréal, already yesterday in Tokyo.
      type(startDate(), '2026-09-30');
      await waitFor(() => expect(startDate()).not.toHaveAttribute('aria-invalid'));

      chooseTimeZone('Tokyo');

      expect(
        await screen.findByText(
          "La date de début doit être entre aujourd'hui et la même date l'an prochain.",
        ),
      ).toBeInTheDocument();

      chooseTimeZone('Toronto');
      await waitFor(() => expect(startDate()).not.toHaveAttribute('aria-invalid'));
    });

    it('shows the calendar in the chosen time zone, across the change to winter time', async () => {
      renderWizard();
      await fillInfoStep();

      type(weeks(), '6');
      type(startDate(), '2026-10-05');

      await waitFor(() =>
        expect(preview()).toHaveTextContent(
          'Du lundi 5 octobre 2026 au dimanche 15 novembre 2026 inclus.',
        ),
      );
      expect(preview()).toHaveTextContent(
        `Chaque semaine commence le lundi à minuit, ${timeZoneName('America/Toronto', 'fr')}.`,
      );
      const tiles = () =>
        within(screen.getByRole('list', { name: 'Semaines du défi' }))
          .getAllByRole('listitem')
          .map((tile) => tile.textContent);
      expect(tiles()).toEqual([
        'Semaine 15 oct. – 11 oct.',
        'Semaine 212 oct. – 18 oct.',
        'Semaine 319 oct. – 25 oct.',
        'Semaine 426 oct. – 1 nov.',
        'Semaine 52 nov. – 8 nov.',
        'Semaine 69 nov. – 15 nov.',
      ]);

      chooseTimeZone('Tokyo');
      await waitFor(() =>
        expect(preview()).toHaveTextContent(
          `Chaque semaine commence le lundi à minuit, ${timeZoneName('Asia/Tokyo', 'fr')}.`,
        ),
      );
      expect(tiles()).toHaveLength(6);
      expect(screen.queryAllByRole('alert')).toHaveLength(0);
    });

    it('sets the duration with the buttons, within 1 to 52 weeks', async () => {
      renderWizard();
      await fillInfoStep();
      const less = () => screen.getByRole('button', { name: 'Une semaine de moins' });
      const more = () => screen.getByRole('button', { name: 'Une semaine de plus' });

      expect(weeks()).toHaveAccessibleDescription('De 1 à 52 semaines.');
      fireEvent.click(more());
      expect(weeks()).toHaveValue(1);
      expect(screen.getByText('semaine')).toBeInTheDocument();
      // Still focusable at the bound, but does nothing.
      expect(less()).toHaveAttribute('aria-disabled', 'true');
      fireEvent.click(less());
      expect(weeks()).toHaveValue(1);
      fireEvent.click(more());
      expect(weeks()).toHaveValue(2);
      expect(screen.getByText('semaines')).toBeInTheDocument();
      fireEvent.click(less());
      expect(weeks()).toHaveValue(1);

      type(weeks(), '52');
      await waitFor(() => expect(more()).toHaveAttribute('aria-disabled', 'true'));
      fireEvent.click(less());
      expect(weeks()).toHaveValue(51);
    });

    it('empties the preview once a field no longer fits', async () => {
      renderWizard();
      await fillInfoStep();
      type(weeks(), '6');
      type(startDate(), '2026-10-05');
      await waitFor(() => expect(preview()).toHaveTextContent('Semaine 6'));

      type(weeks(), '');
      await waitFor(() =>
        expect(preview()).toHaveTextContent(
          "Le calendrier s'affiche une fois la durée, le premier jour et le fuseau choisis.",
        ),
      );

      type(weeks(), '6');
      type(startDate(), '2026-09-29');
      expect(
        await screen.findByText(
          "La date de début doit être entre aujourd'hui et la même date l'an prochain.",
        ),
      ).toBeInTheDocument();
      expect(preview()).not.toHaveTextContent('Semaine 6');
    });

    it('chooses a time zone with the keyboard, and sends it', async () => {
      const bodies = answerCreation();
      renderWizard();
      await fillInfoStep();
      const press = (key: string) => fireEvent.keyDown(timeZone(), { key });
      const active = () =>
        document.getElementById(timeZone().getAttribute('aria-activedescendant') ?? '');

      press('ArrowDown');
      expect(active()).toHaveTextContent(/^Toronto/);
      press('ArrowUp');
      expect(active()).toHaveTextContent(/^Paris/);
      press('ArrowDown');
      press('ArrowDown');
      expect(active()).toHaveTextContent(/^Tokyo/);
      press('Escape');
      expect(timeZone()).toHaveAttribute('aria-expanded', 'false');
      expect(timeZone()).toHaveValue(zoneLabel('Toronto', 'America/Toronto', 'Canada'));

      searchZone('par');
      press('Escape');
      expect(timeZone()).toHaveValue(zoneLabel('Toronto', 'America/Toronto', 'Canada'));
      searchZone('par');
      press('Enter');
      expect(timeZone()).toHaveValue(zoneLabel('Paris', 'Europe/Paris', 'France'));

      await fillDurationStep();
      next();
      await screen.findByRole('heading', { level: 2, name: 'Tout vérifier' });
      send();
      await screen.findByText('Défi c42');
      expect(bodies[0]?.timezone).toBe('Europe/Paris');
    });

    it('says when no time zone matches, and refuses the text once left', async () => {
      renderWizard();
      await fillInfoStep();

      searchZone('xyz');
      expect(screen.getByText('Aucun fuseau ne correspond.')).toBeInTheDocument();
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
      fireEvent.blur(timeZone());

      expect(
        await screen.findByText('Choisis un fuseau horaire dans la liste.'),
      ).toBeInTheDocument();
      expect(timeZone()).toHaveAccessibleDescription(/Choisis un fuseau horaire dans la liste\.$/);
    });

    it('shows no error when Escape clears a search without a former time zone', async () => {
      renderWizard();
      await fillInfoStep();
      // Going back with a text typed leaves the field empty.
      searchZone('xyz');
      fireEvent.click(screen.getByRole('button', { name: 'Retour' }));
      await screen.findByRole('textbox', { name: 'Titre' });
      next();
      await screen.findByRole('heading', { level: 2, name: 'Quand ça se passe' });

      searchZone('par');
      fireEvent.keyDown(timeZone(), { key: 'Escape' });

      await waitFor(() => expect(timeZone()).toHaveValue(''));
      expect(timeZone()).not.toHaveAttribute('aria-invalid');
    });

    it('names every region of the picker in French', async () => {
      renderWizard({
        timeZones: [
          'Africa/Cairo',
          'America/Toronto',
          'Antarctica/Troll',
          'Arctic/Longyearbyen',
          'Asia/Tokyo',
          'Atlantic/Azores',
          'Australia/Sydney',
          'Europe/Paris',
          'Indian/Maldives',
          'Pacific/Auckland',
          'Etc/GMT+5',
          'UTC',
        ],
      });
      await fillInfoStep();

      fireEvent.click(timeZone());
      expect(screen.getByRole('option', { name: /^UTC/ })).not.toHaveTextContent('·');
      const regions = screen.getAllByRole('group').map((group) => group.getAttribute('aria-label'));
      expect(regions).toEqual([
        'Afrique',
        'Amérique',
        'Antarctique',
        'Arctique',
        'Asie',
        'Atlantique',
        'Australie',
        'Europe',
        'Océan Indien',
        'Pacifique',
        'Autres',
      ]);
    });
  });

  it('leaves at once when nothing was entered', async () => {
    const router = renderWizard();

    fireEvent.click(screen.getByRole('link', { name: 'Accueil' }));

    expect(await screen.findByText("Page d'accueil")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
  });

  it('asks before leaving with unsent input, and keeps it when the user stays', async () => {
    const router = renderWizard();
    type(title(), 'Défi de printemps');

    fireEvent.click(screen.getByRole('link', { name: 'Accueil' }));
    const dialog = await screen.findByRole('dialog', { name: 'Quitter la création ?' });
    expect(dialog).toHaveAccessibleDescription(
      "Ta saisie n'est pas enregistrée : elle sera perdue.",
    );
    expect(screen.getByRole('button', { name: 'Continuer la saisie' })).toHaveFocus();

    fireEvent.click(screen.getByRole('button', { name: 'Continuer la saisie' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(router.state.location.pathname).toBe('/challenges/new');
    expect(title()).toHaveValue('Défi de printemps');

    fireEvent.click(screen.getByRole('link', { name: 'Accueil' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Quitter' }));
    expect(await screen.findByText("Page d'accueil")).toBeInTheDocument();
  });

  it('warns before the tab is closed with unsent input', async () => {
    renderWizard();
    const unload = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };

    expect(unload()).toBe(false);
    type(title(), 'Défi de printemps');
    await waitFor(() => expect(unload()).toBe(true));
  });

  describe('categories step', () => {
    it.each([500, 429] as const)(
      'keeps its fields when the sports fail to reload, and goes on (%i)',
      async (status) => {
        const queryClient = createTestQueryClient();
        renderWizard({ queryClient });
        await fillInfoStep();
        await fillDurationStep();
        await addDistance();

        server.use(http.get('*/api/v1/sports', () => failure(status)));
        await refreshAll(queryClient);

        expect(reference()).toHaveValue('run');
        expect(screen.getByRole('switch', { name: 'Distance cumulée' })).toBeChecked();
        expect(screen.queryByRole('button', { name: 'Réessayer' })).not.toBeInTheDocument();
        next();
        expect(
          await screen.findByRole('heading', { level: 2, name: 'Tout vérifier' }),
        ).toBeInTheDocument();
      },
    );

    it('starts on the run as reference, with the total time alone', async () => {
      renderWizard();
      await fillInfoStep();
      await fillDurationStep();

      expect(screen.getByText(/^Étape 3 sur 4/)).toBeInTheDocument();
      expect(await screen.findByRole('combobox', { name: 'Sport de référence' })).toHaveValue(
        'run',
      );
      // The sports whose distance is required or none, by name: never
      // "other" nor Hyrox, whose distance is optional.
      expect([...reference().querySelectorAll('option')].map(({ value }) => value)).toEqual([
        'rowing',
        'run',
        'crossfit',
        'climbing',
        'walk',
        'swim',
        'paragliding',
        'hike',
        'strength',
        'roller',
        'xc_ski',
        'ride',
        'yoga',
      ]);
      for (const name of [
        'Temps cumulé',
        'Distance cumulée',
        'Course avec élimination',
        'Grand prix',
        'D+ cumulé',
      ]) {
        expect(screen.getByRole('heading', { level: 3, name })).toBeInTheDocument();
      }
      expect(screen.getByText('Toujours inclus')).toBeInTheDocument();
      expect(screen.queryByRole('switch', { name: 'Temps cumulé' })).not.toBeInTheDocument();
      expect(
        screen.getByText(
          "Le temps total de toutes les activités, tous sports confondus. Une séance de marche compte au plus le temps qu'elle aurait pris à 4 km/h.",
        ),
      ).toBeInTheDocument();
      expect(screen.getByRole('switch', { name: 'Distance cumulée' })).not.toBeChecked();
      expect(screen.getByRole('switch', { name: 'Distance cumulée' })).toHaveAccessibleDescription(
        'Les km de toutes les activités à distance, tous sports confondus. 1 km de vélo compte pour 0,3\u202fkm.',
      );
      expect(screen.getByRole('switch', { name: 'Course avec élimination' })).not.toBeChecked();
      expect(screen.getByRole('switch', { name: 'Grand prix' })).not.toBeChecked();
      expect(screen.getByRole('switch', { name: 'D+ cumulé' })).not.toBeChecked();
      expect(screen.getByRole('switch', { name: 'D+ cumulé' })).toHaveAccessibleDescription(
        'Le dénivelé positif de toutes les activités qui en ont un, tous sports confondus, en mètres réels.',
      );
      expect(screen.queryAllByRole('spinbutton')).toHaveLength(0);
    });

    it('announces no walking cap in a walking challenge', async () => {
      renderWizard();
      await fillInfoStep();
      await fillDurationStep();
      await screen.findByRole('combobox', { name: 'Sport de référence' });

      fireEvent.change(reference(), { target: { value: 'walk' } });

      expect(
        screen.getByText('Le temps total de toutes les activités, tous sports confondus.'),
      ).toBeInTheDocument();
    });

    it('adds the total elevation gain without settings', async () => {
      renderWizard();
      await fillInfoStep();
      await fillDurationStep();

      await addElevation();

      expect(screen.getByRole('switch', { name: 'D+ cumulé' })).toBeChecked();
      expect(screen.queryAllByRole('spinbutton')).toHaveLength(0);
    });

    it('names the total elevation gain in English', async () => {
      await i18n.changeLanguage('en');
      try {
        renderWizard();
        const nextStep = () => fireEvent.click(screen.getByRole('button', { name: 'Next' }));
        type(await screen.findByRole('textbox', { name: 'Title' }), 'Spring challenge');
        fireEvent.click(screen.getByRole('radio', { name: 'Public' }));
        nextStep();
        await screen.findByRole('heading', { level: 2, name: 'When it happens' });
        type(screen.getByRole('spinbutton', { name: 'Duration' }), '6');
        type(screen.getByLabelText('First day'), '2026-10-05');
        nextStep();
        await screen.findByRole('heading', { level: 2, name: 'How to win' });

        expect(
          await screen.findByRole('switch', { name: 'Total elevation gain' }),
        ).toHaveAccessibleDescription(
          'The elevation gain of every activity that has one, every sport included, in real meters.',
        );
        expect(
          within(screen.getByRole('complementary')).getByRole('region', { name: 'Good to know' }),
        ).toHaveTextContent(/the total elevation gain the climbers\.$/);

        fireEvent.change(screen.getByRole('combobox'), { target: { value: 'crossfit' } });
        expect(
          step().getByText(/^Top 10 of each WOD: .* The week adds up its WODs\.$/),
        ).toBeInTheDocument();
        expect(
          step().getByText(/^You add the WODs at the next step.*and in scratch/s),
        ).toBeInTheDocument();
      } finally {
        await i18n.changeLanguage('fr');
      }
    });

    it('adds the total distance without settings: every km counts as one', async () => {
      renderWizard();
      await fillInfoStep();
      await fillDurationStep();

      await addDistance();

      expect(screen.getByRole('switch', { name: 'Distance cumulée' })).toBeChecked();
      expect(screen.queryAllByRole('spinbutton')).toHaveLength(0);
      expect(screen.queryByRole('button', { name: 'Personnaliser' })).not.toBeInTheDocument();
    });

    it('sets the points: criteria, scale, and the minimum session with the number of sessions', async () => {
      renderWizard();
      await fillInfoStep();
      await fillDurationStep();

      expect(screen.getByRole('heading', { level: 3, name: 'Grand prix' })).toBeInTheDocument();
      expect(
        screen.queryByRole('group', { name: 'Critères de la semaine' }),
      ).not.toBeInTheDocument();
      await addPoints();

      for (const name of [
        'Séance la plus longue en temps',
        'Séance la plus longue en distance',
        'Nombre de séances',
        'D+ de la semaine',
      ]) {
        expect(criterion(name)).not.toBeChecked();
      }
      // The scale shows its points; the creator chooses it.
      expect(screen.getByRole('radio', { name: 'Top 5' })).toHaveAccessibleDescription(
        '10 · 8 · 6 · 4 · 2 points',
      );
      expect(screen.getByRole('radio', { name: 'Top 5' })).not.toBeChecked();
      expect(top10()).toHaveAccessibleName('Top 10');
      expect(top10()).toHaveAccessibleDescription(
        '25 · 18 · 15 · 12 · 10 · 8 · 6 · 4 · 2 · 1 point',
      );
      expect(top10()).not.toBeChecked();
      expect(minSession()).not.toBeInTheDocument();

      fireEvent.click(criterion('Nombre de séances'));
      expect(minSession()).toHaveValue(20);
      expect(minSession()).toHaveAccessibleDescription(
        'De 1 à 180 min : une séance plus courte ne compte pas.',
      );
      fireEvent.click(criterion('Nombre de séances'));
      expect(minSession()).not.toBeInTheDocument();
    });

    it('explains the elevation gain of the week once ticked, and sends it', async () => {
      const bodies = answerCreation();
      renderWizard();
      await fillInfoStep();
      await fillDurationStep();
      await addPoints();
      const explanation =
        'Le D+ de la semaine se cumule sur tous les sports qui en ont un, en mètres réels';
      expect(screen.queryByText(explanation)).not.toBeInTheDocument();

      fireEvent.click(criterion('D+ de la semaine'));
      expect(
        screen.getByRole('group', { name: 'Critères de la semaine' }),
      ).toHaveAccessibleDescription(explanation);
      fireEvent.click(criterion('D+ de la semaine'));
      expect(screen.queryByText(explanation)).not.toBeInTheDocument();

      fireEvent.click(criterion('D+ de la semaine'));
      fireEvent.click(screen.getByRole('radio', { name: /^Top 5/ }));
      next();
      await screen.findByRole('heading', { level: 2, name: 'Tout vérifier' });
      expect(row('Grand prix')).toHaveTextContent(
        'Top 5 · 10 à 2 pointsCritères : D+ de la semaine',
      );
      expect(step().queryByText('Coefficients')).not.toBeInTheDocument();

      send();

      await screen.findByText('Défi c42');
      expect(bodies[0]?.categories).toEqual({
        points: { criteria: ['weekly_elevation'], podium: 5, min_session_minutes: 20 },
      });
      expect(bodies[0]).not.toHaveProperty('distance_factors');
    });

    it('explains the fastest run once ticked, and sends it', async () => {
      const bodies = answerCreation();
      renderWizard();
      await fillInfoStep();
      await fillDurationStep();
      await addPoints();

      fireEvent.click(criterion('Sortie course la plus rapide'));
      expect(
        screen.getByRole('group', { name: 'Critères de la semaine' }),
      ).toHaveAccessibleDescription(
        "La sortie course la plus rapide retient la meilleure allure d'une seule séance de course, en distance réelle, quel que soit le sport de référence",
      );
      fireEvent.click(screen.getByRole('radio', { name: /^Top 5/ }));
      next();
      await screen.findByRole('heading', { level: 2, name: 'Tout vérifier' });
      expect(row('Grand prix')).toHaveTextContent('Critères : sortie course la plus rapide');
      expect(step().queryByText('Coefficients')).not.toBeInTheDocument();

      send();

      await screen.findByText('Défi c42');
      expect(bodies[0]?.categories).toEqual({
        points: { criteria: ['fastest_run'], podium: 5, min_session_minutes: 20 },
      });
      expect(bodies[0]).not.toHaveProperty('distance_factors');
    });

    it('asks for a criterion, a scale and a valid minimum session', async () => {
      renderWizard();
      await fillInfoStep();
      await fillDurationStep();
      await addPoints();

      next();
      expect(await screen.findByText('Coche au moins un critère.')).toBeInTheDocument();
      expect(screen.getByText('Choisis un barème.')).toBeInTheDocument();
      expect(
        screen.getByRole('heading', { level: 2, name: 'Comment on gagne' }),
      ).toBeInTheDocument();

      // Checked once left, as every field.
      for (const choice of [criterion('Nombre de séances'), top10()]) {
        fireEvent.click(choice);
        fireEvent.blur(choice);
      }
      const field = minSession();
      if (!field) throw new Error('no minimum session');
      type(field, '181');
      expect(
        await screen.findByText(
          'La durée minimale doit être un nombre entier de minutes, de 1 à 180.',
        ),
      ).toBeInTheDocument();
      expect(field).toHaveAttribute('aria-invalid', 'true');
      expect(screen.queryByText('Coche au moins un critère.')).not.toBeInTheDocument();
      expect(screen.queryByText('Choisis un barème.')).not.toBeInTheDocument();
    });

    it('gives a worked example of X, in the reference sport', async () => {
      renderWizard();
      await fillInfoStep();
      await fillDurationStep();
      await addElimination();

      type(stepKm(), '2');

      const example = () => document.getElementById('elimination-example');
      // Testing Library reads the narrow no-break spaces as spaces.
      expect(example()).toHaveTextContent(
        'Exemple5 km en semaine 1 → au moins 7 km en semaine 210 km en semaine 2 → au moins 12 km en semaine 3',
      );
      expect(stepKm()).toHaveAccessibleDescription(
        expect.stringMatching(/5\skm en semaine 1 → au moins 7\skm en semaine 2/),
      );
      expect(screen.getByText(/^Course seulement, en distance réelle/)).toBeInTheDocument();

      // Above the minimum, whatever X.
      type(stepKm(), '8');
      expect(example()).toHaveTextContent(
        'Exemple5 km en semaine 1 → au moins 13 km en semaine 216 km en semaine 2 → au moins 24 km en semaine 3',
      );
    });

    it.each(['0', '100.5', '2.25', ''])('refuses X = %j', async (value) => {
      renderWizard();
      await fillInfoStep();
      await fillDurationStep();
      await addElimination();

      type(stepKm(), value);
      next();

      expect(
        await screen.findByText(
          'La hausse doit être entre 0,1 et 100 km, avec une décimale au plus.',
        ),
      ).toBeInTheDocument();
      expect(screen.getByText(/^Étape 3 sur 4/)).toBeInTheDocument();
    });

    it('offers a retry when the sports do not load', async () => {
      let fail = true;
      server.use(
        http.get('*/api/v1/sports', () =>
          fail
            ? HttpResponse.json({ error: { code: 'internal_error' } }, { status: 500 })
            : HttpResponse.json({
                sports: [
                  { code: 'ride', distance_mode: 'required' },
                  { code: 'run', distance_mode: 'required' },
                ],
              }),
        ),
      );
      renderWizard();
      await fillInfoStep();
      await fillDurationStep();

      await screen.findByRole('button', { name: 'Réessayer' });
      next();
      // The sports must be seen first: the step stays, and says why.
      expect(
        await screen.findByText(
          "Les sports doivent s'afficher avant de continuer : patiente ou réessaie.",
        ),
      ).toBeInTheDocument();
      expect(screen.getByText(/^Étape 3 sur 4/)).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Tout vérifier' })).not.toBeInTheDocument();

      fail = false;
      fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));

      expect(await screen.findByRole('combobox', { name: 'Sport de référence' })).toHaveValue(
        'run',
      );
      expect(
        screen.queryByText(
          "Les sports doivent s'afficher avant de continuer : patiente ou réessaie.",
        ),
      ).not.toBeInTheDocument();
    });
  });

  describe('preview in the list, beside the steps', () => {
    // The device's time zone is mocked by one test: never left to the next.
    afterEach(() => {
      vi.restoreAllMocks();
    });
    const aside = () => within(screen.getByRole('complementary'));
    const card = () =>
      within(aside().getByRole('region', { name: 'Aperçu dans la liste des défis' }));

    it('fills in as the challenge is entered, with a tip for each step', async () => {
      renderWizard();

      expect(card().getByText('Temps cumulé')).toBeInTheDocument();
      expect(card().getByText('Sport de référence : Course')).toBeInTheDocument();
      expect(card().queryByText('À venir')).not.toBeInTheDocument();
      expect(aside().getByRole('region', { name: 'Bon à savoir' })).toHaveTextContent(
        /^Bon à savoirUn défi privé n'apparaît que pour les personnes invitées/,
      );

      await fillInfoStep();
      expect(card().getByText('Défi de printemps')).toBeInTheDocument();
      expect(card().getByText('Public')).toBeInTheDocument();
      expect(aside().getByRole('region', { name: 'Bon à savoir' })).toHaveTextContent(
        /Chaque semaine est jugée le lendemain de sa fin, à 7 h/,
      );

      type(weeks(), '6');
      type(startDate(), '2026-10-05');
      expect(await card().findByText('5 oct. → 15 nov. · 6 semaines')).toBeInTheDocument();
      expect(card().getByText('À venir')).toBeInTheDocument();
      next();
      await screen.findByRole('heading', { level: 2, name: 'Comment on gagne' });
      await addElimination();
      expect(card().getByText('Course avec élimination')).toBeInTheDocument();
      expect(card().queryByText('Distance cumulée')).not.toBeInTheDocument();
    });

    it("names the challenge's time zone when it is not the device's", async () => {
      const resolved = Intl.DateTimeFormat.prototype.resolvedOptions;
      vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(function (
        this: Intl.DateTimeFormat,
      ) {
        return { ...resolved.call(this), timeZone: 'Europe/Paris' };
      });
      renderWizard();
      await fillInfoStep();
      type(weeks(), '6');
      type(startDate(), '2026-10-05');

      expect(await card().findByText(timeZoneName('America/Toronto', 'fr'))).toBeInTheDocument();
    });

    it('is ongoing when it starts today', async () => {
      renderWizard();
      await fillInfoStep();

      type(weeks(), '2');
      type(startDate(), '2026-09-30');

      expect(await card().findByText('En cours')).toBeInTheDocument();
      expect(card().queryByText('À venir')).not.toBeInTheDocument();
    });
  });

  describe('summary and sending', () => {
    it('sums everything up with the warning, then creates and opens the challenge', async () => {
      const bodies = answerCreation();
      await reachRecap();

      expect(screen.getByText(/^Étape 4 sur 4/)).toBeInTheDocument();
      expect(row('Titre')).toHaveTextContent('Défi de printemps');
      expect(row('Visibilité')).toHaveTextContent("PublicListé dans l'onglet Publics");
      expect(row('Invitations')).toHaveTextContent('Tous les participants');
      expect(row('Période')).toHaveTextContent(
        '5 oct. → 15 nov. · 6 semainesDu lundi 5 octobre 2026 au dimanche 15 novembre 2026',
      );
      const zone = timeZoneName('America/Toronto', 'fr');
      expect(row('Fuseau')).toHaveTextContent(
        `${zone.charAt(0).toUpperCase()}${zone.slice(1)}Toronto`,
      );
      expect(row('Sport de référence')).toHaveTextContent('Course');
      expect(row('Temps cumulé')).toHaveTextContent('InclusTous sports confondus');
      expect(row('Distance cumulée')).toHaveTextContent('IncluseTous sports confondus');
      expect(row('Élimination')).toHaveTextContent(
        '+2,5 km par semaineCourse seulement, au moins 1 km en semaine 1 · la plus forte progression gagne',
      );
      expect(row('Grand prix')).toHaveTextContent('Non inclus');
      expect(row('D+ cumulé')).toHaveTextContent('Non inclus');
      expect(step().queryByText('Coefficients')).not.toBeInTheDocument();
      expect(
        screen.getByText(
          'Après la création, seuls le titre et la description pourront être modifiés : catégories, sport de référence, réglages, dates et visibilité seront figés.',
        ),
      ).toBeInTheDocument();
      expect(screen.queryByRole('region', { name: 'WODs' })).not.toBeInTheDocument();
      expect(screen.getByRole('complementary')).toHaveTextContent(
        'sauf le titre et la description :',
      );

      send();

      expect(await screen.findByText('Défi c42')).toBeInTheDocument();
      expect(bodies).toEqual([
        {
          title: 'Défi de printemps',
          description: '',
          visibility: 'public',
          members_can_invite: true,
          timezone: 'America/Toronto',
          start_date: '2026-10-05',
          weeks: 6,
          reference_sport: 'run',
          categories: { cumulative_distance: {}, elimination: { step_meters: 2500 } },
        },
      ]);
    });

    it('goes back to a part of the recap, then on to the recap again without loss', async () => {
      await reachRecap();

      fireEvent.click(screen.getByRole('button', { name: 'Modifier : Dates' }));

      expect(
        await screen.findByRole('heading', { level: 2, name: 'Quand ça se passe' }),
      ).toHaveFocus();
      expect(weeks()).toHaveValue(6);
      next();
      await screen.findByRole('heading', { level: 2, name: 'Comment on gagne' });
      next();
      await screen.findByRole('heading', { level: 2, name: 'Tout vérifier' });
      expect(row('Élimination')).toHaveTextContent('+2,5 km par semaine');

      fireEvent.click(screen.getByRole('button', { name: 'Modifier : Infos' }));
      expect(await screen.findByRole('heading', { level: 2, name: 'Le défi' })).toBeInTheDocument();
      expect(title()).toHaveValue('Défi de printemps');
    });

    it('creates a challenge with the total time alone', async () => {
      const bodies = answerCreation();
      await reachRecap({ distance: false, elimination: false });

      expect(row('Temps cumulé')).toHaveTextContent('Inclus');
      expect(row('Distance cumulée')).toHaveTextContent('Non incluse');
      expect(row('Élimination')).toHaveTextContent('Non incluse');
      expect(step().queryByText('Coefficients')).not.toBeInTheDocument();

      send();

      await screen.findByText('Défi c42');
      expect(bodies[0]).not.toHaveProperty('categories');
      expect(bodies[0]).not.toHaveProperty('distance_factors');
      expect(bodies[0]?.reference_sport).toBe('run');
    });

    it('sums up and sends the total elevation gain, in the preview too', async () => {
      const bodies = answerCreation();
      renderWizard();
      await fillInfoStep();
      await fillDurationStep();
      await addElevation();
      expect(
        within(screen.getByRole('complementary')).getByRole('region', { name: 'Bon à savoir' }),
      ).toHaveTextContent(/le D\+ cumulé les grimpeurs\.$/);
      next();
      await screen.findByRole('heading', { level: 2, name: 'Tout vérifier' });

      expect(row('D+ cumulé')).toHaveTextContent('InclusTous sports, en mètres réels');
      expect(step().queryByText('Coefficients')).not.toBeInTheDocument();
      expect(
        within(screen.getByRole('region', { name: 'Aperçu dans la liste des défis' })).getByText(
          'D+ cumulé',
        ),
      ).toBeInTheDocument();

      send();

      await screen.findByText('Défi c42');
      expect(bodies[0]?.categories).toEqual({ cumulative_elevation: {} });
      expect(bodies[0]).not.toHaveProperty('distance_factors');
    });

    it('shows a refused total elevation gain on its switch', async () => {
      answerCreation(() =>
        HttpResponse.json(
          {
            error: {
              code: 'validation_failed',
              params: { fields: 'categories.cumulative_elevation' },
            },
          },
          { status: 400 },
        ),
      );
      renderWizard();
      await fillInfoStep();
      await fillDurationStep();
      await addElevation();
      next();
      await screen.findByRole('heading', { level: 2, name: 'Tout vérifier' });

      send();

      expect(
        await screen.findByText(
          'Certaines informations ont été refusées : D+ cumulé. Corrige-les, puis réessaie.',
        ),
      ).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Retour' }));
      const elevation = await screen.findByRole('switch', { name: 'D+ cumulé' });
      expect(elevation).toHaveAttribute('aria-invalid', 'true');
      expect(elevation).toHaveAccessibleDescription(
        expect.stringContaining('Valeur refusée. Vérifie-la, puis renvoie le défi.'),
      );
    });

    it('sums up and sends the points of the longest session by distance', async () => {
      const bodies = answerCreation();
      renderWizard();
      await fillInfoStep();
      await fillDurationStep();
      await addPoints();
      fireEvent.click(criterion('Séance la plus longue en distance'));
      fireEvent.click(criterion('Nombre de séances'));
      const field = minSession();
      if (!field) throw new Error('no minimum session');
      type(field, '30');
      fireEvent.click(top10());
      next();
      await screen.findByRole('heading', { level: 2, name: 'Tout vérifier' });

      expect(row('Grand prix')).toHaveTextContent(
        'Top 10 · 25 à 1 pointCritères : séance la plus longue en distance, nombre de séancesUne séance compte à partir de 30 min',
      );
      expect(row('Distance cumulée')).toHaveTextContent('Non incluse');
      expect(step().queryByText('Coefficients')).not.toBeInTheDocument();

      send();

      await screen.findByText('Défi c42');
      expect(bodies[0]?.categories).toEqual({
        points: {
          criteria: ['longest_distance', 'session_count'],
          podium: 10,
          min_session_minutes: 30,
        },
      });
      expect(bodies[0]).not.toHaveProperty('distance_factors');
    });

    it('sums up the points without a minimum session when the sessions are not counted', async () => {
      const bodies = answerCreation();
      renderWizard();
      await fillInfoStep();
      await fillDurationStep();
      await addPoints();
      fireEvent.click(criterion('Séance la plus longue en temps'));
      fireEvent.click(screen.getByRole('radio', { name: /^Top 5/ }));
      next();
      await screen.findByRole('heading', { level: 2, name: 'Tout vérifier' });

      expect(row('Grand prix')).toHaveTextContent(
        'Top 5 · 10 à 2 pointsCritères : séance la plus longue en temps',
      );
      expect(step().queryByText(/Une séance compte à partir de/)).not.toBeInTheDocument();
      expect(step().queryByText('Coefficients')).not.toBeInTheDocument();

      send();

      await screen.findByText('Défi c42');
      expect(bodies[0]?.categories).toEqual({
        points: { criteria: ['longest_duration'], podium: 5, min_session_minutes: 20 },
      });
      expect(bodies[0]).not.toHaveProperty('distance_factors');
    });

    it('shows the refused points settings on their fields', async () => {
      answerCreation(() =>
        HttpResponse.json(
          {
            error: {
              code: 'validation_failed',
              params: {
                fields:
                  'categories.points.criteria,categories.points.podium,categories.points.min_session_minutes',
              },
            },
          },
          { status: 400 },
        ),
      );
      renderWizard();
      await fillInfoStep();
      await fillDurationStep();
      await addPoints();
      fireEvent.click(criterion('Nombre de séances'));
      fireEvent.click(top10());
      next();
      await screen.findByRole('heading', { level: 2, name: 'Tout vérifier' });

      send();

      expect(
        await screen.findByText(
          "Certaines informations ont été refusées : Critères de la semaine, Barème, par semaine et par critère, Durée minimale d'une séance (en min). Corrige-les, puis réessaie.",
        ),
      ).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Retour' }));
      const refused = expect.stringContaining('Valeur refusée. Vérifie-la, puis renvoie le défi.');
      expect(
        await screen.findByRole('group', { name: 'Critères de la semaine' }),
      ).toHaveAccessibleDescription(refused);
      expect(
        screen.getByRole('group', { name: 'Barème, par semaine et par critère' }),
      ).toHaveAccessibleDescription(refused);
      expect(minSession()).toHaveAttribute('aria-invalid', 'true');
    });

    it('sends the total distance of a ride challenge, every km counting as one', async () => {
      const bodies = answerCreation();
      renderWizard();
      await fillInfoStep();
      await fillDurationStep();
      await addDistance();
      fireEvent.change(reference(), { target: { value: 'ride' } });
      expect(screen.getByRole('switch', { name: 'Distance cumulée' })).toHaveAccessibleDescription(
        'Les km de toutes les activités à distance, tous sports confondus. Chaque km compte pour 1 km.',
      );
      next();
      await screen.findByRole('heading', { level: 2, name: 'Tout vérifier' });
      expect(row('Sport de référence')).toHaveTextContent('Vélo');
      expect(step().queryByText('Coefficients')).not.toBeInTheDocument();

      send();

      await screen.findByText('Défi c42');
      expect(bodies[0]?.reference_sport).toBe('ride');
      expect(bodies[0]?.categories).toEqual({ cumulative_distance: {} });
      expect(bodies[0]).not.toHaveProperty('distance_factors');
    });

    it('hides the choices that need a distance without one, and sends none', async () => {
      const bodies = answerCreation();
      renderWizard();
      await fillInfoStep();
      await fillDurationStep();
      await addDistance();
      await addElimination();
      await addElevation();
      await addPoints();
      fireEvent.click(criterion('Séance la plus longue en temps'));
      fireEvent.click(criterion('Séance la plus longue en distance'));
      fireEvent.click(top10());
      const hidden = () => [
        screen.queryByRole('switch', { name: 'Distance cumulée' }),
        screen.queryByRole('switch', { name: / avec élimination$/ }),
        screen.queryByRole('switch', { name: 'D+ cumulé' }),
        screen.queryByRole('checkbox', { name: 'D+ de la semaine' }),
        screen.queryByRole('checkbox', { name: 'Sortie course la plus rapide' }),
        screen.queryByRole('checkbox', { name: 'Séance la plus longue en distance' }),
      ];

      fireEvent.change(reference(), { target: { value: 'strength' } });
      expect(await screen.findByText(/^Sport sans distance/)).toBeInTheDocument();
      expect(hidden().every((element) => element === null)).toBe(true);
      expect(criterion('Séance la plus longue en temps')).toBeChecked();

      // Offered again, unchecked.
      fireEvent.change(reference(), { target: { value: 'run' } });
      expect(screen.getByRole('switch', { name: 'Distance cumulée' })).not.toBeChecked();
      expect(screen.getByRole('switch', { name: 'Course avec élimination' })).not.toBeChecked();
      expect(screen.getByRole('switch', { name: 'D+ cumulé' })).not.toBeChecked();
      expect(criterion('Séance la plus longue en distance')).not.toBeChecked();

      fireEvent.change(reference(), { target: { value: 'yoga' } });
      expect(hidden().every((element) => element === null)).toBe(true);
      next();
      await screen.findByRole('heading', { level: 2, name: 'Tout vérifier' });
      expect(row('Sport de référence')).toHaveTextContent('Yoga');
      for (const label of ['Distance cumulée', 'Élimination', 'D+ cumulé']) {
        expect(step().queryByText(label, { selector: 'dt' })).not.toBeInTheDocument();
      }
      send();

      await screen.findByText('Défi c42');
      expect(bodies[0]?.reference_sport).toBe('yoga');
      expect(bodies[0]?.categories).toEqual({
        points: { criteria: ['longest_duration'], podium: 10, min_session_minutes: 20 },
      });
      expect(bodies[0]).not.toHaveProperty('distance_factors');
    });

    describe('WODs step', () => {
      async function reachWods() {
        renderWizard();
        await fillInfoStep();
        await fillDurationStep();
        fireEvent.change(reference(), { target: { value: 'crossfit' } });
        next();
        await screen.findByRole('heading', { level: 2, name: 'Les WODs' });
      }
      const wodName = () => screen.getByRole('textbox', { name: 'Nom du WOD (facultatif)' });
      async function openWod() {
        fireEvent.click(screen.getByRole('button', { name: '+ Ajouter un WOD' }));
        const heading = await screen.findByRole('heading', { level: 2, name: 'Ajouter un WOD' });
        expect(heading).toHaveFocus();
      }
      // The one exercise a WOD needs (Q-AB): a Max's box jumps, else 21 thrusters.
      const thrusters = [
        { exercises: [{ code: 'thruster', unit: 'reps', quantity: { men: 21 } }] },
      ];
      const boxJumps = [{ exercises: [{ code: 'box_jump', unit: 'reps' }] }];
      async function addExercise(format: string) {
        if (format === 'Max') {
          fireEvent.click(screen.getByRole('button', { name: "Choisir l'exercice" }));
          fireEvent.click(await screen.findByRole('radio', { name: 'Box jumps' }));
          fireEvent.click(screen.getByRole('button', { name: "Ajouter l'exercice" }));
          return;
        }
        fireEvent.click(screen.getByRole('button', { name: '+ Ajouter un exercice' }));
        fireEvent.click(await screen.findByRole('checkbox', { name: 'Thrusters' }));
        fireEvent.click(screen.getByRole('button', { name: "Ajouter l'exercice" }));
        type(screen.getByRole('textbox', { name: 'Reps, hommes, Thrusters' }), '21');
      }
      async function addWod(format: string, fill: () => void) {
        await openWod();
        fireEvent.click(screen.getByRole('radio', { name: format }));
        fill();
        await addExercise(format);
        fireEvent.click(screen.getByRole('button', { name: 'Ajouter au défi' }));
        await screen.findByRole('heading', { level: 2, name: 'Les WODs' });
        // Focused after the render that shows the step again.
        await waitFor(() =>
          expect(screen.getByRole('button', { name: '+ Ajouter un WOD' })).toHaveFocus(),
        );
      }

      it('adds WODs on a day of the chosen week, and sends them in the order added', async () => {
        const bodies = answerCreation();
        await reachWods();
        fireEvent.click(screen.getByRole('button', { name: 'S2' }));
        await openWod();
        // The challenge's days, from the first of the chosen week.
        expect(screen.getByLabelText('Jour')).toHaveValue('2026-10-12');
        expect(screen.getAllByRole('option')).toHaveLength(42);
        fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
        await screen.findByRole('heading', { level: 2, name: 'Les WODs' });

        await addWod('Max', () => {
          fireEvent.click(screen.getByRole('radio', { name: 'cm' }));
          type(wodName(), 'Box jump');
        });
        await addWod('For Time', () => type(wodName(), 'Fran'));
        expect(step().getByText('2 WODs')).toBeInTheDocument();
        expect(step().getByRole('heading', { level: 3 })).toHaveTextContent('lundi 12 oct.');
        expect(
          step()
            .getAllByRole('listitem')
            .map((wod) => wod.firstElementChild?.textContent),
        ).toEqual(['Box jumpMax · cm · Box jumps', 'FranFor Time · 21 Thrusters']);
        fireEvent.click(screen.getByRole('button', { name: 'S1' }));
        expect(step().getByText('Pas encore de WOD en semaine 1.')).toBeInTheDocument();

        next();
        await screen.findByRole('heading', { level: 2, name: 'Tout vérifier' });
        send();
        await screen.findByText('Défi c42');
        expect(bodies[0]?.wods).toEqual([
          {
            day: '2026-10-12',
            format: 'max',
            max_unit: 'cm',
            title: 'Box jump',
            parts: boxJumps,
          },
          { day: '2026-10-12', format: 'for_time', title: 'Fran', parts: thrusters },
        ]);
      });

      it('sums up the WODs by week and day, the weeks without together', async () => {
        await reachWods();
        fireEvent.click(screen.getByRole('button', { name: 'S2' }));
        await addWod('For Time', () => type(wodName(), 'Fran'));
        await addWod('For Time', () => type(wodName(), 'Cindy'));
        fireEvent.click(screen.getByRole('button', { name: 'S4' }));
        await addWod('For Time', () => type(wodName(), 'Grace'));
        next();
        await screen.findByRole('heading', { level: 2, name: 'Tout vérifier' });

        const wods = screen.getByRole('region', { name: 'WODs' });
        expect(
          within(wods)
            .getAllByRole('definition')
            .map((value) => value.textContent),
        ).toEqual([
          '2 WODslundi 12 oct. : Fran, Cindy',
          '1 WODlundi 26 oct. : Grace',
          'Pas encore de WODÀ ajouter quand tu veux, depuis le Programme',
        ]);
        expect(
          within(wods)
            .getAllByRole('term')
            .map((label) => label.textContent),
        ).toEqual(['Semaine 2', 'Semaine 4', 'Semaines 1, 3, 5 à 6']);
        expect(
          screen.getByText(/seront figés\. Les WODs, eux, s'ajoutent et se modifient ensuite/),
        ).toBeInTheDocument();
        expect(screen.getByRole('complementary')).toHaveTextContent(
          'sauf le titre, la description et les WODs',
        );

        fireEvent.click(screen.getByRole('button', { name: 'Modifier : WODs' }));
        await screen.findByRole('heading', { level: 2, name: 'Les WODs' });
      });

      const outOfDates = () => screen.queryByRole('region', { name: /hors des dates du défi$/ });
      async function backToDates() {
        for (const heading of ['Comment on gagne', 'Quand ça se passe']) {
          fireEvent.click(screen.getByRole('button', { name: 'Retour' }));
          await screen.findByRole('heading', { level: 2, name: heading });
        }
      }
      async function forwardToWods() {
        next();
        await screen.findByRole('heading', { level: 2, name: 'Comment on gagne' });
        next();
        await screen.findByRole('heading', { level: 2, name: 'Les WODs' });
      }

      it('keeps the WODs with the dates, apart and blocking once out of them', async () => {
        await reachWods();
        await addWod('For Time', () => type(wodName(), 'Fran'));
        fireEvent.click(screen.getByRole('button', { name: 'S6' }));
        await addWod('For Time', () => type(wodName(), 'Grace'));

        // A week later: each WOD keeps its week and its day in it.
        await backToDates();
        type(startDate(), '2026-10-12');
        await forwardToWods();
        expect(step().getByRole('heading', { level: 3 })).toHaveTextContent('lundi 12 oct.');

        // Shortened: the WODs of the weeks taken off are apart, Next stays.
        await backToDates();
        type(weeks(), '5');
        await forwardToWods();
        expect(within(outOfDates() ?? document.body).getByRole('heading')).toHaveTextContent(
          '1 WOD hors des dates du défi',
        );
        expect(outOfDates()).toHaveTextContent(
          'Les dates du défi ont changé ou le jour est passé. Change leur jour ou retire-les pour continuer.',
        );
        // Apart, before the weeks, with its day.
        expect(listed()).toEqual(['Grace', 'Fran']);
        expect(outOfDates()).toHaveTextContent('Gracelundi 16 nov.');
        expect(
          within(outOfDates() ?? document.body).queryByRole('button', { name: /^Dupliquer/ }),
        ).not.toBeInTheDocument();
        next();
        await waitFor(() =>
          expect(within(outOfDates() ?? document.body).getByRole('heading')).toHaveFocus(),
        );
        expect(screen.getByRole('heading', { level: 2, name: 'Les WODs' })).toBeInTheDocument();

        // Lengthened again: back in its week.
        await backToDates();
        type(weeks(), '6');
        await forwardToWods();
        expect(outOfDates()).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'S6' }));
        expect(listed()).toEqual(['Grace']);

        // Out again, then changed to a day of the challenge.
        await backToDates();
        type(weeks(), '5');
        await forwardToWods();
        fireEvent.click(screen.getByRole('button', { name: 'Modifier le WOD Grace' }));
        await screen.findByRole('heading', { level: 2, name: 'Modifier le WOD' });
        expect(day()).toHaveValue('');
        fireEvent.change(day(), { target: { value: '2026-11-09' } });
        await save('Enregistrer');
        expect(outOfDates()).not.toBeInTheDocument();
        next();
        await screen.findByRole('heading', { level: 2, name: 'Tout vérifier' });
      });

      describe('once midnight passes', () => {
        beforeEach(() => {
          vi.useFakeTimers({ toFake: ['Date'] });
          vi.setSystemTime(NOW);
        });
        afterEach(() => vi.useRealTimers());

        it('says that the first day passed, with a way back to the dates', async () => {
          // One minute before midnight in Toronto.
          vi.setSystemTime(new Date('2026-10-02T03:59:00Z'));
          renderWizard({ systemClock: true });
          await fillInfoStep();
          type(weeks(), '2');
          type(startDate(), '2026-10-01');
          next();
          await screen.findByRole('heading', { level: 2, name: 'Comment on gagne' });
          fireEvent.change(reference(), { target: { value: 'crossfit' } });
          next();
          await screen.findByRole('heading', { level: 2, name: 'Les WODs' });
          expect(screen.getByRole('button', { name: 'S2' })).toBeInTheDocument();
          expect(screen.queryByText(/La date de début est passée/)).not.toBeInTheDocument();
          fireEvent.click(screen.getByRole('button', { name: 'Retour' }));
          await screen.findByRole('heading', { level: 2, name: 'Comment on gagne' });

          vi.setSystemTime(new Date('2026-10-02T04:01:00Z'));
          next();
          await screen.findByRole('heading', { level: 2, name: 'Les WODs' });
          expect(
            screen.getByText(
              "La date de début est passée. Choisis un nouveau premier jour à l'étape « Dates ».",
            ),
          ).toBeInTheDocument();
          fireEvent.click(screen.getByRole('button', { name: 'Changer les dates' }));
          await screen.findByRole('heading', { level: 2, name: 'Quand ça se passe' });

          type(startDate(), '2026-10-05');
          await forwardToWods();
          expect(screen.queryByText(/La date de début est passée/)).not.toBeInTheDocument();
          expect(screen.getByRole('button', { name: 'S2' })).toBeInTheDocument();
        });

        it('flags a WOD whose day passed, in the time zone of the challenge', async () => {
          const bodies = answerCreation();
          renderWizard({ systemClock: true });
          await fillInfoStep();
          type(weeks(), '1');
          type(startDate(), '2026-10-01');
          next();
          await screen.findByRole('heading', { level: 2, name: 'Comment on gagne' });
          fireEvent.change(reference(), { target: { value: 'crossfit' } });
          next();
          await screen.findByRole('heading', { level: 2, name: 'Les WODs' });
          await addWod('For Time', () => type(wodName(), 'Fran'));
          await addWod('For Time', () => {
            type(wodName(), 'Cindy');
            fireEvent.change(day(), { target: { value: '2026-10-02' } });
          });

          // 19:30 in Toronto, 01:30 the next day in Paris.
          vi.setSystemTime(new Date('2026-10-01T23:30:00Z'));
          await backToDates();
          chooseTimeZone('Paris');
          await forwardToWods();
          expect(outOfDates()).toHaveTextContent('1 WOD hors des dates du défi');

          await backToDates();
          chooseTimeZone('Toronto');
          await forwardToWods();
          expect(outOfDates()).not.toBeInTheDocument();

          // Midnight in Toronto while on the step: Next lists it, and goes there.
          vi.setSystemTime(new Date('2026-10-02T05:00:00Z'));
          next();
          expect(within(outOfDates() ?? document.body).getByRole('heading')).toHaveFocus();
          fireEvent.click(screen.getByRole('button', { name: 'Retirer le WOD Fran' }));
          next();
          await screen.findByRole('heading', { level: 2, name: 'Tout vérifier' });

          // Midnight again, on the recap: Create stays, and says why.
          vi.setSystemTime(new Date('2026-10-03T05:00:00Z'));
          send();
          expect(await screen.findByRole('alert')).toHaveTextContent(
            "Des WODs sont hors des dates du défi. Change leur jour ou retire-les à l'étape « WODs », puis crée le défi.",
          );
          expect(bodies).toEqual([]);
        });
      });

      // The WODs listed, by the names their actions give.
      const listed = () =>
        screen
          .getAllByRole('button', { name: /^Modifier le WOD / })
          .map((button) => button.getAttribute('aria-label')?.replace('Modifier le WOD ', ''));
      const day = () => screen.getByLabelText('Jour');
      async function save(button: string) {
        fireEvent.click(screen.getByRole('button', { name: button }));
        await screen.findByRole('heading', { level: 2, name: 'Les WODs' });
      }

      it('changes a WOD in its place, or last of the day it moves to', async () => {
        const bodies = answerCreation();
        await reachWods();
        await addWod('For Time', () => type(wodName(), 'Fran'));
        await addWod('For Time', () => type(wodName(), 'Cindy'));

        fireEvent.click(screen.getByRole('button', { name: 'Modifier le WOD Fran' }));
        await screen.findByRole('heading', { level: 2, name: 'Modifier le WOD' });
        expect(wodName()).toHaveValue('Fran');
        type(wodName(), 'Fran 2');
        await save('Enregistrer');
        expect(listed()).toEqual(['Fran 2', 'Cindy']);

        fireEvent.click(screen.getByRole('button', { name: 'Modifier le WOD Fran 2' }));
        await screen.findByRole('heading', { level: 2, name: 'Modifier le WOD' });
        fireEvent.change(day(), { target: { value: '2026-10-06' } });
        await save('Enregistrer');
        expect(
          step()
            .getAllByRole('heading', { level: 3 })
            .map((heading) => heading.textContent),
        ).toEqual(['lundi 5 oct.', 'mardi 6 oct.']);
        expect(listed()).toEqual(['Cindy', 'Fran 2']);

        next();
        await screen.findByRole('heading', { level: 2, name: 'Tout vérifier' });
        send();
        await screen.findByText('Défi c42');
        expect(bodies[0]?.wods).toEqual([
          { day: '2026-10-05', format: 'for_time', title: 'Cindy', parts: thrusters },
          { day: '2026-10-06', format: 'for_time', title: 'Fran 2', parts: thrusters },
        ]);
      });

      it('copies a WOD last of the day chosen, the original unchanged', async () => {
        await reachWods();
        await addWod('For Time', () => type(wodName(), 'Fran'));
        await addWod('For Time', () => type(wodName(), 'Cindy'));

        fireEvent.click(screen.getByRole('button', { name: 'Dupliquer le WOD Fran' }));
        await screen.findByRole('heading', { level: 2, name: 'Ajouter un WOD' });
        expect(wodName()).toHaveValue('Fran');
        expect(screen.getByRole('radio', { name: 'For Time' })).toBeChecked();
        expect(day()).toHaveValue('');
        fireEvent.change(day(), { target: { value: '2026-10-05' } });
        type(wodName(), 'Fran bis');
        await save('Ajouter au défi');
        expect(listed()).toEqual(['Fran', 'Cindy', 'Fran bis']);
      });

      it('removes a WOD at once, says so and keeps the focus on the step', async () => {
        await reachWods();
        await addWod('For Time', () => type(wodName(), 'Fran'));
        await addWod('For Time', () => type(wodName(), 'Cindy'));

        fireEvent.click(screen.getByRole('button', { name: 'Retirer le WOD Fran' }));
        expect(listed()).toEqual(['Cindy']);
        expect(screen.getByRole('status')).toHaveTextContent('WOD « Fran » retiré.');
        expect(screen.getByRole('button', { name: '+ Ajouter un WOD' })).toHaveFocus();
      });

      const refusal = (fields?: string) =>
        HttpResponse.json(
          { error: { code: 'validation_failed', params: fields ? { fields } : {} } },
          { status: 400 },
        );
      const marked = () =>
        screen
          .queryAllByText(/^Le WOD « .+ » a été refusé\. Corrige-le, puis réessaie\.$/)
          .map((mark) => mark.textContent);

      it('names and marks each WOD refused, until changed or removed', async () => {
        const answers = [
          refusal('title,wods.0.day,wods.1.title,wods.1.parts.0.exercises.0.quantity'),
          refusal(),
        ];
        const bodies = answerCreation(
          () => answers.shift() ?? HttpResponse.json({ id: 'c42' }, { status: 201 }),
        );
        await reachWods();
        await addWod('For Time', () => type(wodName(), 'Fran'));
        await addWod('For Time', () => type(wodName(), 'Cindy'));
        await addWod('For Time', () => type(wodName(), 'Grace'));
        next();
        await screen.findByRole('heading', { level: 2, name: 'Tout vérifier' });
        send();
        expect(
          await screen.findByText(
            'Certaines informations ont été refusées : Titre, WODs. Corrige-les, puis réessaie.',
          ),
        ).toBeInTheDocument();
        expect(marked()).toEqual([
          'Le WOD « Fran » a été refusé. Corrige-le, puis réessaie.',
          'Le WOD « Cindy » a été refusé. Corrige-le, puis réessaie.',
        ]);

        fireEvent.click(screen.getByRole('button', { name: 'Modifier : WODs' }));
        await screen.findByRole('heading', { level: 2, name: 'Les WODs' });
        expect(marked()).toHaveLength(2);
        fireEvent.click(screen.getByRole('button', { name: 'Modifier le WOD Cindy' }));
        await screen.findByRole('heading', { level: 2, name: 'Modifier le WOD' });
        expect(wodName()).toHaveAccessibleDescription(expect.stringContaining('Valeur refusée'));
        // Its exercise refused, said under the exercises too.
        expect(screen.getByRole('group', { name: 'Exercices' })).toHaveAccessibleDescription(
          expect.stringContaining('Valeur refusée'),
        );
        type(wodName(), 'Cindy 2');
        await save('Enregistrer');
        expect(marked()).toEqual(['Le WOD « Fran » a été refusé. Corrige-le, puis réessaie.']);

        fireEvent.click(screen.getByRole('button', { name: 'Modifier le WOD Fran' }));
        await screen.findByRole('heading', { level: 2, name: 'Modifier le WOD' });
        expect(day()).toHaveAccessibleDescription(expect.stringContaining('Valeur refusée'));
        fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
        await screen.findByRole('heading', { level: 2, name: 'Les WODs' });
        fireEvent.click(screen.getByRole('button', { name: 'Retirer le WOD Fran' }));
        expect(marked()).toEqual([]);

        // Sent again: none named, the WODs are said too long.
        next();
        await screen.findByRole('heading', { level: 2, name: 'Tout vérifier' });
        send();
        expect(
          await screen.findByText(
            'Les WODs sont trop longs pour partir en une fois. Retires-en, puis ajoute-les depuis le Programme.',
          ),
        ).toBeInTheDocument();
        send();
        await screen.findByText('Défi c42');
        expect(bodies.at(-1)?.wods?.map((wod) => wod.title)).toEqual(['Cindy 2', 'Grace']);
      });

      // Monday's second block, untitled: 5 sets of loaded thrusters, a start every 3 min 30 s.
      async function addSets() {
        await openWod();
        fireEvent.click(screen.getByRole('radio', { name: 'For Time' }));
        await addExercise('For Time');
        type(screen.getByRole('textbox', { name: 'Charge, hommes, Thrusters' }), '95');
        type(screen.getByRole('textbox', { name: 'Nombre de séries' }), '5');
        const start = within(screen.getByRole('group', { name: 'Départ toutes les (facultatif)' }));
        type(start.getByRole('textbox', { name: 'Minutes' }), '3');
        type(start.getByRole('textbox', { name: 'Secondes' }), '30');
        await save('Ajouter au défi');
      }
      const sets = {
        day: '2026-10-05',
        format: 'for_time',
        start_interval_seconds: 210,
        parts: [
          {
            rounds: 5,
            exercises: [
              {
                code: 'thruster',
                unit: 'reps',
                quantity: { men: 21 },
                load: { men: 95, unit: 'lbs' },
              },
            ],
          },
        ],
      };
      const untitled = 'For Time du lundi 5 oct.';

      it('sends the blocks of a Monday whole, and keeps them once changed or copied', async () => {
        const bodies = answerCreation();
        await reachWods();
        await addWod('Max', () => {
          fireEvent.click(screen.getByRole('radio', { name: 'cm' }));
          type(wodName(), 'Box jump');
        });
        await addSets();
        // Untitled: named by its type and day, its exercises below.
        expect(step().getAllByRole('listitem')[1]?.firstElementChild).toHaveTextContent(
          `${untitled}5 séries : 21 Thrusters`,
        );

        fireEvent.click(screen.getByRole('button', { name: `Modifier le WOD ${untitled}` }));
        await screen.findByRole('heading', { level: 2, name: 'Modifier le WOD' });
        expect(screen.getByRole('textbox', { name: 'Nombre de séries' })).toHaveValue('5');
        await save('Enregistrer');
        fireEvent.click(screen.getByRole('button', { name: `Dupliquer le WOD ${untitled}` }));
        await screen.findByRole('heading', { level: 2, name: 'Ajouter un WOD' });
        fireEvent.change(day(), { target: { value: '2026-10-06' } });
        await save('Ajouter au défi');

        next();
        await screen.findByRole('heading', { level: 2, name: 'Tout vérifier' });
        expect(screen.getByRole('region', { name: 'WODs' })).toHaveTextContent(
          `lundi 5 oct. : Box jump, ${untitled}`,
        );
        send();
        await screen.findByText('Défi c42');
        expect(bodies[0]?.wods).toEqual([
          { day: '2026-10-05', format: 'max', max_unit: 'cm', title: 'Box jump', parts: boxJumps },
          sets,
          { ...sets, day: '2026-10-06' },
        ]);
      });

      it('marks the WOD whose load is refused, and opens it on its load', async () => {
        answerCreation(() => refusal('wods.1.parts.0.exercises.0.load'));
        await reachWods();
        await addWod('For Time', () => type(wodName(), 'Fran'));
        await addSets();
        next();
        await screen.findByRole('heading', { level: 2, name: 'Tout vérifier' });
        send();
        await screen.findByText(`Le WOD « ${untitled} » a été refusé. Corrige-le, puis réessaie.`);
        expect(marked()).toHaveLength(1);

        fireEvent.click(screen.getByRole('button', { name: 'Modifier : WODs' }));
        await screen.findByRole('heading', { level: 2, name: 'Les WODs' });
        fireEvent.click(screen.getByRole('button', { name: `Modifier le WOD ${untitled}` }));
        await screen.findByRole('heading', { level: 2, name: 'Modifier le WOD' });
        expect(
          screen.getByRole('textbox', { name: 'Charge, hommes, Thrusters' }),
        ).toHaveAccessibleDescription(expect.stringContaining('Valeur refusée'));
      });

      it('keeps the WODs for CrossFit alone across a change of sport', async () => {
        const bodies = answerCreation();
        await reachWods();
        await addWod('For Time', () => type(wodName(), 'Fran'));
        fireEvent.click(screen.getByRole('button', { name: 'Retour' }));
        fireEvent.change(await screen.findByLabelText('Sport de référence'), {
          target: { value: 'run' },
        });
        fireEvent.change(reference(), { target: { value: 'crossfit' } });
        next();
        await screen.findByRole('heading', { level: 2, name: 'Les WODs' });
        expect(step().getByText('1 WOD')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Retour' }));
        fireEvent.change(await screen.findByLabelText('Sport de référence'), {
          target: { value: 'run' },
        });
        next();
        await screen.findByRole('heading', { level: 2, name: 'Tout vérifier' });
        send();
        await screen.findByText('Défi c42');
        expect(bodies[0]?.reference_sport).toBe('run');
        expect(bodies[0]).not.toHaveProperty('wods');
      });

      it('asks before leaving a WOD started, and adds nothing', async () => {
        await reachWods();
        await openWod();
        type(wodName(), 'Box jump');
        fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
        fireEvent.click(await screen.findByRole('button', { name: 'Continuer la saisie' }));
        expect(wodName()).toHaveValue('Box jump');
        fireEvent.click(screen.getByRole('button', { name: 'WODs' }));
        fireEvent.click(await screen.findByRole('button', { name: 'Quitter' }));
        await screen.findByRole('heading', { level: 2, name: 'Les WODs' });
        expect(step().getByText('0 WOD')).toBeInTheDocument();
      });
    });

    it('gives a CrossFit challenge the WOD alone, and sends no category', async () => {
      const bodies = answerCreation();
      renderWizard();
      await fillInfoStep();
      await fillDurationStep();
      await addDistance();
      await addPoints();
      fireEvent.click(criterion('Nombre de séances'));
      fireEvent.change(reference(), { target: { value: 'crossfit' } });
      expect(await screen.findByText(/le WOD\. Elle est toujours incluse\./)).toBeInTheDocument();
      expect(screen.queryByRole('switch')).not.toBeInTheDocument();
      expect(step().queryByRole('heading', { name: 'Temps cumulé' })).not.toBeInTheDocument();
      expect(step().getByRole('heading', { name: 'WOD' })).toBeInTheDocument();
      expect(step().queryByRole('heading', { name: 'Présence' })).not.toBeInTheDocument();
      expect(
        step().getByText(/^Top 10 de chaque WOD.* La semaine additionne ses WODs\.$/),
      ).toBeInTheDocument();
      // In the step on a phone, beside it on a large screen.
      expect(
        screen.getAllByText(/^Tu ajoutes les WODs à l'étape suivante.*et au scratch/s),
      ).toHaveLength(2);
      expect(screen.getByRole('complementary')).toHaveTextContent(/WODSport de référence/);
      expect(screen.getByRole('complementary')).not.toHaveTextContent(/Présence/);

      // The cards come back, unchecked.
      fireEvent.change(reference(), { target: { value: 'run' } });
      expect(screen.getByRole('switch', { name: 'Distance cumulée' })).not.toBeChecked();
      expect(screen.getByRole('switch', { name: 'Grand prix' })).not.toBeChecked();
      expect(screen.queryByRole('heading', { name: 'WOD' })).not.toBeInTheDocument();
      // No WODs step for another sport.
      expect(screen.getByText(/^Étape 3 sur 4/)).toBeInTheDocument();

      fireEvent.change(reference(), { target: { value: 'crossfit' } });
      next();
      // Its own step, optional: Next goes on without a WOD.
      await screen.findByRole('heading', { level: 2, name: 'Les WODs' });
      expect(screen.getByText(/^Étape 4 sur 5/)).toBeInTheDocument();
      expect(step().getByText('Semaine 1 du 5 oct. au 11 oct.')).toBeInTheDocument();
      expect(step().getByText('Pas encore de WOD en semaine 1.')).toBeInTheDocument();
      expect(screen.getByRole('complementary')).toHaveTextContent(/Rien n'est figé ici/);
      fireEvent.click(screen.getByRole('button', { name: 'S6' }));
      expect(step().getByText('Semaine 6 du 9 nov. au 15 nov.')).toBeInTheDocument();
      expect(step().getByText('Pas encore de WOD en semaine 6.')).toBeInTheDocument();
      next();
      await screen.findByRole('heading', { level: 2, name: 'Tout vérifier' });
      expect(screen.getByText(/^Étape 5 sur 5/)).toBeInTheDocument();
      expect(step().queryByText('Présence', { selector: 'dt' })).not.toBeInTheDocument();
      expect(row('WOD')).toHaveTextContent(/^InclusChaque WOD a trois classements/);
      expect(row('Semaines 1 à 6')).toHaveTextContent(
        'Pas encore de WODÀ ajouter quand tu veux, depuis le Programme',
      );
      for (const label of ['Temps cumulé', 'Grand prix', 'Coefficients']) {
        expect(step().queryByText(label, { selector: 'dt' })).not.toBeInTheDocument();
      }
      send();

      await screen.findByText('Défi c42');
      expect(bodies[0]?.reference_sport).toBe('crossfit');
      expect(bodies[0]).not.toHaveProperty('categories');
      expect(bodies[0]).not.toHaveProperty('wods');
      expect(bodies[0]).not.toHaveProperty('distance_factors');
    });

    it('offers and sends the elimination for a one-week challenge', async () => {
      const bodies = answerCreation();
      await reachRecap({ distance: false });
      fireEvent.click(screen.getByRole('button', { name: 'Modifier : Dates' }));
      await screen.findByRole('heading', { level: 2, name: 'Quand ça se passe' });

      type(weeks(), '1');
      next();
      await screen.findByRole('heading', { level: 2, name: 'Comment on gagne' });
      // Offered at one week: week 1 is judged.
      const elimination = screen.getByRole('switch', { name: 'Course avec élimination' });
      expect(elimination).toBeChecked();
      expect(elimination).toHaveAccessibleDescription(
        /En semaine 1, il faut au moins 1\skm, sauf si l'on arrive après le début du défi\. La plus forte progression gagne : chaque semaine, les km au-dessus de la semaine d'avant s'additionnent ; une semaine en dessous ne retire rien\.$/,
      );
      next();
      await screen.findByRole('heading', { level: 2, name: 'Tout vérifier' });
      expect(step().getByText('Élimination', { selector: 'dt' })).toBeInTheDocument();
      send();

      await screen.findByText('Défi c42');
      expect(bodies[0]?.weeks).toBe(1);
      expect(bodies[0]?.categories).toHaveProperty('elimination');
    });

    it('sends once on a double click, the button showing it is busy', async () => {
      let answer: () => void = () => undefined;
      const bodies = answerCreation(async () => {
        await new Promise<void>((resolve) => {
          answer = resolve;
        });
        return HttpResponse.json({ id: 'c42' }, { status: 201 });
      });
      await reachRecap();

      send();
      send();
      const busy = await screen.findByRole('button', { name: 'Création…' });
      expect(busy).toBeDisabled();
      fireEvent.click(busy);
      answer();

      expect(await screen.findByText('Défi c42')).toBeInTheDocument();
      expect(bodies).toHaveLength(1);
    });

    it('shows the refused fields where they are entered', async () => {
      answerCreation(() =>
        HttpResponse.json(
          {
            error: { code: 'validation_failed', params: { fields: 'title' } },
          },
          { status: 400 },
        ),
      );
      await reachRecap();

      send();

      expect(
        await screen.findByText(
          'Certaines informations ont été refusées : Titre. Corrige-les, puis réessaie.',
        ),
      ).toBeInTheDocument();
      for (let step = 0; step < 3; step += 1) {
        fireEvent.click(screen.getByRole('button', { name: 'Retour' }));
      }
      expect(await screen.findByRole('textbox', { name: 'Titre' })).toHaveAttribute(
        'aria-invalid',
        'true',
      );
      expect(
        screen.getByText('Valeur refusée. Vérifie-la, puis renvoie le défi.'),
      ).toBeInTheDocument();
    });

    it('shows a refused X on its field', async () => {
      answerCreation(() =>
        HttpResponse.json(
          {
            error: {
              code: 'validation_failed',
              params: { fields: 'categories.elimination.step_meters' },
            },
          },
          { status: 400 },
        ),
      );
      await reachRecap();

      send();

      expect(
        await screen.findByText(
          "Certaines informations ont été refusées : Hausse minimale d'une semaine à l'autre. Corrige-les, puis réessaie.",
        ),
      ).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Retour' }));
      expect(
        await screen.findByRole('spinbutton', {
          name: "Hausse minimale d'une semaine à l'autre (en km)",
        }),
      ).toHaveAttribute('aria-invalid', 'true');
    });

    it('shows a refused reference on its field', async () => {
      answerCreation(() =>
        HttpResponse.json(
          {
            error: {
              code: 'validation_failed',
              params: { fields: 'reference_sport' },
            },
          },
          { status: 400 },
        ),
      );
      await reachRecap();

      send();

      expect(
        await screen.findByText(
          'Certaines informations ont été refusées : Sport de référence. Corrige-les, puis réessaie.',
        ),
      ).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Retour' }));
      expect(await screen.findByRole('combobox', { name: 'Sport de référence' })).toHaveAttribute(
        'aria-invalid',
        'true',
      );
    });

    it.each([
      [422, 'profile_incomplete', "Complète d'abord ton profil : prénom, nom et division."],
      [
        500,
        'internal_error',
        'Le service est momentanément indisponible. Réessaie dans un instant.',
      ],
    ])('translates a %d %s', async (status, code, message) => {
      answerCreation(() => HttpResponse.json({ error: { code } }, { status }));
      await reachRecap();

      send();

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(message);
      await waitFor(() => expect(alert).toHaveFocus());
      expect(screen.getByRole('button', { name: 'Créer le défi' })).toBeEnabled();
    });

    it('names a field refused by the last check, and sends nothing', async () => {
      const bodies = answerCreation();
      await reachRecap();

      refused.title = true;
      onTestFinished(() => {
        refused.title = false;
      });
      send();

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Vérifie ces informations : Titre.',
      );
      expect(bodies).toEqual([]);
    });

    it('leaves without asking once created', async () => {
      answerCreation();
      await reachRecap();

      send();

      expect(await screen.findByText('Défi c42')).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });
});
