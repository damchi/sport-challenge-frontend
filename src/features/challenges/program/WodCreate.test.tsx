import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { ChallengeDetail, WOD } from '../../../api/hooks/useChallenges';
import { mockChallengeDetail, mockChallenges, mockMe } from '../../../mocks/handlers';
import { server } from '../../../mocks/server';
import { routes } from '../../../routes/routes';
import { AppProviders } from '../../../test/AppProviders';
import { createFakeAuth } from '../../../test/fakeAuth';

const summary = mockChallenges[1];
if (!summary) throw new Error('No mock challenge');
const challengePath = `/challenges/${summary.id}`;
const programPath = `${challengePath}/program`;
// Created by the user; its single week starts on November 30 in Montréal.
const challenge: ChallengeDetail = {
  ...mockChallengeDetail(summary),
  title: 'Hiver à la box',
  reference_sport: 'crossfit',
  my_role: 'creator',
  timezone: 'America/Montreal',
  weeks: [
    {
      number: 1,
      starts_at: '2026-11-30T05:00:00Z',
      ends_at: '2026-12-07T05:00:00Z',
      locks_at: '2026-12-07T12:00:00Z',
    },
  ],
};
const title = () => screen.getByRole('heading', { level: 1 });
const refusal = (status: number) =>
  HttpResponse.json({ error: { code: 'not_found', message: '' } }, { status });

let opened: ReturnType<typeof createMemoryRouter>;
function open(detail: Partial<ChallengeDetail> | Response, ...answers: Response[]) {
  return openAt(`${programPath}/new`, detail, ...answers);
}

function openAt(path: string, detail: Partial<ChallengeDetail> | Response, ...answers: Response[]) {
  const list = vi.fn(() => answers.shift() ?? HttpResponse.json({ wods: [] }));
  server.use(
    http.get('*/api/v1/challenges/:challengeId', () =>
      detail instanceof Response ? detail : HttpResponse.json({ ...challenge, ...detail }),
    ),
    http.get('*/api/v1/challenges/:challengeId/wods', list),
  );
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <AppProviders auth={createFakeAuth({ isAuthenticated: true, user: { id: 'auth0|1' } })}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  opened = router;
  return list;
}

// Under the name, optional (Q-AB): its help.
const hint = "Sans nom, le WOD s'appelle par son type et son jour.";
// Under the exercises, after their help: a WOD without one.
const required = /Ajoute au moins un exercice\.$/;

