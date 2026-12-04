import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { ChallengeDetail } from '../../../api/hooks/useChallenges';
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
const FASTEST =
  "Le plus rapide gagne. Qui n'a pas fini au cap saisit ses reps et passe derrière ceux qui ont fini. Rx passe toujours devant Scaled.";
const title = () => screen.getByRole('heading', { level: 1 });
const refusal = (status: number) =>
  HttpResponse.json({ error: { code: 'not_found', message: '' } }, { status });

let opened: ReturnType<typeof createMemoryRouter>;
function open(detail: Partial<ChallengeDetail> | Response, ...answers: Response[]) {
  const list = vi.fn(() => answers.shift() ?? HttpResponse.json({ wods: [] }));
  server.use(
    http.get('*/api/v1/challenges/:challengeId', () =>
      detail instanceof Response ? detail : HttpResponse.json({ ...challenge, ...detail }),
    ),
    http.get('*/api/v1/challenges/:challengeId/wods', list),
  );
  const router = createMemoryRouter(routes, { initialEntries: [`${programPath}/new`] });
  render(
    <AppProviders auth={createFakeAuth({ isAuthenticated: true, user: { id: 'auth0|1' } })}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  opened = router;
  return list;
}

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
    expect(screen.queryByText(/Aucun jour libre/)).not.toBeInTheDocument();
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
    open({}, refusal(404));
    expect(await screen.findByText("Ce programme n'est pas disponible.")).toBeInTheDocument();
  });

  it('says when no day is free, in English too', async () => {
    server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language: 'en' })));
    vi.setSystemTime(new Date('2026-12-07T05:00:00Z'));
    open({});
    expect(await screen.findByText('No free day for a new WOD.')).toBeInTheDocument();
  });

  it('offers the free days from today on, in the time zone of the challenge', async () => {
    // December 3 in UTC, still the 2nd in Montréal.
    vi.setSystemTime(new Date('2026-12-03T03:00:00Z'));
    open({}, HttpResponse.json({ wods: [{ day: '2026-12-04' }] }));
    const day = await screen.findByLabelText('Jour');
    expect(day).toHaveValue('2026-12-02');
    const offered = within(day).getAllByRole<HTMLOptionElement>('option');
    expect(offered.map(({ value }) => value)).toEqual([
      '2026-12-02',
      '2026-12-03',
      '2026-12-05',
      '2026-12-06',
    ]);
    expect(day).toHaveAccessibleDescription(/Un seul WOD par jour/);
  });

  it('names the time zone of the challenge when the device is elsewhere', async () => {
    open({ timezone: 'Asia/Tokyo' });
    expect(await screen.findByLabelText('Jour')).toHaveAccessibleDescription(/Japon|Tokyo/);
  });

  it('checks each description once left', async () => {
    open({});
    for (const name of ['Description du WOD', 'Description de la partie']) {
      const field = await screen.findByRole('textbox', { name });
      fireEvent.blur(field);
      await waitFor(() => expect(field).toHaveAccessibleDescription('Écris une description.'));
      fireEvent.change(field, { target: { value: '21-15-9' } });
      await waitFor(() => expect(field).not.toHaveAttribute('aria-invalid'));
    }
  });

  it('keeps the chosen day listed once midnight has passed, as the value checked', async () => {
    open({});
    const day = await screen.findByLabelText('Jour');
    const offered = () =>
      within(day)
        .getAllByRole<HTMLOptionElement>('option')
        .map(({ value }) => value);
    expect(day).toHaveValue('2026-12-02');
    // December 3 in Montréal: the 2nd is no longer free.
    vi.setSystemTime(new Date('2026-12-03T05:00:00Z'));
    fireEvent.blur(day);
    const refused = "Choisis un jour libre, aujourd'hui ou plus tard.";
    expect(await screen.findByText(refused)).toBeInTheDocument();
    expect(day).toHaveValue('2026-12-02');
    expect(offered()[0]).toBe('2026-12-02');
    fireEvent.change(day, { target: { value: '2026-12-04' } });
    await waitFor(() => expect(screen.queryByText(refused)).not.toBeInTheDocument());
    expect(day).toHaveValue('2026-12-04');
    expect(offered()).toEqual(['2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
  });

  it('offers the score types, one to choose', async () => {
    open({});
    const types = within(await screen.findByRole('group', { name: 'Type de score' }));
    const names = [
      'Temps',
      'Rounds + reps',
      'Reps',
      'Calories',
      'Charge',
      'Hauteur ou distance · m',
    ];
    const radios = types.getAllByRole('radio');
    expect(radios).toHaveLength(names.length);
    radios.forEach((radio, index) => expect(radio).toHaveAccessibleName(names[index]));
    const time = types.getByRole('radio', { name: 'Temps' });
    fireEvent.blur(time);
    expect(await types.findByText('Choisis un type de score.')).toBeInTheDocument();
    fireEvent.click(time);
    expect(time).toBeChecked();
    await waitFor(() => expect(types.queryByRole('alert')).not.toBeInTheDocument());
  });

  it('says who wins with the chosen score type, the unit asked for a load only', async () => {
    open({});
    const part = within(await screen.findByRole('region', { name: 'Partie A' }));
    expect(part.queryByText(/gagne/)).not.toBeInTheDocument();
    for (const [type, wins] of [
      ['Temps', FASTEST],
      ['Rounds + reps', 'Le plus de rounds gagne, puis le plus de reps.'],
      ['Reps', 'Le plus de reps gagne.'],
      ['Calories', 'Le plus de calories gagne.'],
      ['Hauteur ou distance · m', 'La plus grande hauteur ou distance gagne.'],
      ['Charge', 'La plus lourde gagne.'],
    ] as const) {
      fireEvent.click(part.getByRole('radio', { name: type }));
      expect(await part.findByText(wins)).toBeInTheDocument();
      expect(part.getAllByText(/gagne/)).toHaveLength(1);
      expect(part.queryAllByRole('group', { name: 'Unité' })).toHaveLength(
        type === 'Charge' ? 1 : 0,
      );
      expect(part.queryAllByRole('group', { name: 'Time cap (facultatif)' })).toHaveLength(
        type === 'Temps' ? 1 : 0,
      );
    }
    for (const unit of ['kg', 'lb']) {
      expect(part.getByRole('radio', { name: unit })).not.toBeChecked();
    }
  });

  it('adds parts up to 10, the new one focused and announced', async () => {
    open({});
    const add = await screen.findByRole('button', { name: 'Ajouter une partie' });
    expect(screen.getByRole('heading', { name: 'Parties' })).toBeInTheDocument();
    expect(
      screen.getByText(/hommes, femmes et scratch : les 10 premiers de chacun/),
    ).toBeInTheDocument();
    fireEvent.click(add);
    const second = within(await screen.findByRole('region', { name: 'Partie B' }));
    expect(second.getByRole('textbox', { name: 'Description de la partie' })).toHaveFocus();
    expect(screen.getByText('Partie B ajoutée.')).toBeInTheDocument();
    // No part checked before its fields are left.
    await expect(screen.findAllByText('Écris une description.')).rejects.toThrow();
    for (let count = 3; count <= 10; count += 1) fireEvent.click(add);
    const last = within(await screen.findByRole('region', { name: 'Partie J' }));
    // On the tenth, though the button it came from is gone.
    expect(last.getByRole('textbox', { name: 'Description de la partie' })).toHaveFocus();
    expect(screen.getAllByRole('group', { name: 'Type de score' })).toHaveLength(10);
    expect(add).not.toBeInTheDocument();
    expect(screen.getByText('Un WOD a de 1 à 10 parties.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retirer la partie J' }));
    expect(await screen.findByRole('button', { name: 'Ajouter une partie' })).toBeInTheDocument();
    expect(screen.queryByText('Un WOD a de 1 à 10 parties.')).not.toBeInTheDocument();
  });

  it('checks a new part once its fields are left, every part once sent', async () => {
    open({});
    fireEvent.click(await screen.findByRole('button', { name: 'Ajouter une partie' }));
    const second = within(await screen.findByRole('region', { name: 'Partie B' }));
    fireEvent.blur(second.getByRole('textbox', { name: 'Description de la partie' }));
    expect(await second.findByText('Écris une description.')).toBeInTheDocument();
    expect(screen.getAllByText('Écris une description.')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Publier le WOD' }));
    // The description of the WOD, then that of each part.
    await waitFor(() => expect(screen.getAllByText('Écris une description.')).toHaveLength(3));
    expect(screen.getAllByText('Choisis un type de score.')).toHaveLength(2);
  });

  it('removes a part, the letters following, the card at its place focused and announced', async () => {
    open({});
    const add = await screen.findByRole('button', { name: 'Ajouter une partie' });
    // A WOD keeps one part at least.
    expect(screen.queryByRole('button', { name: /^Retirer/ })).not.toBeInTheDocument();
    fireEvent.click(add);
    fireEvent.click(add);
    const description = (letter: string) =>
      within(screen.getByRole('region', { name: `Partie ${letter}` })).getByRole('textbox', {
        name: 'Description de la partie',
      });
    ['A', 'B', 'C'].forEach((letter) =>
      fireEvent.change(description(letter), { target: { value: `Part ${letter}` } }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Retirer la partie B' }));
    await waitFor(() => expect(screen.getByRole('region', { name: 'Partie B' })).toHaveFocus());
    const announced = screen.getByText('Partie B retirée.');
    expect(screen.queryByRole('region', { name: 'Partie C' })).not.toBeInTheDocument();
    expect(description('A')).toHaveValue('Part A');
    expect(description('B')).toHaveValue('Part C');
    // The last one: the card before it.
    fireEvent.click(screen.getByRole('button', { name: 'Retirer la partie B' }));
    await waitFor(() => expect(screen.getByRole('region', { name: 'Partie A' })).toHaveFocus());
    // The same words, said again: a new node.
    expect(announced).not.toBeInTheDocument();
    expect(screen.getByText('Partie B retirée.')).toBeInTheDocument();
    expect(description('A')).toHaveValue('Part A');
    expect(screen.queryByRole('button', { name: /^Retirer/ })).not.toBeInTheDocument();
  });

  it('moves a part up and down, the letters following, the button kept focused and announced', async () => {
    open({});
    const add = await screen.findByRole('button', { name: 'Ajouter une partie' });
    expect(screen.queryByRole('button', { name: /^(Monter|Descendre)/ })).not.toBeInTheDocument();
    fireEvent.click(add);
    fireEvent.click(add);
    const part = (letter: string) =>
      within(screen.getByRole('region', { name: `Partie ${letter}` }));
    const description = (letter: string) =>
      part(letter).getByRole('textbox', { name: 'Description de la partie' });
    ['A', 'B', 'C'].forEach((letter) =>
      fireEvent.change(description(letter), { target: { value: `Part ${letter}` } }),
    );
    fireEvent.click(part('B').getByRole('radio', { name: 'Reps' }));
    const button = (name: string) => screen.getByRole('button', { name });
    // At its bound, the button stays, doing nothing.
    expect(button('Monter la partie A')).toHaveAttribute('aria-disabled', 'true');
    expect(button('Descendre la partie C')).toHaveAttribute('aria-disabled', 'true');
    expect(button('Descendre la partie A')).toHaveAttribute('aria-disabled', 'false');
    fireEvent.click(button('Monter la partie B'));
    await waitFor(() => expect(button('Monter la partie A')).toHaveFocus());
    expect(screen.getByText('Partie B devient la partie A.')).toBeInTheDocument();
    expect(['A', 'B', 'C'].map((letter) => description(letter))).toEqual(
      ['Part B', 'Part A', 'Part C'].map((value) => screen.getByDisplayValue(value)),
    );
    expect(part('A').getByRole('radio', { name: 'Reps' })).toBeChecked();
    expect(part('B').getByRole('radio', { name: 'Reps' })).not.toBeChecked();
    fireEvent.click(button('Monter la partie A'));
    expect(description('A')).toHaveValue('Part B');
    fireEvent.click(button('Descendre la partie B'));
    await waitFor(() => expect(button('Descendre la partie C')).toHaveFocus());
    expect(screen.getByText('Partie B devient la partie C.')).toBeInTheDocument();
    expect(description('B')).toHaveValue('Part C');
    expect(description('C')).toHaveValue('Part A');
  });

  it('refuses a name over 80 characters, an empty one accepted', async () => {
    open({});
    const name = await screen.findByRole('textbox', { name: 'Nom du WOD (facultatif)' });
    fireEvent.change(name, { target: { value: 'a'.repeat(81) } });
    fireEvent.blur(name);
    const length = 'Écris un nom de 80 caractères au plus, ou laisse-le vide.';
    await waitFor(() => expect(name).toHaveAccessibleDescription(length));
    fireEvent.change(name, { target: { value: '' } });
    await waitFor(() => expect(name).not.toHaveAttribute('aria-invalid'));
  });

  it('previews the WOD in the program while it is written', async () => {
    open({});
    const preview = within(await screen.findByRole('region', { name: 'Aperçu dans le programme' }));
    expect(preview.getByRole('heading', { name: 'mercredi 2 déc.' })).toBeInTheDocument();
    expect(preview.queryByRole('listitem')).not.toBeInTheDocument();
    const enterText = (name: string, value: string, scope = within(document.body)) =>
      fireEvent.change(scope.getByRole('textbox', { name }), { target: { value } });
    enterText('Nom du WOD (facultatif)', ' Hero ');
    enterText('Description du WOD', 'Pour le temps');
    const first = within(screen.getByRole('region', { name: 'Partie A' }));
    enterText('Description de la partie', '400 m run', first);
    fireEvent.click(first.getByRole('radio', { name: 'Temps' }));
    enterText('Minutes', '20', first);
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter une partie' }));
    const second = within(await screen.findByRole('region', { name: 'Partie B' }));
    fireEvent.click(second.getByRole('radio', { name: 'Charge' }));
    fireEvent.click(second.getByRole('radio', { name: 'kg' }));
    expect(await preview.findByText('Charge · kg')).toBeInTheDocument();
    expect(preview.getByText('Hero')).toBeInTheDocument();
    expect(preview.getByText('Pour le temps')).toBeInTheDocument();
    const [partA, partB] = preview.getAllByRole('listitem');
    expect(partA).toHaveTextContent('A400 m runTemps · cap 20 min');
    expect(partB).toHaveTextContent('BCharge · kg');
    // The cap goes with a time only.
    fireEvent.click(first.getByRole('radio', { name: 'Reps' }));
    expect(await preview.findByText('Reps')).toBeInTheDocument();
    expect(preview.queryByText(/cap/)).not.toBeInTheDocument();
    // A part shows once it has a description or a score type.
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter une partie' }));
    expect(await screen.findByRole('region', { name: 'Partie C' })).toBeInTheDocument();
    expect(preview.getAllByRole('listitem')).toHaveLength(2);
  });

  it('says what to know before publishing', async () => {
    const visible =
      "Les participants voient le WOD dès sa publication s'il est de la semaine en cours, sinon au début de sa semaine.";
    const locked = 'Après le premier score, une partie ne se modifie plus, sauf sa description.';
    open({});
    const tips = await screen.findByRole('region', { name: 'Bon à savoir' });
    expect(tips).toHaveTextContent(
      `${visible} ${locked} Écris les charges hommes et femmes dans la description, par exemple 315/205 lb.`,
    );
    // A phone has no side column: under the button.
    expect(screen.getByText(`${visible} ${locked}`)).toBeInTheDocument();
  });

  it('names its fields in English too', async () => {
    server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language: 'en' })));
    open({});
    expect(await screen.findByLabelText('Day')).toHaveAccessibleDescription(/one WOD per day/);
    expect(screen.getByRole('region', { name: 'Part A' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'WOD name (optional)' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Parts' })).toBeInTheDocument();
    expect(screen.getByText(/men, women and scratch: the top 10 of each/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add a part' }));
    expect(await screen.findByRole('region', { name: 'Part B' })).toBeInTheDocument();
    expect(screen.getByText('Part B added.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Move part A down' }));
    expect(await screen.findByText('Part A becomes part B.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Move part B down' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Remove part A' }));
    expect(await screen.findByText('Part A removed.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add a part' }));
    expect(screen.getAllByRole('group', { name: 'Score type' })).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Publish the WOD' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Preview in the program' })).toBeInTheDocument();
    expect(screen.getAllByText(/^Participants see the WOD as soon as it/)).toHaveLength(2);
  });

  describe('publishing', () => {
    const detail = { current_week: 1, status: 'ongoing' } as const;
    const wod = { day: '2026-12-06', description: 'Fran', parts: [{ description: '21-15-9' }] };
    const published = { ...wod, parts: [{ ...wod.parts[0], score_type: 'time' }] };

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
    async function fill(day: string) {
      fireEvent.change(await screen.findByLabelText('Jour'), { target: { value: day } });
      const type = (name: string, value: string) =>
        fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } });
      type('Description du WOD', 'Fran');
      type('Description de la partie', '21-15-9');
    }
    const publish = () => fireEvent.click(screen.getByRole('button', { name: 'Publier le WOD' }));

    it('sends the WOD once, then opens the reloaded program', async () => {
      const saved = { ...published, id: 'w1', parts: [{ ...published.parts[0], id: 'p1' }] };
      // The last free day: once taken, the page never says so before leaving.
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
      fireEvent.click(screen.getByRole('radio', { name: 'Temps' }));
      publish();
      expect(await screen.findByRole('button', { name: 'Publication…' })).toBeDisabled();
      respond();
      const program = await screen.findByRole('region', { name: 'Programme · Semaine 1' });
      expect(await within(program).findByText('Fran')).toBeInTheDocument();
      expect(sent.mock.calls).toEqual([[published]]);
      observer.disconnect();
      expect(shown.join()).not.toContain('Aucun jour libre');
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
      fireEvent.click(screen.getByRole('radio', { name: 'Temps' }));
      publish();
      const name = 'Programme · Semaine 2';
      expect(await screen.findByRole('region', { name })).toBeInTheDocument();
    });

    it('sends the name once written, trimmed', async () => {
      const sent = onPublish(() => HttpResponse.json({}, { status: 201 }));
      open(detail);
      await fill(wod.day);
      const name = screen.getByRole('textbox', { name: 'Nom du WOD (facultatif)' });
      fireEvent.change(name, { target: { value: ' Fran ' } });
      fireEvent.click(screen.getByRole('radio', { name: 'Temps' }));
      publish();
      await waitFor(() => expect(sent.mock.calls).toEqual([[{ ...published, title: 'Fran' }]]));
    });

    it('sends every part in the order of the screen', async () => {
      const sent = onPublish(() => HttpResponse.json({}, { status: 500 }));
      open(detail);
      await fill(wod.day);
      fireEvent.click(screen.getByRole('radio', { name: 'Temps' }));
      fireEvent.click(screen.getByRole('button', { name: 'Ajouter une partie' }));
      const second = within(await screen.findByRole('region', { name: 'Partie B' }));
      const part = second.getByRole('textbox', { name: 'Description de la partie' });
      fireEvent.change(part, { target: { value: 'Max reps' } });
      fireEvent.click(second.getByRole('radio', { name: 'Reps' }));
      publish();
      const reps = { description: 'Max reps', score_type: 'reps' };
      const parts = [...published.parts, reps];
      await waitFor(() => expect(sent.mock.calls).toEqual([[{ ...wod, parts }]]));
    });

    it('sends the parts left once one is removed, their values kept', async () => {
      const sent = onPublish(() => HttpResponse.json({}, { status: 500 }));
      open(detail);
      await fill(wod.day);
      fireEvent.click(screen.getByRole('radio', { name: 'Temps' }));
      const add = screen.getByRole('button', { name: 'Ajouter une partie' });
      fireEvent.click(add);
      fireEvent.click(add);
      ['Partie B', 'Partie C'].forEach((name, index) => {
        const part = within(screen.getByRole('region', { name }));
        fireEvent.change(part.getByRole('textbox', { name: 'Description de la partie' }), {
          target: { value: index === 0 ? 'Max reps' : 'Max cal' },
        });
        fireEvent.click(part.getByRole('radio', { name: index === 0 ? 'Reps' : 'Calories' }));
      });
      fireEvent.click(screen.getByRole('button', { name: 'Retirer la partie B' }));
      publish();
      const calories = { description: 'Max cal', score_type: 'calories' };
      const parts = [...published.parts, calories];
      await waitFor(() => expect(sent.mock.calls).toEqual([[{ ...wod, parts }]]));
    });

    it('sends the parts in their new order once one is moved', async () => {
      const sent = onPublish(() => HttpResponse.json({}, { status: 500 }));
      open(detail);
      await fill(wod.day);
      fireEvent.click(screen.getByRole('radio', { name: 'Temps' }));
      const cap = await screen.findByRole('group', { name: 'Time cap (facultatif)' });
      fireEvent.change(within(cap).getByRole('textbox', { name: 'Minutes' }), {
        target: { value: '5' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Ajouter une partie' }));
      const second = within(await screen.findByRole('region', { name: 'Partie B' }));
      const part = second.getByRole('textbox', { name: 'Description de la partie' });
      fireEvent.change(part, { target: { value: 'Max deadlift' } });
      fireEvent.click(second.getByRole('radio', { name: 'Charge' }));
      fireEvent.click(await second.findByRole('radio', { name: 'kg' }));
      fireEvent.click(screen.getByRole('button', { name: 'Monter la partie B' }));
      // On the screen too, each part keeps its choices.
      const moved = within(screen.getByRole('region', { name: 'Partie B' }));
      expect(moved.getByRole('radio', { name: 'Temps' })).toBeChecked();
      expect(moved.getByRole('textbox', { name: 'Minutes' })).toHaveValue('5');
      publish();
      const load = { description: 'Max deadlift', score_type: 'load', load_unit: 'kg' };
      const parts = [load, { ...published.parts[0], time_cap_seconds: 300 }];
      await waitFor(() => expect(sent.mock.calls).toEqual([[{ ...wod, parts }]]));
    });

    it('asks for the unit of a load, sent with it only', async () => {
      const sent = onPublish(() => HttpResponse.json({}, { status: 500 }));
      open(detail);
      await fill(wod.day);
      fireEvent.click(screen.getByRole('radio', { name: 'Charge' }));
      publish();
      const unit = await screen.findByRole('group', { name: 'Unité' });
      const asked = 'La plus lourde gagne. Choisis kg ou lb.';
      await waitFor(() => expect(unit).toHaveAccessibleDescription(asked));
      expect(within(unit).getByRole('radio', { name: 'kg' })).toHaveFocus();
      expect(sent).not.toHaveBeenCalled();
      fireEvent.click(within(unit).getByRole('radio', { name: 'lb' }));
      await waitFor(() => expect(unit).toHaveAccessibleDescription('La plus lourde gagne.'));
      publish();
      const load = { ...wod.parts[0], score_type: 'load', load_unit: 'lbs' };
      await waitFor(() => expect(sent).toHaveBeenLastCalledWith({ ...wod, parts: [load] }));
      // The type changed: the unit stays out of the request.
      fireEvent.click(await screen.findByRole('radio', { name: 'Temps' }));
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Publier le WOD' })).toBeEnabled(),
      );
      publish();
      await waitFor(() => expect(sent).toHaveBeenLastCalledWith(published));
    });

    it('sends the time cap of a time only, once valid', async () => {
      const sent = onPublish(() => HttpResponse.json({}, { status: 500 }));
      open(detail);
      await fill(wod.day);
      fireEvent.click(screen.getByRole('radio', { name: 'Temps' }));
      const cap = await screen.findByRole('group', { name: 'Time cap (facultatif)' });
      const minutes = within(cap).getByRole('textbox', { name: 'Minutes' });
      const seconds = within(cap).getByRole('textbox', { name: 'Secondes' });
      // Wrong in its seconds: the error, on the minutes, follows each change.
      fireEvent.change(seconds, { target: { value: '75' } });
      fireEvent.blur(seconds);
      const range = /devant Scaled\. Indique un time cap de 1.s à 240.min, ou laisse-le vide\.$/;
      await waitFor(() => expect(cap).toHaveAccessibleDescription(range));
      publish();
      await waitFor(() => expect(minutes).toHaveFocus());
      expect(sent).not.toHaveBeenCalled();
      fireEvent.change(seconds, { target: { value: '30' } });
      await waitFor(() => expect(cap).toHaveAccessibleDescription(FASTEST));
      fireEvent.change(minutes, { target: { value: '12' } });
      publish();
      const capped = { ...published.parts[0], time_cap_seconds: 750 };
      await waitFor(() => expect(sent).toHaveBeenLastCalledWith({ ...wod, parts: [capped] }));
      // The type changed: the cap, even wrong, stays out of the request.
      fireEvent.change(seconds, { target: { value: '75' } });
      fireEvent.click(screen.getByRole('radio', { name: 'Reps' }));
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Publier le WOD' })).toBeEnabled(),
      );
      publish();
      const reps = { ...wod.parts[0], score_type: 'reps' };
      await waitFor(() => expect(sent).toHaveBeenLastCalledWith({ ...wod, parts: [reps] }));
    });

    it('sends nothing without a score type, nor for a day now past', async () => {
      const sent = onPublish(() => HttpResponse.json({}, { status: 201 }));
      open(detail);
      await fill('2026-12-02');
      publish();
      expect(await screen.findByText('Choisis un type de score.')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('radio', { name: 'Temps' }));
      vi.setSystemTime(new Date('2026-12-03T05:00:00Z'));
      publish();
      expect(await screen.findByText(/^Choisis un jour libre/)).toBeInTheDocument();
      expect(sent).not.toHaveBeenCalled();
    });

    it('says why the server refuses, the entry kept', async () => {
      const error = { code: 'forbidden', message: '' };
      onPublish(() => HttpResponse.json({ error }, { status: 403 }));
      open(detail);
      await fill(wod.day);
      fireEvent.click(screen.getByRole('radio', { name: 'Temps' }));
      publish();
      expect(await screen.findByRole('alert')).toHaveTextContent("Tu n'as pas accès à cette page.");
      expect(screen.getByRole('textbox', { name: 'Description du WOD' })).toHaveValue('Fran');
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
      type = /^(Temps|Time)$/,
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
      // The type of each part.
      for (const radio of screen.getAllByRole('radio', { name: type })) fireEvent.click(radio);
      fireEvent.click(screen.getByRole('button', { name: /^(Publier le|Publish the) WOD$/ }));
    }

    it('shows the fields refused by the server, the first one focused', async () => {
      open({});
      await refuse(
        '2026-12-04',
        400,
        'validation_failed',
        'parts.0.description,parts.0.score_type',
      );
      const part = screen.getByRole('textbox', { name: 'Description de la partie' });
      const invalid = 'Valeur refusée. Vérifie-la, puis réessaie.';
      await waitFor(() => expect(part).toHaveAccessibleDescription(invalid));
      expect(part).toHaveFocus();
      const types = screen.getByRole('group', { name: 'Type de score' });
      expect(types).toHaveAccessibleDescription(`${FASTEST} ${invalid}`);
      const whole = screen.getByRole('textbox', { name: 'Description du WOD' });
      expect(whole).not.toHaveAttribute('aria-invalid');
      expect(screen.getByText(/^Certaines informations sont invalides/)).toBeInTheDocument();
    });

    it('shows a name refused by the server under it', async () => {
      open({});
      await refuse('2026-12-04', 400, 'validation_failed', 'title');
      const name = screen.getByRole('textbox', { name: 'Nom du WOD (facultatif)' });
      const invalid = 'Valeur refusée. Vérifie-la, puis réessaie.';
      await waitFor(() => expect(name).toHaveAccessibleDescription(invalid));
      expect(name).toHaveFocus();
    });

    it('shows a unit refused by the server on it, in English too', async () => {
      server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language: 'en' })));
      open({});
      fireEvent.click(await screen.findByRole('radio', { name: 'Load' }));
      fireEvent.click(await screen.findByRole('radio', { name: 'lb' }));
      await refuse('2026-12-04', 400, 'validation_failed', 'parts.0.load_unit', /^Load$/);
      const unit = screen.getByRole('group', { name: 'Unit' });
      const refused = 'The heaviest wins. Value refused. Check it, then try again.';
      await waitFor(() => expect(unit).toHaveAccessibleDescription(refused));
      expect(within(unit).getByRole('radio', { name: 'kg' })).toHaveFocus();
    });

    it('shows a time cap refused by the server on its minutes, in English too', async () => {
      server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language: 'en' })));
      open({});
      await refuse('2026-12-04', 400, 'validation_failed', 'parts.0.time_cap_seconds');
      const cap = await screen.findByRole('group', { name: 'Time cap (optional)' });
      const refused =
        /^The fastest wins\. .+ Rx always ranks ahead of Scaled\. Value refused\. Check it, then try again\.$/;
      await waitFor(() => expect(cap).toHaveAccessibleDescription(refused));
      const minutes = within(cap).getByRole('textbox', { name: 'Minutes' });
      expect(minutes).toHaveFocus();
      expect(minutes).toHaveAccessibleDescription('Value refused. Check it, then try again.');
      expect(
        within(cap).getByRole('textbox', { name: 'Seconds' }),
      ).not.toHaveAccessibleDescription();
    });

    it('shows a field of the second part refused by the server on it, in English too', async () => {
      server.use(http.get('*/api/v1/me', () => HttpResponse.json({ ...mockMe, language: 'en' })));
      open({});
      fireEvent.click(await screen.findByRole('button', { name: 'Add a part' }));
      await screen.findByRole('region', { name: 'Part B' });
      await refuse('2026-12-04', 400, 'validation_failed', 'parts.1.description');
      const [first, second] = screen.getAllByRole('textbox', { name: 'Part description' });
      const invalid = 'Value refused. Check it, then try again.';
      await waitFor(() => expect(second).toHaveAccessibleDescription(invalid));
      expect(second).toHaveFocus();
      expect(first).not.toHaveAttribute('aria-invalid');
    });

    it('says above the button that a field it does not show is refused', async () => {
      open({});
      await refuse('2026-12-04', 400, 'validation_failed', 'parts');
      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(/^Certaines informations sont invalides/);
    });

    it('shows a day taken meanwhile under it, then no longer offers it', async () => {
      const list = open(
        {},
        HttpResponse.json({ wods: [] }),
        HttpResponse.json({ wods: [{ day: '2026-12-04' }] }),
      );
      await refuse('2026-12-04', 409, 'wod_day_taken');
      const day = screen.getByLabelText('Jour');
      await waitFor(() => expect(day).toHaveAccessibleDescription(/Ce jour a déjà un WOD\./));
      expect(day).toHaveFocus();
      await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
      fireEvent.change(day, { target: { value: '2026-12-05' } });
      await waitFor(() => expect(within(day).queryByText(/4 déc/)).not.toBeInTheDocument());
      expect(day).not.toHaveAttribute('aria-invalid');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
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
    const description = () => screen.findByRole('textbox', { name: /^(Description du WOD|WOD d)/ });
    const write = async (value: string) =>
      fireEvent.change(await description(), { target: { value } });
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
        fireEvent.click(screen.getByRole('radio', { name: 'Temps' }));
        for (const link of screen.getAllByRole('link', { name })) {
          fireEvent.click(link);
          const dialog = await screen.findByRole('dialog', { name: /^Quitter la saisie du WOD/ });
          expect(dialog).toHaveAccessibleDescription(
            /^Ta saisie n'est pas enregistrée.: elle sera perdue/,
          );
          fireEvent.click(within(dialog).getByRole('button', { name: 'Continuer la saisie' }));
          await waitFor(() => expect(dialog).not.toBeVisible());
          expect(path()).toBe(`${programPath}/new`);
          expect(await description()).toHaveValue('Fran');
          expect(screen.getByLabelText('Jour')).toHaveValue('2026-12-04');
          expect(screen.getByRole('radio', { name: 'Temps' })).toBeChecked();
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
      await description();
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
      fireEvent.click(screen.getByRole('button', { name: 'Ajouter une partie' }));
      expect(await screen.findByText(/^Aucun jour libre/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('link', { name: 'Hiver à la box' }));
      await waitFor(() => expect(path()).toBe(programPath));
    });

    it('warns before the tab is closed with an entry', async () => {
      open({});
      await description();
      expect(warnsOnClose()).toBe(false);
      await write('Fran');
      await waitFor(() => expect(warnsOnClose()).toBe(true));
    });

    it('asks nothing without an entry', async () => {
      open({});
      await description();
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