describe('WodCreate', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-02T15:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('opens to a creator, even after abandoning, with the way back', async () => {
    open({ my_status: 'abandoned' });
    expect(await screen.findByRole('heading', { name: 'Ajouter un WOD' })).toBeInTheDocument();
    const back = await screen.findByRole('link', { name: 'Hiver à la box' });
    expect(back).toHaveAttribute('href', programPath);
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
    expect(screen.queryByText(/Plus aucun jour/)).not.toBeInTheDocument();
  });

  it.each([
    { my_role: 'participant' },
    { my_role: 'abandoned' },
    { my_role: 'invited' },
    { my_role: 'outsider' },
    { reference_sport: 'run' },
  ] as const)('is refused with %o, nothing more asked', async (detail) => {
    const list = open(detail);
    expect(await screen.findByText("Tu n'as pas accès à cette page.")).toBeInTheDocument();
    expect(list).not.toHaveBeenCalled();
    expect(title()).toHaveTextContent('Ajouter un WOD');
    expect(screen.getByRole('link', { name: 'Hiver à la box' })).toHaveAttribute(
      'href',
      challengePath,
    );
  });

  it('keeps its title while loading and after an error', async () => {
    open(refusal(500));
    expect(await screen.findByRole('heading', { name: 'Ajouter un WOD' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
    expect(title()).toHaveTextContent('Ajouter un WOD');
  });

  it('keeps its title and the way back when refused, in English too', async () => {
    server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language: 'en' })));
    open({}, refusal(404));
    expect(await screen.findByText("This program isn't available.")).toBeInTheDocument();
    expect(title()).toHaveTextContent('Add a WOD');
    expect(screen.getByRole('link', { name: 'Hiver à la box' })).toHaveAttribute(
      'href',
      challengePath,
    );
  });

  it('shows a missing challenge, or a program no longer open', async () => {
    open(refusal(404));
    expect(await screen.findByRole('heading', { name: 'Défi introuvable' })).toBeInTheDocument();
    cleanup();
    open({}, refusal(404));
    expect(await screen.findByText("Ce programme n'est pas disponible.")).toBeInTheDocument();
  });

  it('says when no day is left, in English too', async () => {
    server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language: 'en' })));
    vi.setSystemTime(new Date('2026-12-07T05:00:00Z'));
    open({});
    expect(await screen.findByText('No day left for a new WOD.')).toBeInTheDocument();
  });

  it('offers every day from today on, in the time zone of the challenge, WODs or not', async () => {
    // December 3 in UTC, still the 2nd in Montréal.
    vi.setSystemTime(new Date('2026-12-03T03:00:00Z'));
    open({}, HttpResponse.json({ wods: [{ day: '2026-12-04' }] }));
    const day = await screen.findByLabelText('Jour');
    expect(day).toHaveValue('2026-12-02');
    const offered = within(day).getAllByRole<HTMLOptionElement>('option');
    expect(offered.map(({ value }) => value)).toEqual([
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
    ]);
    expect(day).toHaveAccessibleDescription(/Un jour peut avoir plusieurs WODs/);
  });

  it('names the time zone of the challenge when the device is elsewhere', async () => {
    open({ timezone: 'Asia/Tokyo' });
    expect(await screen.findByLabelText('Jour')).toHaveAccessibleDescription(/Japon|Tokyo/);
  });

  it('keeps the chosen day listed once midnight has passed, as the value checked', async () => {
    open({});
    const day = await screen.findByLabelText('Jour');
    const offered = () =>
      within(day)
        .getAllByRole<HTMLOptionElement>('option')
        .map(({ value }) => value);
    expect(day).toHaveValue('2026-12-02');
    // December 3 in Montréal: the 2nd is past.
    vi.setSystemTime(new Date('2026-12-03T05:00:00Z'));
    fireEvent.blur(day);
    const refused = "Choisis un jour, aujourd'hui ou plus tard.";
    expect(await screen.findByText(refused)).toBeInTheDocument();
    expect(day).toHaveValue('2026-12-02');
    expect(offered()[0]).toBe('2026-12-02');
    fireEvent.change(day, { target: { value: '2026-12-04' } });
    await waitFor(() => expect(screen.queryByText(refused)).not.toBeInTheDocument());
    expect(day).toHaveValue('2026-12-04');
    expect(offered()).toEqual(['2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
  });

  it('starts with the format, one to choose, each with its text', async () => {
    open({});
    const group = await screen.findByRole('group', { name: 'Type du WOD' });
    expect(group).toHaveAccessibleDescription('Rx passe toujours devant Scaled.');
    const formats = within(group);
    const radios = formats.getAllByRole('radio');
    expect(radios.map((radio) => radio.getAttribute('aria-labelledby'))).toEqual(
      ['amrap', 'for_time', 'emom', 'tabata', 'max'].map((format) => `format-${format}-name`),
    );
    ['AMRAP', 'For Time', 'EMOM', 'Tabata', 'Max'].forEach((name, index) =>
      expect(radios[index]).toHaveAccessibleName(name),
    );
    expect(radios.filter((radio) => (radio as HTMLInputElement).checked)).toEqual([]);
    const amrap = formats.getByRole('radio', { name: 'AMRAP' });
    expect(amrap).toHaveAccessibleDescription(/^Le plus de tours possible dans le temps imparti\./);
    // Before any other field.
    expect(screen.getAllByRole('radio')[0]).toBe(amrap);
    fireEvent.blur(amrap);
    expect(await formats.findByText('Choisis le type du WOD.')).toBeInTheDocument();
    fireEvent.click(amrap);
    expect(amrap).toBeChecked();
    await waitFor(() => expect(formats.queryByRole('alert')).not.toBeInTheDocument());
  });

  it('checks the exercises and the format once sent, the name and coach note optional, no nature asked', async () => {
    open({});
    const note = await screen.findByRole('textbox', { name: 'Note du coach (facultatif)' });
    // A WOD has no nature any more (Q-X).
    expect(screen.queryByRole('group', { name: /Nature/ })).not.toBeInTheDocument();
    // Nothing checked before a field is left, once a check at the opening would have ended.
    await act(async () => {});
    expect(screen.queryAllByText(required)).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Publier le WOD' }));
    await waitFor(() =>
      expect(screen.getByRole('group', { name: 'Exercices' })).toHaveAccessibleDescription(
        required,
      ),
    );
    expect(screen.getByText('Choisis le type du WOD.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Nom du WOD (facultatif)' })).not.toHaveAttribute(
      'aria-invalid',
    );
    expect(note).not.toHaveAttribute('aria-invalid');
  });

  it('refuses a name over 80 characters, an empty one accepted', async () => {
    open({});
    const name = await screen.findByRole('textbox', { name: 'Nom du WOD (facultatif)' });
    fireEvent.change(name, { target: { value: 'a'.repeat(81) } });
    fireEvent.blur(name);
    const length = 'Écris un nom de 80 caractères au plus, ou laisse-le vide.';
    await waitFor(() => expect(name).toHaveAccessibleDescription(`${hint} ${length}`));
    fireEvent.change(name, { target: { value: '' } });
    await waitFor(() => expect(name).not.toHaveAttribute('aria-invalid'));
  });

  it('previews the WOD in the program while it is written', async () => {
    open({});
    const preview = within(await screen.findByRole('region', { name: 'Aperçu dans le programme' }));
    expect(preview.getByRole('heading', { name: 'mercredi 2 déc.' })).toBeInTheDocument();
    const enterText = (name: string, value: string) =>
      fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } });
    enterText('Nom du WOD (facultatif)', ' Hero ');
    expect(await preview.findByText('Hero')).toBeInTheDocument();
    // After a rule, the coach note in its box.
    expect(preview.queryByText('Coach')).not.toBeInTheDocument();
    enterText('Note du coach (facultatif)', ' Tranquille ');
    expect(await preview.findByText('Tranquille')).toBeInTheDocument();
    expect(preview.getByText('Coach')).toBeInTheDocument();
    // The format shows once chosen, each setting once valid.
    expect(preview.queryByText(/^EMOM/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'EMOM' }));
    expect(await preview.findByText(/^EMOM$/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Max reps' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Durée' }), { target: { value: '12' } });
    expect(await preview.findByText(/^EMOM 12.min$/)).toBeInTheDocument();
    expect(preview.getByText('Max reps')).toBeInTheDocument();
  });

  it('previews a Max with its unit, following a change of unit', async () => {
    open({});
    const preview = within(await screen.findByRole('region', { name: 'Aperçu dans le programme' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Max' }));
    expect(await preview.findByText(/^Max$/)).toBeInTheDocument();
    for (const unit of ['kg', 'lbs', 'cm']) {
      fireEvent.click(screen.getByRole('radio', { name: unit }));
      expect(await preview.findByText(`Max · ${unit}`)).toBeInTheDocument();
    }
  });

  it('says what to know before publishing', async () => {
    const visible =
      "Les participants voient le WOD dès sa publication s'il est de la semaine en cours, sinon au début de sa semaine.";
    const locked =
      "Dès qu'un résultat compte, le type du WOD, ses réglages, ses exercices et son jour ne changent plus ; le nom et la note se modifient encore.";
    open({});
    const tips = await screen.findByRole('region', { name: 'Bon à savoir' });
    expect(tips).toHaveTextContent(`${visible} ${locked}`);
    // A phone has no side column: under the button too.
    expect(screen.getAllByText(`${visible} ${locked}`)).toHaveLength(2);
  });

  it('names its fields in English too', async () => {
    server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language: 'en' })));
    open({});
    expect(await screen.findByLabelText('Day')).toHaveAccessibleDescription(/several WODs/);
    expect(screen.getByRole('textbox', { name: 'WOD name (optional)' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: "Coach's note (optional)" })).toBeInTheDocument();
    const formats = screen.getByRole('group', { name: 'WOD type' });
    expect(formats).toHaveAccessibleDescription('Rx always ranks ahead of Scaled.');
    expect(within(formats).getByRole('radio', { name: 'For Time' })).toHaveAccessibleDescription(
      /^Finish the whole WOD as fast as you can\./,
    );
    expect(screen.getByRole('button', { name: 'Publish the WOD' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Preview in the program' })).toBeInTheDocument();
    expect(screen.getAllByText(/^Participants see the WOD as soon as it/)).toHaveLength(2);
  });

  describe('duplicating', () => {
    const model: WOD = {
      id: '00000000-0000-4000-8000-0000000000a1',
      day: '2026-12-01',
      title: 'Grace',
      coach_note: 'Lourd',
      format: 'amrap',
      variant: null,
      duration_seconds: 1200,
      time_cap_seconds: null,
      max_unit: null,
      scoring: 'rounds_reps',
      // Its week locked, its result counting: its content is copied all the same.
      editable: false,
      has_counting_result: true,
      my_result_activity_id: null,
      parts: [{ exercises: [{ code: 'thruster', unit: 'reps', quantity: { men: 21 } }] }],
      start_interval_seconds: null,
    };
    const detail = { current_week: 1, status: 'ongoing' } as const;
    const publish = () => fireEvent.click(screen.getByRole('button', { name: 'Publier le WOD' }));

    it('opens with all of the WOD but its day, then publishes a new one', async () => {
      const sent = vi.fn();
      server.use(
        http.post('*/api/v1/challenges/:challengeId/wods', async ({ request }) => {
          sent(await request.json());
          return HttpResponse.json({}, { status: 500 });
        }),
      );
      openAt(`${programPath}/new?from=${model.id}`, detail, HttpResponse.json({ wods: [model] }));
      expect(await screen.findByRole('textbox', { name: /Nom du WOD/ })).toHaveValue('Grace');
      expect(screen.getByRole('radio', { name: 'AMRAP' })).toBeChecked();
      expect(screen.getByRole('radio', { name: 'AMRAP' })).toBeEnabled();
      const day = screen.getByLabelText('Jour');
      expect(day).toHaveValue('');
      expect(within(day).getByRole('option', { name: 'Choisis un jour' })).toBeDisabled();
      publish();
      await waitFor(() =>
        expect(day).toHaveAccessibleDescription(/Choisis un jour, aujourd'hui ou plus tard\./),
      );
      expect(sent).not.toHaveBeenCalled();
      fireEvent.change(day, { target: { value: '2026-12-06' } });
      publish();
      await waitFor(() =>
        expect(sent).toHaveBeenCalledWith({
          format: 'amrap',
          day: '2026-12-06',
          title: 'Grace',
          coach_note: 'Lourd',
          duration_seconds: 1200,
          parts: model.parts,
        }),
      );
    });

    it.each(['grace', '00000000-0000-4000-8000-0000000000ff'])(
      'opens an empty form for the WOD %s, unknown or not an id',
      async (from) => {
        openAt(`${programPath}/new?from=${from}`, detail, HttpResponse.json({ wods: [model] }));
        expect(await screen.findByRole('textbox', { name: /Nom du WOD/ })).toHaveValue('');
        expect(screen.getByLabelText('Jour')).not.toHaveValue('');
      },
    );
  });

  describe('exercises (SC-WEB-479)', () => {
    const detail = { current_week: 1, status: 'ongoing' } as const;
    const addButton = () => screen.getByRole('button', { name: '+ Ajouter un exercice' });
    const field = () => within(screen.getByRole('group', { name: 'Exercices' }));
    // The exercises listed and open, "number, name", as their title says them.
    const listed = () =>
      field()
        .queryAllByRole('button', { expanded: true })
        .map((title) => title.textContent?.replace(/^(\d+)\.\s*/, '$1, '));
    async function pick(...names: string[]) {
      fireEvent.click(addButton());
      for (const name of names) fireEvent.click(await screen.findByRole('checkbox', { name }));
      fireEvent.click(screen.getByRole('button', { name: /^Ajouter (l'exercice|\d+ exercices)$/ }));
    }

    it('adds those picked at the end, the same one again, and removes one in place', async () => {
      const sent = vi.fn();
      server.use(
        http.post('*/api/v1/challenges/:challengeId/wods', async ({ request }) => {
          sent(await request.json());
          return HttpResponse.json({}, { status: 500 });
        }),
      );
      open(detail);
      fireEvent.change(await screen.findByLabelText('Jour'), { target: { value: '2026-12-06' } });
      // Its quantities optional.
      fireEvent.click(screen.getByRole('radio', { name: 'Tabata' }));
      fireEvent.change(screen.getByRole('textbox', { name: /Nom du WOD/ }), {
        target: { value: 'Mercredi' },
      });
      expect(listed()).toEqual([]);

      await pick('Row', 'Thrusters');
      await waitFor(() => expect(addButton()).toHaveFocus());
      await pick('Row');
      await pick('Hanging knee raises', 'Row');
      expect(listed()).toEqual([
        '1, Row',
        '2, Thrusters',
        '3, Row',
        '4, Hanging knee raises',
        '5, Row',
      ]);
      const preview = within(screen.getByRole('region', { name: 'Aperçu dans le programme' }));
      expect(preview.getAllByRole('listitem').map((line) => line.textContent)).toEqual([
        'Row',
        'Thrusters',
        'Row',
        'Hanging knee raises',
        'Row',
      ]);

      fireEvent.click(screen.getByRole('button', { name: "Retirer l'exercice 2, Thrusters" }));
      // On the one taking its number.
      expect(field().getByRole('button', { name: '2. Row', expanded: true })).toHaveFocus();
      expect(listed()).toEqual(['1, Row', '2, Row', '3, Hanging knee raises', '4, Row']);
      fireEvent.click(screen.getByRole('button', { name: 'Publier le WOD' }));
      await waitFor(() => expect(sent).toHaveBeenCalled());
      const row = { code: 'row', unit: 'meters' };
      expect(sent).toHaveBeenCalledWith(
        expect.objectContaining({
          parts: [{ exercises: [row, row, { name: 'Hanging knee raises', unit: 'reps' }, row] }],
        }),
      );
    });

    it('adds nothing once the sheet is closed, the focus back on its button', async () => {
      open(detail);
      fireEvent.click(await screen.findByRole('button', { name: '+ Ajouter un exercice' }));
      fireEvent.click(await screen.findByRole('checkbox', { name: 'Row' }));
      fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
      expect(addButton()).toHaveFocus();
      expect(listed()).toEqual([]);
    });

    it('keeps the exercises of a WOD duplicated, with their sets', async () => {
      const sent = vi.fn();
      server.use(
        http.post('*/api/v1/challenges/:challengeId/wods', async ({ request }) => {
          sent(await request.json());
          return HttpResponse.json({}, { status: 500 });
        }),
      );
      const parts = [
        {
          rounds: 3,
          reps_scheme: [21, 15, 9],
          exercises: [
            {
              code: 'thruster',
              unit: 'reps' as const,
              load: { men: 95, women: 65, unit: 'lbs' as const },
            },
            { code: 'strict_pull_up', unit: 'reps' as const },
          ],
        },
      ];
      const fran: WOD = {
        id: '00000000-0000-4000-8000-0000000000a2',
        day: '2026-12-01',
        title: 'Fran',
        coach_note: null,
        format: 'for_time',
        variant: null,
        duration_seconds: null,
        time_cap_seconds: null,
        max_unit: null,
        scoring: 'time',
        editable: true,
        has_counting_result: false,
        my_result_activity_id: null,
        parts,
        start_interval_seconds: null,
      };
      openAt(`${programPath}/new?from=${fran.id}`, detail, HttpResponse.json({ wods: [fran] }));
      await screen.findByRole('group', { name: 'Exercices' });
      // Folded, as the program says them.
      expect(
        field().getByRole('button', { name: /^1\. Thrusters/, expanded: false }),
      ).toBeVisible();
      expect(
        field().getByRole('button', { name: /^2\. Strict pull-ups/, expanded: false }),
      ).toBeVisible();
      fireEvent.change(screen.getByLabelText('Jour'), { target: { value: '2026-12-06' } });
      fireEvent.click(screen.getByRole('button', { name: 'Publier le WOD' }));
      await waitFor(() => expect(sent).toHaveBeenCalledWith(expect.objectContaining({ parts })));
    });
  });

  describe('quantities (SC-WEB-458)', () => {
    const detail = { current_week: 1, status: 'ongoing' } as const;
    // A For Time of `names`, on Sunday, its request answered by an error.
    async function forTime(...names: string[]) {
      const sent = vi.fn();
      server.use(
        http.post('*/api/v1/challenges/:challengeId/wods', async ({ request }) => {
          sent(await request.json());
          return HttpResponse.json({}, { status: 500 });
        }),
      );
      open(detail);
      fireEvent.change(await screen.findByLabelText('Jour'), { target: { value: '2026-12-06' } });
      fireEvent.click(screen.getByRole('radio', { name: 'For Time' }));
      fireEvent.change(screen.getByRole('textbox', { name: /Nom du WOD/ }), {
        target: { value: 'Mardi' },
      });
      fireEvent.click(screen.getByRole('button', { name: '+ Ajouter un exercice' }));
      for (const name of names) fireEvent.click(await screen.findByRole('checkbox', { name }));
      fireEvent.click(screen.getByRole('button', { name: /^Ajouter (l'exercice|\d+ exercices)$/ }));
      return sent;
    }
    const type = (name: string, value: string) =>
      fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } });
    const publish = () => fireEvent.click(screen.getByRole('button', { name: 'Publier le WOD' }));

    describe('parts (SC-WEB-466)', () => {
      const part = (number: number) =>
        within(screen.getByRole('region', { name: `Partie ${number}` }));
      const heading = (number: number) => screen.getByRole('heading', { name: `Partie ${number}` });
      async function pickIn(number: number, name: string) {
        fireEvent.click(part(number).getByRole('button', { name: '+ Ajouter un exercice' }));
        fireEvent.click(await screen.findByRole('checkbox', { name }));
        fireEvent.click(screen.getByRole('button', { name: "Ajouter l'exercice" }));
      }
      const preview = () =>
        within(screen.getByRole('region', { name: 'Aperçu dans le programme' }));

      it('publishes 1 km of run, then 3 sets, in order, the parts moved', async () => {
        const sent = await forTime('Run');
        type('Distance, hommes, Run', '1000');
        expect(screen.getByText('Ex. 1 km de course, puis 3 séries.')).toBeVisible();
        fireEvent.click(screen.getByRole('button', { name: 'Ajouter une partie' }));
        expect(heading(2)).toHaveFocus();
        expect(part(1).getByRole('button', { name: /^1\. .*Run/ })).toBeVisible();
        expect(
          screen.getByText('Un seul résultat : le temps total du WOD, toutes parties comprises.'),
        ).toBeVisible();
        fireEvent.change(part(2).getByRole('textbox', { name: 'Nombre de séries' }), {
          target: { value: '3' },
        });
        await pickIn(2, 'Thrusters');
        type('Reps, hommes, Thrusters', '15');
        expect(
          preview()
            .getAllByRole('heading', { level: 5 })
            .map((title) => title.textContent),
        ).toEqual(['Partie 1 · une fois', 'Partie 2 · 3 séries']);

        fireEvent.click(screen.getByRole('button', { name: 'Monter la partie 2' }));
        expect(heading(1)).toHaveFocus();
        expect(part(1).getByRole('textbox', { name: 'Nombre de séries' })).toHaveValue('3');
        // Its cards move with it, still open.
        expect(part(1).getByRole('button', { name: '1. Thrusters', expanded: true })).toBeVisible();
        fireEvent.click(screen.getByRole('button', { name: 'Descendre la partie 1' }));
        expect(heading(2)).toHaveFocus();
        publish();
        await waitFor(() => expect(sent).toHaveBeenCalled());
        expect(sent.mock.lastCall?.[0].parts).toEqual([
          { exercises: [{ code: 'run', unit: 'meters', quantity: { men: 1000 } }] },
          { rounds: 3, exercises: [{ code: 'thruster', unit: 'reps', quantity: { men: 15 } }] },
        ]);
      });

      it('refuses the sets of a part, focused there', async () => {
        await forTime('Run');
        type('Distance, hommes, Run', '1000');
        fireEvent.click(screen.getByRole('button', { name: 'Ajouter une partie' }));
        await pickIn(2, 'Thrusters');
        type('Reps, hommes, Thrusters', '15');
        const sets = part(2).getByRole('textbox', { name: 'Nombre de séries' });
        fireEvent.change(sets, { target: { value: '0' } });
        publish();
        await waitFor(() => expect(sets).toHaveFocus());
        expect(part(2).getByText('Indique un nombre de séries de 1 à 50.')).toBeVisible();
      });

      it.each([
        ['parts.1.exercises.0.load', 1],
        // An exercise refused too: under the exercises as well.
        ['parts.1.exercises.0.load,parts.0.exercises.0.unit', 2],
      ])(
        'shows a load of part 2 refused by the server under it, unfolded: %s',
        async (fields, count) => {
          await forTime('Thrusters');
          type('Reps, hommes, Thrusters', '21');
          type('Charge, hommes, Thrusters', '95');
          fireEvent.click(screen.getByRole('button', { name: 'Ajouter une partie' }));
          await pickIn(2, 'Back squats');
          type('Reps, hommes, Back squats', '10');
          type('Charge, hommes, Back squats', '135');
          fireEvent.click(part(2).getByRole('button', { name: '1. Back squats', expanded: true }));
          expect(
            part(2).queryByRole('textbox', { name: 'Charge, hommes, Back squats' }),
          ).toBeNull();
          const error = {
            code: 'validation_failed',
            message: '',
            params: { fields },
          };
          server.use(
            http.post('*/api/v1/challenges/:challengeId/wods', () =>
              HttpResponse.json({ error }, { status: 422 }),
            ),
          );
          publish();
          const load = await part(2).findByRole('textbox', { name: 'Charge, hommes, Back squats' });
          await waitFor(() => expect(load).toHaveFocus());
          expect(load).toBeInvalid();
          expect(load).toHaveAccessibleDescription('Valeur refusée. Vérifie-la, puis réessaie.');
          expect(part(2).getByRole('button', { name: /^1\. /, expanded: true })).toBeVisible();
          expect(screen.getAllByText('Valeur refusée. Vérifie-la, puis réessaie.')).toHaveLength(
            count,
          );
          part(1)
            .getAllByRole('textbox')
            .forEach((field) => expect(field).not.toBeInvalid());
        },
      );

      it('asks for an exercise under the last of two empty parts, focused there', async () => {
        open(detail);
        fireEvent.change(await screen.findByLabelText('Jour'), {
          target: { value: '2026-12-06' },
        });
        fireEvent.click(screen.getByRole('radio', { name: 'For Time' }));
        fireEvent.click(screen.getByRole('button', { name: 'Ajouter une partie' }));
        publish();
        const add = part(2).getByRole('button', { name: '+ Ajouter un exercice' });
        await waitFor(() => expect(add).toHaveFocus());
        expect(part(2).getByText('Ajoute au moins un exercice.')).toBeVisible();
        expect(part(1).queryByText('Ajoute au moins un exercice.')).toBeNull();
      });

      it('adds an AMRAP part before its rounds, back to one part once removed', async () => {
        const sent = await forTime('Row');
        fireEvent.click(screen.getByRole('radio', { name: 'AMRAP' }));
        type('Minutes', '20');
        expect(screen.queryByText('Ex. 1 km de course, puis 3 séries.')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Ajouter une partie avant les tours' }));
        expect(heading(1)).toHaveFocus();
        expect(part(2).getByRole('button', { name: /^1\. .*Row/ })).toBeVisible();
        expect(
          part(2).getByText('Le plus de tours possible dans le temps qui reste.'),
        ).toBeVisible();
        expect(part(2).queryByRole('textbox', { name: 'Nombre de séries' })).toBeNull();
        expect(
          screen.getByText('Un seul résultat : les tours et les reps de la dernière partie.'),
        ).toBeVisible();
        await pickIn(1, 'Run');
        type('Distance, hommes, Run', '500');
        fireEvent.change(part(1).getByRole('textbox', { name: 'Nombre de séries' }), {
          target: { value: '2' },
        });
        expect(
          preview()
            .getAllByRole('heading', { level: 5 })
            .map((title) => title.textContent),
        ).toEqual(['Partie 1 · 2 séries', "Partie 2 · tours jusqu'à la fin"]);
        publish();
        await waitFor(() => expect(sent).toHaveBeenCalled());
        expect(sent.mock.lastCall?.[0].parts).toEqual([
          { rounds: 2, exercises: [{ code: 'run', unit: 'meters', quantity: { men: 500 } }] },
          { exercises: [{ code: 'row', unit: 'meters' }] },
        ]);

        fireEvent.click(screen.getByRole('button', { name: 'Retirer la partie 1' }));
        expect(screen.queryByRole('region', { name: /^Partie/ })).toBeNull();
        expect(
          screen.getByRole('button', { name: 'Ajouter une partie avant les tours' }),
        ).toHaveFocus();
        expect(screen.getByRole('button', { name: /^1\. .*Row/ })).toBeVisible();
      });

      it('offers every unit of a Max whose part shown is empty, whatever the hidden ones', async () => {
        await forTime('Thrusters');
        type('Charge, hommes, Thrusters', '43');
        fireEvent.click(screen.getByRole('radio', { name: 'AMRAP' }));
        // An empty part, first.
        fireEvent.click(screen.getByRole('button', { name: 'Ajouter une partie avant les tours' }));
        fireEvent.click(screen.getByRole('radio', { name: 'Max' }));
        expect(screen.getByRole('button', { name: "Choisir l'exercice" })).toBeVisible();
        const units = within(screen.getByRole('group', { name: 'Résultat en' }));
        expect(units.getAllByRole('radio')).toHaveLength(4);
      });

      it('sends the first part only with another type, the others back with a For Time', async () => {
        const sent = await forTime('Run');
        type('Distance, hommes, Run', '1000');
        fireEvent.click(screen.getByRole('button', { name: 'Ajouter une partie' }));
        await pickIn(2, 'Thrusters');
        fireEvent.click(screen.getByRole('radio', { name: 'Tabata' }));
        expect(screen.queryByRole('region', { name: /^Partie/ })).toBeNull();
        expect(screen.queryByRole('button', { name: /Ajouter une partie/ })).toBeNull();
        expect(screen.queryByRole('button', { name: /Thrusters/ })).toBeNull();
        publish();
        await waitFor(() => expect(sent).toHaveBeenCalled());
        expect(sent.mock.lastCall?.[0].parts).toEqual([
          { exercises: [{ code: 'run', unit: 'meters', quantity: { men: 1000 } }] },
        ]);
        fireEvent.click(screen.getByRole('radio', { name: 'For Time' }));
        expect(part(2).getByRole('button', { name: /^1\. .*Thrusters/ })).toBeVisible();
      });

      it('offers no part with a start interval', async () => {
        await forTime('Run');
        type('Nombre de séries', '2');
        const start = within(screen.getByRole('group', { name: 'Départ toutes les (facultatif)' }));
        fireEvent.change(start.getByRole('textbox', { name: 'Minutes' }), {
          target: { value: '3' },
        });
        expect(screen.queryByRole('button', { name: 'Ajouter une partie' })).toBeNull();
      });
    });

    describe('sets (SC-WEB-463)', () => {
      const sets = () => screen.getByRole('textbox', { name: 'Nombre de séries' });
      const changing = () =>
        screen.queryByRole('checkbox', { name: /^Les reps changent à chaque série/ });
      const preview = () =>
        within(screen.getByRole('region', { name: 'Aperçu dans le programme' }));

      it('publishes 3 sets of the same reps, 1 at first, the box only from 2 sets', async () => {
        const sent = await forTime('Thrusters');
        expect(sets()).toHaveValue('1');
        expect(changing()).toBeNull();
        type('Nombre de séries', '3');
        expect(changing()).not.toBeChecked();
        type('Reps, hommes, Thrusters', '21');
        expect(preview().getByText(/3 séries/)).toBeInTheDocument();
        publish();
        await waitFor(() => expect(sent).toHaveBeenCalled());
        expect(sent.mock.lastCall?.[0]).toMatchObject({
          parts: [{ rounds: 3, exercises: [{ quantity: { men: 21 } }] }],
        });
        expect(sent.mock.lastCall?.[0].parts[0]).not.toHaveProperty('reps_scheme');
      });

      it('publishes 2-4-6-8-10-12, hiding the quantities, back once unchecked', async () => {
        const sent = await forTime('Thrusters', 'Bar muscle-ups');
        type('Reps, hommes, Thrusters', '15');
        type('Nombre de séries', '6');
        fireEvent.click(changing() as HTMLElement);
        expect(screen.queryByRole('textbox', { name: 'Reps, hommes, Thrusters' })).toBeNull();
        ['2', '4', '6', '8', '10', '12'].forEach((reps, index) => type(`Série ${index + 1}`, reps));
        expect(preview().getByText(/^2-4-6-8-10-12.reps$/)).toBeInTheDocument();
        // Unchecked: the quantity typed before comes back.
        fireEvent.click(changing() as HTMLElement);
        expect(screen.getByRole('textbox', { name: 'Reps, hommes, Thrusters' })).toHaveValue('15');
        fireEvent.click(changing() as HTMLElement);
        publish();
        await waitFor(() => expect(sent).toHaveBeenCalled());
        const [part] = sent.mock.lastCall?.[0].parts ?? [];
        expect(part).toMatchObject({ rounds: 6, reps_scheme: [2, 4, 6, 8, 10, 12] });
        expect(part.exercises[0]).not.toHaveProperty('quantity');
      });

      it('keeps the first values going from 6 to 4 sets, and says each one missing', async () => {
        const sent = await forTime('Thrusters');
        type('Nombre de séries', '6');
        fireEvent.click(changing() as HTMLElement);
        ['21', '18', '15', '12', '9', '6'].forEach((reps, index) =>
          type(`Série ${index + 1}`, reps),
        );
        type('Nombre de séries', '4');
        expect(screen.queryByRole('textbox', { name: 'Série 5' })).toBeNull();
        expect(
          ['Série 1', 'Série 2', 'Série 3', 'Série 4'].map(
            (name) => (screen.getByRole('textbox', { name }) as HTMLInputElement).value,
          ),
        ).toEqual(['21', '18', '15', '12']);
        type('Série 2', '');
        type('Nombre de séries', '5');
        expect(screen.getByRole('textbox', { name: 'Série 5' })).toHaveValue('9');
        type('Série 4', '');
        publish();
        const missing = /^Indique les reps de chaque série, de 1 à 10.000\.$/;
        await waitFor(() => expect(screen.getByRole('textbox', { name: 'Série 2' })).toHaveFocus());
        expect(screen.getByRole('textbox', { name: 'Série 2' })).toHaveAccessibleDescription(
          missing,
        );
        expect(screen.getByRole('textbox', { name: 'Série 4' })).toHaveAccessibleDescription(
          missing,
        );
        expect(screen.getByRole('textbox', { name: 'Série 1' })).not.toHaveAttribute(
          'aria-invalid',
        );
        expect(sent).not.toHaveBeenCalled();
      });

      it('focuses the first set refused, none typed yet', async () => {
        await forTime('Thrusters');
        type('Nombre de séries', '3');
        fireEvent.click(changing() as HTMLElement);
        type('Série 1', '21');
        type('Nombre de séries', '4');
        publish();
        await waitFor(() => expect(screen.getByRole('textbox', { name: 'Série 2' })).toHaveFocus());
      });

      it('focuses the sets refused before the time cap below them', async () => {
        await forTime('Thrusters');
        type('Reps, hommes, Thrusters', '21');
        type('Nombre de séries', '0');
        const cap = within(screen.getByRole('group', { name: 'Time cap (facultatif)' }));
        fireEvent.change(cap.getByRole('textbox', { name: 'Minutes' }), {
          target: { value: '999' },
        });
        publish();
        await waitFor(() => expect(sets()).toHaveFocus());
        expect(cap.getByRole('textbox', { name: 'Minutes' })).toHaveAttribute(
          'aria-invalid',
          'true',
        );
      });

      it('keeps the sets from 1 to 50', async () => {
        const sent = await forTime('Thrusters');
        type('Reps, hommes, Thrusters', '21');
        type('Nombre de séries', '51');
        expect(changing()).toBeNull();
        publish();
        await waitFor(() => expect(sets()).toHaveFocus());
        expect(sets()).toHaveAccessibleDescription('Indique un nombre de séries de 1 à 50.');
        for (const value of ['0', '', '2,5']) {
          type('Nombre de séries', value);
          publish();
          await waitFor(() =>
            expect(sets()).toHaveAccessibleDescription('Indique un nombre de séries de 1 à 50.'),
          );
        }
        type('Nombre de séries', '50');
        publish();
        await waitFor(() => expect(sent).toHaveBeenCalled());
        expect(sent.mock.lastCall?.[0].parts[0]).toMatchObject({ rounds: 50 });
      });

      describe('start interval (Q-AG, SC-WEB-465)', () => {
        const start = () => screen.queryByRole('group', { name: 'Départ toutes les (facultatif)' });
        const cap = () => screen.queryByRole('group', { name: 'Time cap (facultatif)' });
        const typeIn = (group: HTMLElement | null, minutes: string, seconds = '') => {
          if (!group) throw new Error('No time group');
          fireEvent.change(within(group).getByRole('textbox', { name: 'Minutes' }), {
            target: { value: minutes },
          });
          fireEvent.change(within(group).getByRole('textbox', { name: 'Secondes' }), {
            target: { value: seconds },
          });
        };

        it('publishes the bloc of Monday, the time cap hidden, back without a start', async () => {
          const sent = await forTime('Thrusters');
          type('Reps, hommes, Thrusters', '21');
          typeIn(cap(), '12');
          expect(start()).toBeNull();
          type('Nombre de séries', '5');
          typeIn(start(), '3', '30');
          expect(cap()).toBeNull();
          expect(
            screen.getByText(
              /^5 séries, 17.min 30.s en tout\. Le participant saisit un temps par série/,
            ),
          ).toBeInTheDocument();
          expect(
            preview().getByText(/^5 séries · départ toutes les 3.min 30.s$/),
          ).toBeInTheDocument();
          publish();
          await waitFor(() => expect(sent).toHaveBeenCalled());
          expect(sent.mock.lastCall?.[0]).toMatchObject({
            start_interval_seconds: 210,
            parts: [{ rounds: 5 }],
          });
          expect(sent.mock.lastCall?.[0]).not.toHaveProperty('time_cap_seconds');
          // Without a start, the time cap comes back with its value.
          typeIn(start(), '', '');
          expect(
            within(cap() as HTMLElement).getByRole('textbox', { name: 'Minutes' }),
          ).toHaveValue('12');
          expect(screen.queryByText(/en tout\./)).toBeNull();
          publish();
          await waitFor(() => expect(sent).toHaveBeenCalledTimes(2));
          expect(sent.mock.lastCall?.[0]).toMatchObject({ time_cap_seconds: 720 });
          expect(sent.mock.lastCall?.[0]).not.toHaveProperty('start_interval_seconds');
        });

        it('leaves the start out of the request back to a single set', async () => {
          const sent = await forTime('Thrusters');
          type('Reps, hommes, Thrusters', '21');
          type('Nombre de séries', '5');
          typeIn(start(), '3', '30');
          type('Nombre de séries', '1');
          expect(start()).toBeNull();
          expect(cap()).not.toBeNull();
          publish();
          await waitFor(() => expect(sent).toHaveBeenCalled());
          expect(sent.mock.lastCall?.[0]).not.toHaveProperty('start_interval_seconds');
        });

        it('refuses a start out of bounds, or 4 h passed, under its fields', async () => {
          const sent = await forTime('Thrusters');
          type('Reps, hommes, Thrusters', '21');
          type('Nombre de séries', '49');
          typeIn(start(), '5');
          publish();
          const minutes = within(start() as HTMLElement).getByRole('textbox', { name: 'Minutes' });
          await waitFor(() => expect(minutes).toHaveFocus());
          expect(start()).toHaveAccessibleDescription(
            /^Indique un départ de 10.s à 1.h, 4.h au plus pour toutes les séries/,
          );
          typeIn(start(), '', '9');
          publish();
          await waitFor(() => expect(minutes).toHaveFocus());
          expect(sent).not.toHaveBeenCalled();
        });
      });
    });

    describe('order, copy and fold (SC-WEB-462)', () => {
      const button = (name: string) => screen.getByRole('button', { name });
      const titles = () =>
        within(screen.getByRole('group', { name: 'Exercices' }))
          .getAllByRole('button', { expanded: true })
          .map((title) => title.textContent);

      it('moves an exercise, the preview and the body in its order, the focus with it', async () => {
        const sent = await forTime('Row', 'Thrusters');
        type('Distance, hommes, Row', '500');
        type('Reps, hommes, Thrusters', '21');
        expect(button("Monter l'exercice 1, Row")).toBeDisabled();
        fireEvent.click(button("Descendre l'exercice 1, Row"));
        expect(titles()).toEqual(['1. Thrusters', '2. Row']);
        // At the end, on the other arrow.
        expect(button("Descendre l'exercice 2, Row")).toBeDisabled();
        expect(button("Monter l'exercice 2, Row")).toHaveFocus();
        const preview = within(screen.getByRole('region', { name: 'Aperçu dans le programme' }));
        const [first, second] = preview.getAllByRole('listitem');
        expect(first).toHaveTextContent(/^21 Thrusters$/);
        expect(second).toHaveTextContent(/^500.m Row$/);
        fireEvent.click(button("Monter l'exercice 2, Row"));
        expect(button("Descendre l'exercice 1, Row")).toHaveFocus();
        publish();
        await waitFor(() => expect(sent).toHaveBeenCalled());
        expect(sent.mock.lastCall?.[0].parts[0].exercises).toEqual([
          { code: 'row', unit: 'meters', quantity: { men: 500 } },
          { code: 'thruster', unit: 'reps', quantity: { men: 21 } },
        ]);
      });

      it('copies an exercise just after it, with all its values', async () => {
        const sent = await forTime('Thrusters', 'Row');
        type('Distance, hommes, Row', '500');
        type('Reps, hommes, Thrusters', '21');
        type('Charge, hommes, Thrusters', '95');
        type('Charge, femmes, Thrusters', '65');
        // As from the keyboard: the focus on it, it stays there.
        button("Dupliquer l'exercice 1, Thrusters").focus();
        fireEvent.click(button("Dupliquer l'exercice 1, Thrusters"));
        expect(titles()).toEqual(['1. Thrusters', '2. Thrusters', '3. Row']);
        expect(button("Dupliquer l'exercice 1, Thrusters")).toHaveFocus();
        const reps = screen.getAllByRole('textbox', { name: 'Reps, hommes, Thrusters' });
        expect(reps.map((field) => (field as HTMLInputElement).value)).toEqual(['21', '21']);
        // Each its own: the copy changes alone.
        fireEvent.change(reps[1] as HTMLInputElement, { target: { value: '15' } });
        publish();
        await waitFor(() => expect(sent).toHaveBeenCalled());
        const thrusters = (men: number) => ({
          code: 'thruster',
          unit: 'reps',
          quantity: { men },
          load: { men: 95, women: 65, unit: 'lbs' },
        });
        expect(sent.mock.lastCall?.[0].parts[0].exercises).toEqual([
          thrusters(21),
          thrusters(15),
          { code: 'row', unit: 'meters', quantity: { men: 500 } },
        ]);
      });

      it('folds an exercise to what it holds, and opens it on a refusal at publishing', async () => {
        const sent = await forTime('Back squats', 'Row');
        type('Reps, hommes, Back squats', '0');
        type('Charge, hommes, Back squats', '135');
        type('Charge, femmes, Back squats', '95');
        fireEvent.click(button('Ajouter une version assouplie (Scaled) de Back squats'));
        type('Charge en Scaled, hommes, Back squats', '95');
        fireEvent.click(screen.getByRole('button', { name: '1. Back squats', expanded: true }));
        const folded = screen.getByRole('button', { name: /^1\. /, expanded: false });
        expect(folded).toHaveTextContent(
          /Back squats · 135\/95.lbs.*Scaled.: Back squats · 95.lbs/,
        );
        expect(screen.queryByRole('textbox', { name: 'Reps, hommes, Back squats' })).toBeNull();
        // From the keyboard too: a button.
        expect(folded.tagName).toBe('BUTTON');
        publish();
        await waitFor(() =>
          expect(screen.getByRole('textbox', { name: 'Reps, hommes, Back squats' })).toHaveFocus(),
        );
        expect(sent).not.toHaveBeenCalled();
      });

      it('gives the focus to the one before once the last is removed', async () => {
        await forTime('Row', 'Thrusters');
        fireEvent.click(button("Retirer l'exercice 2, Thrusters"));
        expect(screen.getByRole('button', { name: '1. Row', expanded: true })).toHaveFocus();
      });
    });

    describe('scaled version (SC-WEB-461)', () => {
      const addScaled = (name: string) =>
        fireEvent.click(
          screen.getByRole('button', { name: `Ajouter une version assouplie (Scaled) de ${name}` }),
        );
      const scaledExercise = (name: string) =>
        screen.getByRole('combobox', { name: `Exercice en Scaled, ${name}` });

      it('publishes 100 Back squats at 135/95 lbs, scaled to 95/65 lbs, as the preview shows', async () => {
        const sent = await forTime('Back squats');
        type('Reps, hommes, Back squats', '100');
        type('Charge, hommes, Back squats', '135');
        type('Charge, femmes, Back squats', '95');
        addScaled('Back squats');
        expect(scaledExercise('Back squats')).toHaveDisplayValue('Le même');
        expect(
          screen.getByRole('textbox', { name: 'Reps en Scaled, hommes, Back squats' }),
        ).toHaveAttribute('placeholder', 'idem');
        type('Charge en Scaled, hommes, Back squats', '95');
        type('Charge en Scaled, femmes, Back squats', '65');
        const preview = within(screen.getByRole('region', { name: 'Aperçu dans le programme' }));
        expect(preview.getByText('Version assouplie (Scaled)').parentElement).toHaveTextContent(
          /100.Back squats · 95\/65.lbs/,
        );
        publish();
        await waitFor(() => expect(sent).toHaveBeenCalled());
        expect(sent.mock.lastCall?.[0].parts[0].exercises).toEqual([
          {
            code: 'back_squat',
            unit: 'reps',
            quantity: { men: 100 },
            load: { men: 135, women: 95, unit: 'lbs' },
            scaled: { load: { men: 95, women: 65, unit: 'lbs' } },
          },
        ]);
      });

      it('takes another exercise, its lines following it, and sends nothing for an empty box', async () => {
        const sent = await forTime('Toes-to-bar', 'Bar muscle-ups');
        type('Reps, hommes, Toes-to-bar', '15');
        type('Reps, hommes, Bar muscle-ups', '10');
        addScaled('Toes-to-bar');
        expect(
          screen.queryByRole('textbox', { name: 'Charge en Scaled, hommes, Toes-to-bar' }),
        ).toBeNull();
        // Another one asking for a load: « Charge », its unit chosen here.
        fireEvent.change(scaledExercise('Toes-to-bar'), { target: { value: 'code:back_squat' } });
        type('Charge en Scaled, hommes, Toes-to-bar', '20');
        fireEvent.change(
          screen.getByRole('combobox', { name: 'Unité de la charge, Toes-to-bar' }),
          {
            target: { value: 'kg' },
          },
        );
        // Run takes no reps: not offered for Toes-to-bar.
        expect(
          within(scaledExercise('Toes-to-bar')).queryByRole('option', { name: 'Run' }),
        ).toBeNull();
        // Its own list, by name: Hanging knee raises.
        fireEvent.change(scaledExercise('Toes-to-bar'), {
          target: { value: 'name:Hanging knee raises' },
        });
        expect(
          screen.queryByRole('textbox', { name: 'Charge en Scaled, hommes, Toes-to-bar' }),
        ).toBeNull();
        // Opened and left empty: nothing.
        addScaled('Bar muscle-ups');
        publish();
        await waitFor(() => expect(sent).toHaveBeenCalled());
        const [toesToBar, muscleUps] = sent.mock.lastCall?.[0].parts[0].exercises ?? [];
        // Its load, hidden by Hanging knee raises, emptied: never sent unseen.
        expect(toesToBar.scaled).toEqual({ name: 'Hanging knee raises' });
        expect(muscleUps).not.toHaveProperty('scaled');
      });

      it('goes back to « Le même » once the unit of the exercise refuses the one chosen', async () => {
        await forTime('Row');
        addScaled('Row');
        fireEvent.change(scaledExercise('Row'), { target: { value: 'code:run' } });
        expect(scaledExercise('Row')).toHaveDisplayValue('Run');
        // Run takes meters only.
        fireEvent.change(screen.getByRole('combobox', { name: 'Unité, Row' }), {
          target: { value: 'calories' },
        });
        expect(scaledExercise('Row')).toHaveDisplayValue('Le même');
      });

      it('makes an exercise created from the box its exercise at once', async () => {
        await forTime('Toes-to-bar');
        addScaled('Toes-to-bar');
        fireEvent.change(scaledExercise('Toes-to-bar'), { target: { value: 'create' } });
        const sheet = within(await screen.findByRole('dialog', { name: 'Créer un exercice' }));
        expect(sheet.queryByRole('button', { name: /La liste/ })).toBeNull();
        fireEvent.change(sheet.getByRole('textbox', { name: "Nom de l'exercice" }), {
          target: { value: 'Knee raises' },
        });
        fireEvent.click(sheet.getByRole('button', { name: "Créer l'exercice" }));
        await waitFor(() =>
          expect(scaledExercise('Toes-to-bar')).toHaveDisplayValue('Knee raises'),
        );
      });

      it('sends no load typed before an exercise without one is created', async () => {
        const sent = await forTime('Back squats');
        type('Reps, hommes, Back squats', '100');
        addScaled('Back squats');
        type('Charge en Scaled, hommes, Back squats', '95');
        fireEvent.change(scaledExercise('Back squats'), { target: { value: 'create' } });
        const sheet = within(await screen.findByRole('dialog', { name: 'Créer un exercice' }));
        fireEvent.change(sheet.getByRole('textbox', { name: "Nom de l'exercice" }), {
          target: { value: 'Air squats' },
        });
        fireEvent.click(sheet.getByRole('button', { name: "Créer l'exercice" }));
        await waitFor(() => expect(scaledExercise('Back squats')).toHaveDisplayValue('Air squats'));
        expect(
          screen.queryByRole('textbox', { name: 'Charge en Scaled, hommes, Back squats' }),
        ).toBeNull();
        publish();
        await waitFor(() => expect(sent).toHaveBeenCalled());
        expect(sent.mock.lastCall?.[0].parts[0].exercises[0].scaled).toEqual({
          name: 'Air squats',
        });
      });

      it('removes the box by its cross, and in a Max', async () => {
        await forTime('Back squats');
        addScaled('Back squats');
        expect(scaledExercise('Back squats')).toHaveFocus();
        fireEvent.click(
          screen.getByRole('button', { name: 'Retirer la version assouplie de Back squats' }),
        );
        expect(screen.queryByRole('combobox', { name: /Exercice en Scaled/ })).toBeNull();
        expect(
          screen.getByRole('button', {
            name: /Ajouter une version assouplie \(Scaled\) de Back squats/,
          }),
        ).toHaveFocus();
        addScaled('Back squats');
        fireEvent.click(screen.getByRole('radio', { name: 'Max' }));
        expect(screen.queryByRole('combobox', { name: /Exercice en Scaled/ })).toBeNull();
        expect(screen.queryByRole('button', { name: /Ajouter une version assouplie/ })).toBeNull();
      });
    });

    it('publishes 12/10 cal Air bike and 100 Back squats, as the preview shows them', async () => {
      const sent = await forTime('Air bike', 'Back squats');
      type('Calories, hommes, Air bike', '12');
      type('Calories, femmes, Air bike', '10');
      type('Reps, hommes, Back squats', '100');
      expect(screen.getByRole('textbox', { name: 'Reps, femmes, Back squats' })).toHaveAttribute(
        'placeholder',
        'idem',
      );
      const preview = within(screen.getByRole('region', { name: 'Aperçu dans le programme' }));
      // Read "12/10 cal" then, to a screen reader, "hommes 12, femmes 10 cal".
      const [bike, squats] = preview.getAllByRole('listitem');
      expect(bike).toHaveTextContent(/^12\/10.cal.*Air bike$/);
      expect(squats).toHaveTextContent(/^100.Back squats$/);
      publish();
      await waitFor(() => expect(sent).toHaveBeenCalled());
      expect(sent).toHaveBeenCalledWith(
        expect.objectContaining({
          parts: [
            {
              exercises: [
                { code: 'air_bike', unit: 'calories', quantity: { men: 12, women: 10 } },
                { code: 'back_squat', unit: 'reps', quantity: { men: 100 } },
              ],
            },
          ],
        }),
      );
    });

    it('asks a For Time for each quantity, the first refused focused', async () => {
      const sent = await forTime('Back squats', 'Row');
      type('Reps, hommes, Back squats', '100');
      type('Distance, femmes, Row', '0');
      publish();
      const men = screen.getByRole('textbox', { name: 'Distance, hommes, Row' });
      await waitFor(() => expect(men).toHaveFocus());
      expect(men).toHaveAccessibleDescription('Indique une distance de 1 à 100\u00a0000\u00a0m.');
      expect(screen.getByRole('textbox', { name: 'Distance, femmes, Row' })).toBeInvalid();
      expect(sent).not.toHaveBeenCalled();
    });

    it('asks the load and the height of the exercises that take them (SC-WEB-459)', async () => {
      const sent = await forTime('Thrusters', 'Box jumps');
      type('Reps, hommes, Thrusters', '21');
      type('Reps, hommes, Box jumps', '15');
      expect(screen.queryByRole('textbox', { name: 'Hauteur, hommes, Thrusters' })).toBeNull();
      expect(screen.queryByRole('textbox', { name: 'Charge, hommes, Box jumps' })).toBeNull();
      type('Charge, hommes, Thrusters', '135');
      type('Charge, femmes, Thrusters', '95');
      type('Hauteur, hommes, Box jumps', '30');
      type('Hauteur, femmes, Box jumps', '24');
      expect(screen.getByRole('combobox', { name: 'Unité de la hauteur, Box jumps' })).toHaveValue(
        'in',
      );
      const preview = within(screen.getByRole('region', { name: 'Aperçu dans le programme' }));
      expect(preview.getByText(/135\/95.lbs/)).toBeInTheDocument();
      expect(preview.getByText(/30\/24.in/)).toBeInTheDocument();
      // Another unit keeps the numbers typed, unconverted.
      const loadUnit = screen.getByRole('combobox', { name: 'Unité de la charge, Thrusters' });
      expect(loadUnit).toHaveValue('lbs');
      fireEvent.change(loadUnit, { target: { value: 'kg' } });
      expect(screen.getByRole('textbox', { name: 'Charge, hommes, Thrusters' })).toHaveValue('135');
      publish();
      await waitFor(() => expect(sent).toHaveBeenCalled());
      expect(sent.mock.lastCall?.[0]).toMatchObject({
        parts: [
          {
            exercises: [
              { code: 'thruster', load: { men: 135, women: 95, unit: 'kg' } },
              { code: 'box_jump', height: { men: 30, women: 24, unit: 'in' } },
            ],
          },
        ],
      });
    });

    it('asks a Max for no load, its result being one (SC-WEB-459)', async () => {
      await forTime('Thrusters');
      expect(screen.getByRole('textbox', { name: 'Charge, hommes, Thrusters' })).toBeVisible();
      fireEvent.click(screen.getByRole('radio', { name: 'Max' }));
      expect(screen.queryByRole('textbox', { name: 'Charge, hommes, Thrusters' })).toBeNull();
    });

    it('takes 22,5 and 22.5 but refuses 22,3 under its line (SC-WEB-459)', async () => {
      const sent = await forTime('Back squats');
      type('Reps, hommes, Back squats', '10');
      type('Charge, hommes, Back squats', '22,3');
      type('Charge, femmes, Back squats', '22.5');
      publish();
      const men = screen.getByRole('textbox', { name: 'Charge, hommes, Back squats' });
      await waitFor(() => expect(men).toHaveFocus());
      expect(men).toHaveAccessibleDescription(/^Indique une charge de 0,5 à 1.000, au 0,5 près\.$/);
      type('Charge, hommes, Back squats', '22,5');
      publish();
      await waitFor(() => expect(sent).toHaveBeenCalled());
      expect(sent.mock.lastCall?.[0]).toMatchObject({
        parts: [{ exercises: [{ load: { men: 22.5, women: 22.5, unit: 'lbs' } }] }],
      });
    });

    it('offers the units of the exercise only when it has several', async () => {
      const sent = await forTime('Row', 'Back squats');
      expect(screen.queryByRole('combobox', { name: 'Unité, Back squats' })).toBeNull();
      fireEvent.change(screen.getByRole('combobox', { name: 'Unité, Row' }), {
        target: { value: 'calories' },
      });
      type('Calories, hommes, Row', '20');
      type('Reps, hommes, Back squats', '5');
      publish();
      await waitFor(() => expect(sent).toHaveBeenCalled());
      expect(sent.mock.lastCall?.[0]).toMatchObject({
        parts: [{ exercises: [{ code: 'row', unit: 'calories', quantity: { men: 20 } }, {}] }],
      });
    });
  });

  describe('publishing', () => {
    const detail = { current_week: 1, status: 'ongoing' } as const;
    // 21 Thrusters, the one exercise a WOD needs (Q-AB).
    const thrusters = { code: 'thruster', unit: 'reps', quantity: { men: 21 } };
    const wod = { day: '2026-12-06', parts: [{ exercises: [thrusters] }] };
    const published = { format: 'for_time', ...wod };

    // The requests sent, each answered by `answer`.
    function onPublish(answer: () => Response | Promise<Response>) {
      const sent = vi.fn();
      server.use(
        http.post('*/api/v1/challenges/:challengeId/wods', async ({ request }) => {
          sent(await request.json());
          return answer();
        }),
      );
      return sent;
    }
    // Adds 21 Thrusters.
    async function addThrusters() {
      fireEvent.click(screen.getByRole('button', { name: '+ Ajouter un exercice' }));
      fireEvent.click(await screen.findByRole('checkbox', { name: 'Thrusters' }));
      fireEvent.click(screen.getByRole('button', { name: "Ajouter l'exercice" }));
      fireEvent.change(screen.getByRole('textbox', { name: 'Reps, hommes, Thrusters' }), {
        target: { value: '21' },
      });
    }
    // A For Time, unless another format is given ('' for none), of 21
    // Thrusters but a Max, its exercise chosen apart (chooseMax).
    async function fill(day: string, format = 'For Time') {
      fireEvent.change(await screen.findByLabelText('Jour'), { target: { value: day } });
      if (format) fireEvent.click(screen.getByRole('radio', { name: format }));
      if (format !== 'Max') await addThrusters();
    }
    const publish = () => fireEvent.click(screen.getByRole('button', { name: 'Publier le WOD' }));

    it('sends the WOD once, then opens the reloaded program', async () => {
      const saved = { ...published, title: 'Fran', id: 'w1' };
      // The last day left: once published, the page never says so before leaving.
      vi.setSystemTime(new Date('2026-12-06T15:00:00Z'));
      const shown: (string | null)[] = [];
      const observer = new MutationObserver(() => shown.push(document.body.textContent));
      observer.observe(document.body, { childList: true, subtree: true });
      open(detail);
      let respond = () => {};
      const answered = new Promise<void>((resolve) => (respond = resolve));
      const sent = onPublish(async () => {
        await answered;
        const list = () => HttpResponse.json({ wods: [saved] });
        server.use(http.get('*/api/v1/challenges/:challengeId/wods', list));
        return HttpResponse.json(saved, { status: 201 });
      });
      await fill(wod.day);
      // The cross of a phone and the link of the web.
      const cancels = screen.getAllByRole('link', { name: 'Annuler' });
      expect(cancels.map((link) => link.getAttribute('href'))).toEqual([programPath, programPath]);
      publish();
      expect(await screen.findByRole('button', { name: 'Publication…' })).toBeDisabled();
      respond();
      const program = await screen.findByRole('region', { name: 'Programme · Semaine 1' });
      expect(await within(program).findByText('Fran')).toBeInTheDocument();
      expect(sent.mock.calls).toEqual([[published]]);
      observer.disconnect();
      expect(shown.join()).not.toContain('Plus aucun jour');
    });

    it('opens the program at the week of the WOD, not the current one', async () => {
      const next = {
        number: 2,
        starts_at: '2026-12-07T05:00:00Z',
        ends_at: '2026-12-14T05:00:00Z',
        locks_at: '2026-12-14T12:00:00Z',
      };
      open({ ...detail, weeks: [...challenge.weeks, next] });
      onPublish(() => HttpResponse.json({}, { status: 201 }));
      // Monday, the first day of the week 2 in Montréal.
      await fill('2026-12-07');
      publish();
      const name = 'Programme · Semaine 2';
      expect(await screen.findByRole('region', { name })).toBeInTheDocument();
    });

    it('sends nothing without an exercise, asked under the exercises, the focus on « Ajouter »', async () => {
      const sent = onPublish(() => HttpResponse.json({}, { status: 201 }));
      open(detail);
      fireEvent.change(await screen.findByLabelText('Jour'), { target: { value: wod.day } });
      fireEvent.click(screen.getByRole('radio', { name: 'For Time' }));
      publish();
      const exercises = screen.getByRole('group', { name: 'Exercices' });
      await waitFor(() => expect(exercises).toHaveAccessibleDescription(required));
      // Right after the error, not with it.
      await waitFor(() =>
        expect(screen.getByRole('button', { name: '+ Ajouter un exercice' })).toHaveFocus(),
      );
      expect(screen.getByRole('textbox', { name: 'Nom du WOD (facultatif)' })).not.toHaveAttribute(
        'aria-invalid',
      );
      expect(sent).not.toHaveBeenCalled();
      // An exercise added after the error: published, unnamed.
      await addThrusters();
      await waitFor(() => expect(exercises).not.toHaveAccessibleDescription(required));
      publish();
      await waitFor(() => expect(sent.mock.calls).toEqual([[published]]));
    });

    it('sends a WOD of exercises alone, unnamed', async () => {
      const sent = onPublish(() => HttpResponse.json({}, { status: 500 }));
      open(detail);
      await fill(wod.day);
      publish();
      await waitFor(() => expect(sent).toHaveBeenCalledTimes(1));
      const body = sent.mock.lastCall?.[0];
      expect(body).toEqual({
        format: 'for_time',
        day: '2026-12-06',
        parts: [{ exercises: [{ code: 'thruster', unit: 'reps', quantity: { men: 21 } }] }],
      });
      expect(body).not.toHaveProperty('title');
    });

    it('sends the name once written, trimmed', async () => {
      const sent = onPublish(() => HttpResponse.json({}, { status: 201 }));
      open(detail);
      await fill(wod.day);
      const name = screen.getByRole('textbox', { name: 'Nom du WOD (facultatif)' });
      fireEvent.change(name, { target: { value: ' Fran ' } });
      publish();
      await waitFor(() => expect(sent.mock.calls).toEqual([[{ ...published, title: 'Fran' }]]));
    });

    it('publishes the WOD with its coach note trimmed, without a kind', async () => {
      const sent = onPublish(() => HttpResponse.json({}, { status: 500 }));
      open(detail);
      await fill(wod.day);
      fireEvent.change(screen.getByRole('textbox', { name: 'Note du coach (facultatif)' }), {
        target: { value: ' Charge\nlourde ' },
      });
      publish();
      const noted = { ...published, coach_note: 'Charge\nlourde' };
      await waitFor(() => expect(sent.mock.calls).toEqual([[noted]]));
    });

    it('asks for the unit of a Max, without Rx', async () => {
      const sent = onPublish(() => HttpResponse.json({}, { status: 500 }));
      open(detail);
      await fill(wod.day, 'Max');
      expect(screen.getByRole('group', { name: 'Type du WOD' })).not.toHaveAccessibleDescription(
        /Rx/,
      );
      publish();
      const unit = await screen.findByRole('group', { name: 'Résultat en' });
      await waitFor(() => expect(unit).toHaveAccessibleDescription("Choisis l'unité du Max."));
      expect(sent).not.toHaveBeenCalled();
    });

    it.each(['kg', 'lbs', 'cm'])('publishes a Max in %s', async (unit) => {
      const sent = onPublish(() => HttpResponse.json({}, { status: 500 }));
      open(detail);
      await fill(wod.day, 'Max');
      await chooseMax('Bar muscle-ups');
      fireEvent.click(screen.getByRole('radio', { name: unit }));
      publish();
      const parts = [{ exercises: [{ code: 'bar_muscle_up', unit: 'reps' }] }];
      await waitFor(() =>
        expect(sent.mock.calls).toEqual([[{ ...wod, format: 'max', max_unit: unit, parts }]]),
      );
    });

    // A Max's one exercise, chosen in the sheet (a radio each).
    async function chooseMax(name: string) {
      fireEvent.click(screen.getByRole('button', { name: "Choisir l'exercice" }));
      fireEvent.click(await screen.findByRole('radio', { name }));
      fireEvent.click(screen.getByRole('button', { name: "Ajouter l'exercice" }));
      await waitFor(() =>
        expect(screen.queryByRole('button', { name: "Choisir l'exercice" })).toBeNull(),
      );
    }
    const units = () =>
      within(screen.getByRole('group', { name: 'Résultat en' }))
        .getAllByRole('radio')
        .map((radio) => radio.getAttribute('value'));

    it('publishes the Max examples: an exercise, its sets, reps and start (SC-WEB-464)', async () => {
      const sent = onPublish(() => HttpResponse.json({}, { status: 500 }));
      open(detail);
      await fill(wod.day, 'Max');
      expect(screen.getByRole('group', { name: 'Exercice' })).toHaveAccessibleDescription(
        'Un seul pour un Max. Sa charge ou sa hauteur est le résultat que chacun saisit.',
      );
      expect(screen.getByRole('textbox', { name: /^Reps/ })).toBeDisabled();
      // Box jump · hauteur max, in inches, 10 min.
      expect(screen.getByRole('textbox', { name: /^Reps/ })).toHaveAccessibleDescription(
        "Après le choix de l'exercice.",
      );
      await chooseMax('Box jumps');
      await waitFor(() =>
        expect(
          screen.getByRole('button', { name: "Retirer l'exercice 1, Box jumps" }),
        ).toHaveFocus(),
      );
      expect(units()).toEqual(['in', 'cm']);
      fireEvent.click(screen.getByRole('radio', { name: 'in' }));
      const given = within(screen.getByRole('group', { name: 'Temps imparti (facultatif)' }));
      fireEvent.change(given.getByRole('textbox', { name: 'Minutes' }), {
        target: { value: '10' },
      });
      publish();
      const exercise = { code: 'box_jump', unit: 'reps' };
      await waitFor(() =>
        expect(sent).toHaveBeenLastCalledWith({
          ...wod,
          format: 'max',
          max_unit: 'in',
          duration_seconds: 600,
          parts: [{ exercises: [exercise] }],
        }),
      );
      fireEvent.change(given.getByRole('textbox', { name: 'Minutes' }), { target: { value: '' } });

      // Deadlift 5 × 3, a start every 2 min from 2 sets.
      fireEvent.click(screen.getByRole('button', { name: "Retirer l'exercice 1, Box jumps" }));
      await waitFor(() =>
        expect(screen.getByRole('button', { name: "Choisir l'exercice" })).toHaveFocus(),
      );
      await chooseMax('Deadlifts');
      fireEvent.click(screen.getByRole('radio', { name: 'lbs' }));
      const sets = screen.getByRole('textbox', { name: 'Séries' });
      expect(sets).toHaveValue('1');
      expect(screen.queryByRole('group', { name: /Départ toutes les/ })).toBeNull();
      fireEvent.change(sets, { target: { value: '5' } });
      fireEvent.change(screen.getByRole('textbox', { name: /^Reps/ }), { target: { value: '3' } });
      const start = within(screen.getByRole('group', { name: 'Départ toutes les (facultatif)' }));
      fireEvent.change(start.getByRole('textbox', { name: 'Minutes' }), {
        target: { value: '2' },
      });
      publish();
      const deadlift = { code: 'deadlift', unit: 'reps', quantity: { men: 3 } };
      await waitFor(() =>
        expect(sent).toHaveBeenLastCalledWith({
          ...wod,
          format: 'max',
          max_unit: 'lbs',
          parts: [{ rounds: 5, exercises: [deadlift] }],
          start_interval_seconds: 120,
        }),
      );

      // Shoulder press 4 × 8, no start: none sent below 2 sets, refused out of its bounds.
      fireEvent.change(start.getByRole('textbox', { name: 'Minutes' }), {
        target: { value: '' },
      });
      fireEvent.change(start.getByRole('textbox', { name: 'Secondes' }), {
        target: { value: '5' },
      });
      publish();
      await waitFor(() =>
        expect(
          screen.getByRole('group', { name: 'Départ toutes les (facultatif)' }),
        ).toHaveAccessibleDescription(/^Indique un départ de 10.s à 1.h/),
      );
      fireEvent.change(sets, { target: { value: '4' } });
      fireEvent.change(screen.getByRole('textbox', { name: /^Reps/ }), { target: { value: '8' } });
      fireEvent.change(start.getByRole('textbox', { name: 'Secondes' }), {
        target: { value: '' },
      });
      fireEvent.click(screen.getByRole('button', { name: "Retirer l'exercice 1, Deadlifts" }));
      await chooseMax('Shoulder press');
      fireEvent.change(screen.getByRole('textbox', { name: /^Reps/ }), { target: { value: '8' } });
      fireEvent.click(screen.getByRole('radio', { name: 'lbs' }));
      publish();
      await waitFor(() =>
        expect(sent).toHaveBeenLastCalledWith({
          ...wod,
          format: 'max',
          max_unit: 'lbs',
          parts: [
            {
              rounds: 4,
              exercises: [{ code: 'shoulder_press', unit: 'reps', quantity: { men: 8 } }],
            },
          ],
        }),
      );
    });

    it('offers the four units without exercise or for one with neither load nor height', async () => {
      open(detail);
      await fill(wod.day, 'Max');
      expect(units()).toEqual(['lbs', 'kg', 'in', 'cm']);
      await chooseMax('Bar muscle-ups');
      expect(units()).toEqual(['lbs', 'kg', 'in', 'cm']);
    });

    it('refuses a Max of several exercises, the focus on the first to remove', async () => {
      const sent = onPublish(() => HttpResponse.json({}, { status: 500 }));
      open(detail);
      // Thrusters, then Row.
      await fill(wod.day, 'Tabata');
      fireEvent.click(screen.getByRole('button', { name: '+ Ajouter un exercice' }));
      fireEvent.click(await screen.findByRole('checkbox', { name: 'Row' }));
      fireEvent.click(screen.getByRole('button', { name: "Ajouter l'exercice" }));
      fireEvent.click(screen.getByRole('radio', { name: 'Max' }));
      fireEvent.click(screen.getByRole('radio', { name: 'lbs' }));
      publish();
      const exercise = await screen.findByRole('group', { name: 'Exercice' });
      await waitFor(() => expect(exercise).toHaveAccessibleDescription(/retire les autres\.$/));
      expect(screen.getByRole('button', { name: "Retirer l'exercice 1, Thrusters" })).toHaveFocus();
      expect(sent).not.toHaveBeenCalled();
    });

    it('drops a unit the exercise chosen next does not offer', async () => {
      const sent = onPublish(() => HttpResponse.json({}, { status: 500 }));
      open(detail);
      await fill(wod.day, 'Max');
      await chooseMax('Box jumps');
      fireEvent.click(screen.getByRole('radio', { name: 'cm' }));
      fireEvent.click(screen.getByRole('button', { name: "Retirer l'exercice 1, Box jumps" }));
      // Without an exercise, every unit: the one chosen stays.
      expect(screen.getByRole('radio', { name: 'cm' })).toBeChecked();
      await chooseMax('Deadlifts');
      expect(units()).toEqual(['lbs', 'kg']);
      expect(screen.queryByRole('radio', { checked: true, name: /^(lbs|kg)$/ })).toBeNull();
      publish();
      const unit = await screen.findByRole('group', { name: 'Résultat en' });
      await waitFor(() => expect(unit).toHaveAccessibleDescription("Choisis l'unité du Max."));
      expect(sent).not.toHaveBeenCalled();
    });

    it('publishes a Max with its optional time given, refused out of its bounds', async () => {
      const sent = onPublish(() => HttpResponse.json({}, { status: 500 }));
      open(detail);
      await fill(wod.day, 'Max');
      await chooseMax('Bar muscle-ups');
      fireEvent.click(screen.getByRole('radio', { name: 'cm' }));
      const group = screen.getByRole('group', { name: 'Temps imparti (facultatif)' });
      expect(group).toHaveAccessibleDescription(
        "Le temps donné pour atteindre son max. Il s'affiche avec le WOD et ne change pas le classement.",
      );
      const given = within(group);
      const minutes = given.getByRole('textbox', { name: 'Minutes' });
      fireEvent.change(given.getByRole('textbox', { name: 'Secondes' }), {
        target: { value: '59' },
      });
      publish();
      await waitFor(() => expect(minutes).toHaveFocus());
      expect(group).toHaveAccessibleDescription(
        /Indique un temps imparti de 1.min à 4.h, .*vide\.$/,
      );
      expect(sent).not.toHaveBeenCalled();
      fireEvent.change(minutes, { target: { value: '10' } });
      fireEvent.change(given.getByRole('textbox', { name: 'Secondes' }), {
        target: { value: '' },
      });
      // The card names it with its time and unit.
      const preview = screen.getByRole('region', { name: 'Aperçu dans le programme' });
      expect(await within(preview).findByText(/^Max 10.min · cm$/)).toBeInTheDocument();
      publish();
      const max = {
        ...wod,
        format: 'max',
        max_unit: 'cm',
        duration_seconds: 600,
        parts: [{ exercises: [{ code: 'bar_muscle_up', unit: 'reps' }] }],
      };
      await waitFor(() => expect(sent.mock.calls).toEqual([[max]]));
    });

    it('sends an AMRAP with its time given', async () => {
      const sent = onPublish(() => HttpResponse.json({}, { status: 500 }));
      open(detail);
      await fill(wod.day, 'AMRAP');
      const group = screen.getByRole('group', { name: 'Temps imparti' });
      const given = within(group);
      publish();
      await waitFor(() => expect(group).toHaveAccessibleDescription('Indique le temps imparti.'));
      expect(given.getByRole('textbox', { name: 'Minutes' })).toHaveFocus();
      expect(given.getByRole('textbox', { name: 'Secondes' })).toHaveAttribute('aria-invalid');
      expect(sent).not.toHaveBeenCalled();
      fireEvent.change(given.getByRole('textbox', { name: 'Minutes' }), {
        target: { value: '20' },
      });
      fireEvent.change(given.getByRole('textbox', { name: 'Secondes' }), {
        target: { value: '30' },
      });
      publish();
      const amrap = { ...wod, format: 'amrap', duration_seconds: 1230 };
      await waitFor(() => expect(sent.mock.calls).toEqual([[amrap]]));
    });

    it('sends a For Time with its time cap, its error on the minutes', async () => {
      const sent = onPublish(() => HttpResponse.json({}, { status: 500 }));
      open(detail);
      await fill(wod.day);
      const group = screen.getByRole('group', { name: 'Time cap (facultatif)' });
      const [minutes, seconds] = within(group).getAllByRole('textbox');
      if (!minutes || !seconds) throw new Error('No time cap');
      fireEvent.change(seconds, { target: { value: '75' } });
      publish();
      await waitFor(() => expect(minutes).toHaveFocus());
      expect(group).toHaveAccessibleDescription(/^Indique un time cap de 1.s à 4.h/);
      fireEvent.change(minutes, { target: { value: '12' } });
      fireEvent.change(seconds, { target: { value: '30' } });
      publish();
      const capped = { ...published, time_cap_seconds: 750 };
      await waitFor(() => expect(sent).toHaveBeenLastCalledWith(capped));
    });

    it('sends an EMOM with its variant, none chosen at first, and its duration', async () => {
      const sent = onPublish(() => HttpResponse.json({}, { status: 500 }));
      open(detail);
      await fill(wod.day, 'EMOM');
      const group = screen.getByRole('group', { name: 'Variante' });
      const variants = ['Max reps', 'Death by', 'Temps cumulé'].map((name) =>
        within(group).getByRole('radio', { name }),
      );
      expect(within(group).getAllByRole('radio')).toEqual(variants);
      variants.forEach((variant) => expect(variant).not.toBeChecked());
      expect(variants[1]).toHaveAccessibleDescription(
        /^Minute 1\u00a0: 1 rep, minute 2\u00a0: 2 reps/,
      );
      publish();
      await waitFor(() => expect(group).toHaveAccessibleDescription('Choisis la variante.'));
      expect(variants[0]).toHaveFocus();
      const duration = screen.getByRole('textbox', { name: 'Durée' });
      expect(duration).toHaveAccessibleDescription('Indique la durée.');
      fireEvent.click(within(group).getByRole('radio', { name: 'Death by' }));
      fireEvent.change(duration, { target: { value: '241' } });
      publish();
      await waitFor(() => expect(duration).toHaveFocus());
      expect(duration).toHaveAccessibleDescription(/^Indique une durée de 1 à 240 minutes/);
      fireEvent.change(duration, { target: { value: '20' } });
      publish();
      const emom = { ...wod, format: 'emom', variant: 'death_by', duration_seconds: 1200 };
      await waitFor(() => expect(sent.mock.calls).toEqual([[emom]]));
    });

    it('sends a Tabata with its variant, Total at first, and no duration', async () => {
      const sent = onPublish(() => HttpResponse.json({}, { status: 500 }));
      open(detail);
      await fill(wod.day, 'Tabata');
      const group = screen.getByRole('group', { name: 'Variante' });
      const variants = ['Total', 'Pire intervalle'].map((name) =>
        within(group).getByRole('radio', { name }),
      );
      expect(within(group).getAllByRole('radio')).toEqual(variants);
      expect(variants[0]).toBeChecked();
      expect(variants[1]).toHaveAccessibleDescription(/Saisis les reps de ta plus petite série/);
      expect(screen.queryByRole('textbox', { name: 'Durée' })).not.toBeInTheDocument();
      publish();
      await waitFor(() => expect(sent).toHaveBeenCalledTimes(1));
      fireEvent.click(variants[1] as HTMLElement);
      publish();
      const tabata = { ...wod, format: 'tabata' };
      await waitFor(() =>
        expect(sent.mock.calls).toEqual([
          [{ ...tabata, variant: 'total' }],
          [{ ...tabata, variant: 'lowest_interval' }],
        ]),
      );
    });

    it('sends nothing without a format, nor for a day now past', async () => {
      const sent = onPublish(() => HttpResponse.json({}, { status: 201 }));
      open(detail);
      await fill('2026-12-02', '');
      publish();
      expect(await screen.findByText('Choisis le type du WOD.')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('radio', { name: 'Tabata' }));
      vi.setSystemTime(new Date('2026-12-03T05:00:00Z'));
      publish();
      expect(await screen.findByText(/^Choisis un jour,/)).toBeInTheDocument();
      expect(sent).not.toHaveBeenCalled();
    });

    it('says why the server refuses, the entry kept', async () => {
      const error = { code: 'forbidden', message: '' };
      onPublish(() => HttpResponse.json({ error }, { status: 403 }));
      open(detail);
      await fill(wod.day);
      publish();
      expect(await screen.findByRole('alert')).toHaveTextContent("Tu n'as pas accès à cette page.");
      expect(screen.getByRole('textbox', { name: 'Reps, hommes, Thrusters' })).toHaveValue('21');
      expect(screen.getByRole('button', { name: 'Publier le WOD' })).toBeEnabled();
    });
  });

  describe('refused', () => {
    // Fills and sends a WOD for `day`, refused with `code`.
    async function refuse(
      day: string,
      status: number,
      code: string,
      fields?: string,
      format = 'For Time',
      settle = () => {},
    ) {
      const error = { code, message: '', params: { fields } };
      server.use(
        http.post('*/api/v1/challenges/:challengeId/wods', () =>
          HttpResponse.json({ error }, { status }),
        ),
      );
      fireEvent.change(await screen.findByLabelText(/^(Jour|Day)$/), { target: { value: day } });
      for (const field of screen.getAllByRole('textbox')) {
        fireEvent.change(field, { target: { value: 'Fran' } });
      }
      fireEvent.click(screen.getByRole('radio', { name: format }));
      settle();
      // 21 Thrusters, the exercise a WOD needs (Q-AB).
      fireEvent.click(
        screen.getByRole('button', { name: /^\+ (Ajouter un exercice|Add an exercise)$/ }),
      );
      fireEvent.click(await screen.findByRole('checkbox', { name: 'Thrusters' }));
      fireEvent.click(
        screen.getByRole('button', { name: /^(Ajouter l'exercice|Add the exercise)$/ }),
      );
      fireEvent.change(screen.getByRole('textbox', { name: /^Reps, (hommes|men), Thrusters$/ }), {
        target: { value: '21' },
      });
      fireEvent.click(screen.getByRole('button', { name: /^(Publier le|Publish the) WOD$/ }));
    }

    it('shows the fields refused by the server, the first one focused', async () => {
      open({});
      await refuse('2026-12-04', 400, 'validation_failed', 'coach_note,format');
      const formats = screen.getByRole('group', { name: 'Type du WOD' });
      const invalid = 'Valeur refusée. Vérifie-la, puis réessaie.';
      await waitFor(() =>
        expect(formats).toHaveAccessibleDescription(`Rx passe toujours devant Scaled. ${invalid}`),
      );
      // The format comes first on the screen.
      expect(within(formats).getByRole('radio', { name: 'AMRAP' })).toHaveFocus();
      const note = screen.getByRole('textbox', { name: 'Note du coach (facultatif)' });
      expect(note).toHaveAccessibleDescription(invalid);
      const name = screen.getByRole('textbox', { name: 'Nom du WOD (facultatif)' });
      expect(name).not.toHaveAttribute('aria-invalid');
      expect(screen.getByText(/^Certaines informations sont invalides/)).toBeInTheDocument();
    });

    it('shows a time given refused by the server under it, in English too', async () => {
      server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language: 'en' })));
      open({});
      await refuse('2026-12-04', 400, 'validation_failed', 'duration_seconds', 'AMRAP', () =>
        fireEvent.change(screen.getByRole('textbox', { name: 'Minutes' }), {
          target: { value: '20' },
        }),
      );
      const given = screen.getByRole('group', { name: 'Time given' });
      const invalid = 'Value refused. Check it, then try again.';
      await waitFor(() => expect(given).toHaveAccessibleDescription(invalid));
      expect(within(given).getByRole('textbox', { name: 'Minutes' })).toHaveFocus();
    });

    it('shows a time cap refused by the server under it', async () => {
      open({});
      await refuse('2026-12-04', 400, 'validation_failed', 'time_cap_seconds', 'For Time', () =>
        fireEvent.change(screen.getByRole('textbox', { name: 'Minutes' }), {
          target: { value: '20' },
        }),
      );
      const cap = screen.getByRole('group', { name: 'Time cap (facultatif)' });
      const invalid = 'Valeur refusée. Vérifie-la, puis réessaie.';
      await waitFor(() => expect(cap).toHaveAccessibleDescription(invalid));
      expect(within(cap).getByRole('textbox', { name: 'Minutes' })).toHaveFocus();
    });

    // An EMOM's settings, once chosen.
    function settleEmom() {
      fireEvent.click(screen.getByRole('radio', { name: 'Max reps' }));
      fireEvent.change(screen.getByRole('textbox', { name: 'Durée' }), { target: { value: '20' } });
    }

    it('shows a variant refused by the server under it', async () => {
      open({});
      await refuse('2026-12-04', 400, 'validation_failed', 'variant', 'EMOM', settleEmom);
      const variants = screen.getByRole('group', { name: 'Variante' });
      const invalid = 'Valeur refusée. Vérifie-la, puis réessaie.';
      await waitFor(() => expect(variants).toHaveAccessibleDescription(invalid));
      expect(within(variants).getByRole('radio', { name: 'Max reps' })).toHaveFocus();
    });

    it("shows a Tabata's variant refused by the server under it", async () => {
      open({});
      await refuse('2026-12-04', 400, 'validation_failed', 'variant', 'Tabata');
      const variants = screen.getByRole('group', { name: 'Variante' });
      const invalid = 'Valeur refusée. Vérifie-la, puis réessaie.';
      await waitFor(() => expect(variants).toHaveAccessibleDescription(invalid));
      expect(within(variants).getByRole('radio', { name: 'Total' })).toHaveFocus();
    });

    it('shows the duration of an EMOM refused by the server under it', async () => {
      open({});
      await refuse('2026-12-04', 400, 'validation_failed', 'duration_seconds', 'EMOM', settleEmom);
      const duration = screen.getByRole('textbox', { name: 'Durée' });
      const invalid = 'Valeur refusée. Vérifie-la, puis réessaie.';
      await waitFor(() => expect(duration).toHaveAccessibleDescription(invalid));
      expect(duration).toHaveFocus();
    });

    it('shows a name refused by the server under it', async () => {
      open({});
      await refuse('2026-12-04', 400, 'validation_failed', 'title');
      const name = screen.getByRole('textbox', { name: 'Nom du WOD (facultatif)' });
      const invalid = 'Valeur refusée. Vérifie-la, puis réessaie.';
      await waitFor(() => expect(name).toHaveAccessibleDescription(`${hint} ${invalid}`));
      expect(name).toHaveFocus();
    });

    it('says above the button that a field it does not show is refused', async () => {
      open({});
      await refuse('2026-12-04', 400, 'validation_failed', 'max_unit');
      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(/^Certaines informations sont invalides/);
    });

    it('says in English too that the week of the day is over', async () => {
      server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language: 'en' })));
      open({});
      await refuse('2026-12-04', 422, 'week_locked');
      const over = /The week of this day is over\./;
      await waitFor(() => expect(screen.getByLabelText('Day')).toHaveAccessibleDescription(over));
    });
  });

  describe('leaving', () => {
    const nameField = () => screen.findByRole('textbox', { name: /^(Nom du WOD|WOD name)/ });
    const write = async (value: string) =>
      fireEvent.change(await nameField(), { target: { value } });
    const path = () => opened.state.location.pathname;
    // Whether closing the tab gets the browser's own warning.
    const warnsOnClose = () =>
      !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));

    it.each(['Annuler', 'Hiver à la box'])(
      'asks first from « %s », the entry kept',
      async (name) => {
        open({});
        await write('Fran');
        fireEvent.change(screen.getByLabelText('Jour'), { target: { value: '2026-12-04' } });
        fireEvent.click(screen.getByRole('radio', { name: 'For Time' }));
        for (const link of screen.getAllByRole('link', { name })) {
          fireEvent.click(link);
          const dialog = await screen.findByRole('dialog', { name: /^Quitter la saisie du WOD/ });
          expect(dialog).toHaveAccessibleDescription(
            /^Ta saisie n'est pas enregistrée.: elle sera perdue/,
          );
          fireEvent.click(within(dialog).getByRole('button', { name: 'Continuer la saisie' }));
          await waitFor(() => expect(dialog).not.toBeVisible());
          expect(path()).toBe(`${programPath}/new`);
          expect(await nameField()).toHaveValue('Fran');
          expect(screen.getByLabelText('Jour')).toHaveValue('2026-12-04');
          expect(screen.getByRole('radio', { name: 'For Time' })).toBeChecked();
        }
      },
    );

    it('leaves once confirmed, in English too', async () => {
      server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language: 'en' })));
      open({});
      await write('Fran');
      fireEvent.click(screen.getByRole('link', { name: 'Hiver à la box' }));
      const dialog = await screen.findByRole('dialog', { name: 'Leave this WOD?' });
      expect(within(dialog).getByRole('button', { name: 'Keep editing' })).toHaveFocus();
      fireEvent.click(within(dialog).getByRole('button', { name: 'Leave' }));
      await waitFor(() => expect(path()).toBe(programPath));
    });

    it('asks first from the back button of the browser', async () => {
      open({});
      await nameField();
      // An entry of the history to go back to.
      await opened.navigate(programPath);
      await opened.navigate(`${programPath}/new`);
      await write('Fran');
      await opened.navigate(-1);
      expect(await screen.findByRole('dialog', { name: /^Quitter la saisie/ })).toBeVisible();
      expect(path()).toBe(`${programPath}/new`);
    });

    it('asks nothing once no day is left, the form gone', async () => {
      vi.setSystemTime(new Date('2026-12-06T15:00:00Z'));
      open({});
      await write('Fran');
      await waitFor(() => expect(warnsOnClose()).toBe(true));
      // Midnight passes in Montréal: the next render finds no day left.
      vi.setSystemTime(new Date('2026-12-07T05:00:00Z'));
      fireEvent.click(screen.getByRole('radio', { name: 'AMRAP' }));
      expect(await screen.findByText(/^Plus aucun jour/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('link', { name: 'Hiver à la box' }));
      await waitFor(() => expect(path()).toBe(programPath));
    });

    it('warns before the tab is closed with an entry', async () => {
      open({});
      await nameField();
      expect(warnsOnClose()).toBe(false);
      await write('Fran');
      await waitFor(() => expect(warnsOnClose()).toBe(true));
    });

    it('asks nothing without an entry', async () => {
      open({});
      await nameField();
      fireEvent.click(screen.getByRole('link', { name: 'Hiver à la box' }));
      await waitFor(() => expect(path()).toBe(programPath));
    });
  });

  it('asks again after an error', async () => {
    const list = open({}, refusal(500));
    fireEvent.click(await screen.findByRole('button', { name: 'Réessayer' }));
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull());
  });
});
