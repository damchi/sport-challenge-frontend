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

  it('checks the description of a part once left, that of the WOD being optional', async () => {
    open({});
    const part = await screen.findByRole('textbox', { name: 'Description de la partie' });
    fireEvent.blur(part);
    await waitFor(() => expect(part).toHaveAccessibleDescription('Écris une description.'));
    fireEvent.change(part, { target: { value: '21-15-9' } });
    await waitFor(() => expect(part).not.toHaveAttribute('aria-invalid'));
    const whole = screen.getByRole('textbox', { name: 'Description du WOD (facultative)' });
    expect(whole).not.toBeRequired();
    fireEvent.blur(whole);
    await waitFor(() => expect(part).not.toHaveAttribute('aria-invalid'));
    expect(whole).not.toHaveAttribute('aria-invalid');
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

  it('starts with the format, one to choose, each with its text', async () => {
    open({});
    const group = await screen.findByRole('group', { name: 'Type du WOD' });
    expect(group).toHaveAccessibleDescription('Rx passe toujours devant Scaled.');
    const formats = within(group);
    const radios = formats.getAllByRole('radio');
    expect(radios.map((radio) => radio.getAttribute('aria-labelledby'))).toEqual(
      ['amrap', 'for_time', 'emom', 'tabata'].map((format) => `format-${format}-name`),
    );
    ['AMRAP', 'For Time', 'EMOM', 'Tabata'].forEach((name, index) =>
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
    // A part has its description only.
    const part = within(screen.getByRole('region', { name: 'Partie A' }));
    expect(part.queryByRole('radio')).not.toBeInTheDocument();
  });

  it('adds parts up to 10, the new one focused and announced', async () => {
    open({});
    const add = await screen.findByRole('button', { name: 'Ajouter une partie' });
    expect(screen.getByRole('heading', { name: 'Parties' })).toBeInTheDocument();
    expect(
      screen.getByText(
        /^Les parties décrivent les étapes du WOD.*le classement porte sur le WOD entier\.$/,
      ),
    ).toBeInTheDocument();
    fireEvent.click(add);
    const second = within(await screen.findByRole('region', { name: 'Partie B' }));
    // Its first field, the name.
    expect(second.getByRole('textbox', { name: 'Nom (facultatif)' })).toHaveFocus();
    expect(screen.getByText('Partie B ajoutée.')).toBeInTheDocument();
    // No part checked before its fields are left.
    await expect(screen.findAllByText('Écris une description.')).rejects.toThrow();
    for (let count = 3; count <= 10; count += 1) fireEvent.click(add);
    const last = within(await screen.findByRole('region', { name: 'Partie J' }));
    // On the tenth, though the button it came from is gone.
    expect(last.getByRole('textbox', { name: 'Nom (facultatif)' })).toHaveFocus();
    expect(screen.getAllByRole('textbox', { name: 'Description de la partie' })).toHaveLength(10);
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
    // That of each part, the WOD's being optional.
    await waitFor(() => expect(screen.getAllByText('Écris une description.')).toHaveLength(2));
    expect(screen.getByText('Choisis le type du WOD.')).toBeInTheDocument();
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
    enterText('Description du WOD (facultative)', 'Pour le temps');
    const first = within(screen.getByRole('region', { name: 'Partie A' }));
    enterText('Description de la partie', '400 m run', first);
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter une partie' }));
    const second = within(await screen.findByRole('region', { name: 'Partie B' }));
    enterText('Description de la partie', 'Max deadlift', second);
    expect(await preview.findByText('Max deadlift')).toBeInTheDocument();
    expect(preview.getByText('Hero')).toBeInTheDocument();
    expect(preview.getByText('Pour le temps')).toBeInTheDocument();
    const [partA, partB] = preview.getAllByRole('listitem');
    expect(partA).toHaveTextContent(/^A 400 m run$/);
    expect(partB).toHaveTextContent(/^B Max deadlift$/);
    // Its name, kind and coach note, as the card of the program.
    const formPartA = within(screen.getByRole('region', { name: 'Partie A' }));
    fireEvent.change(formPartA.getByRole('textbox', { name: 'Nom (facultatif)' }), {
      target: { value: 'Pour commencer' },
    });
    fireEvent.click(formPartA.getByRole('button', { name: 'Metcon' }));
    fireEvent.change(formPartA.getByRole('textbox', { name: 'Note du coach (facultatif)' }), {
      target: { value: 'Tranquille' },
    });
    expect(
      await preview.findByRole('heading', { level: 5, name: 'Pour commencer' }),
    ).toBeInTheDocument();
    expect(preview.getByText('Metcon')).toBeInTheDocument();
    expect(preview.getByText('Tranquille')).toBeInTheDocument();
    // A part shows once it has a description.
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter une partie' }));
    expect(await screen.findByRole('region', { name: 'Partie C' })).toBeInTheDocument();
    expect(preview.getAllByRole('listitem')).toHaveLength(2);
    // The format shows once chosen, each setting once valid.
    expect(preview.queryByText(/^EMOM/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'EMOM' }));
    expect(await preview.findByText(/^EMOM$/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Max reps' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Durée' }), { target: { value: '12' } });
    expect(await preview.findByText(/^EMOM 12.min$/)).toBeInTheDocument();
    expect(preview.getByText('Max reps')).toBeInTheDocument();
  });

  it('says what to know before publishing', async () => {
    const visible =
      "Les participants voient le WOD dès sa publication s'il est de la semaine en cours, sinon au début de sa semaine.";
    const locked =
      "Dès qu'un résultat compte, le type du WOD et ses réglages, son jour et le nombre de parties ne changent plus ; le reste se modifie encore.";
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
    expect(
      screen.getByText(
        /^The parts describe the steps of the WOD.*the ranking covers the whole WOD\.$/,
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add a part' }));
    expect(await screen.findByRole('region', { name: 'Part B' })).toBeInTheDocument();
    expect(screen.getByText('Part B added.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Move part A down' }));
    expect(await screen.findByText('Part A becomes part B.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Move part B down' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Remove part A' }));
    expect(await screen.findByText('Part A removed.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add a part' }));
    const formats = screen.getByRole('group', { name: 'WOD type' });
    expect(formats).toHaveAccessibleDescription('Rx always ranks ahead of Scaled.');
    expect(within(formats).getByRole('radio', { name: 'For Time' })).toHaveAccessibleDescription(
      /^Finish the whole WOD as fast as you can\./,
    );
    expect(screen.getByRole('button', { name: 'Publish the WOD' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Preview in the program' })).toBeInTheDocument();
    expect(screen.getAllByText(/^Participants see the WOD as soon as it/)).toHaveLength(2);
  });

  describe('publishing', () => {
    const detail = { current_week: 1, status: 'ongoing' } as const;
    const wod = { day: '2026-12-06', description: 'Fran', parts: [{ description: '21-15-9' }] };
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
    // A For Time, unless another format is given ('' for none), described
    // unless `description` is ''.
    async function fill(day: string, format = 'For Time', description = 'Fran') {
      fireEvent.change(await screen.findByLabelText('Jour'), { target: { value: day } });
      if (format) fireEvent.click(screen.getByRole('radio', { name: format }));
      const type = (name: string, value: string) =>
        fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } });
      type('Description du WOD (facultative)', description);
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
      publish();
      const name = 'Programme · Semaine 2';
      expect(await screen.findByRole('region', { name })).toBeInTheDocument();
    });

    it('sends no description when it is left empty', async () => {
      const sent = onPublish(() => HttpResponse.json({}, { status: 201 }));
      open(detail);
      await fill(wod.day, 'For Time', '');
      publish();
      const undescribed = { format: 'for_time', day: wod.day, parts: wod.parts };
      await waitFor(() => expect(sent.mock.calls).toEqual([[undescribed]]));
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

    it('sends the name, kind and coach note of a part, trimmed', async () => {
      const sent = onPublish(() => HttpResponse.json({}, { status: 500 }));
      open(detail);
      await fill(wod.day);
      const partA = within(screen.getByRole('region', { name: 'Partie A' }));
      fireEvent.change(partA.getByRole('textbox', { name: 'Nom (facultatif)' }), {
        target: { value: ' Minutes impaires ' },
      });
      fireEvent.click(partA.getByRole('button', { name: 'Strength / Skill' }));
      fireEvent.change(partA.getByRole('textbox', { name: 'Note du coach (facultatif)' }), {
        target: { value: 'Charge lourde' },
      });
      publish();
      const parts = [
        {
          description: '21-15-9',
          name: 'Minutes impaires',
          kind: 'strength_skill',
          coach_note: 'Charge lourde',
        },
      ];
      await waitFor(() => expect(sent.mock.calls).toEqual([[{ ...published, parts }]]));
    });

    it('sends every part in the order of the screen', async () => {
      const sent = onPublish(() => HttpResponse.json({}, { status: 500 }));
      open(detail);
      await fill(wod.day);
      fireEvent.click(screen.getByRole('button', { name: 'Ajouter une partie' }));
      const second = within(await screen.findByRole('region', { name: 'Partie B' }));
      const part = second.getByRole('textbox', { name: 'Description de la partie' });
      fireEvent.change(part, { target: { value: 'Max reps' } });
      publish();
      const parts = [...wod.parts, { description: 'Max reps' }];
      await waitFor(() => expect(sent.mock.calls).toEqual([[{ ...published, parts }]]));
    });

    it('sends the parts left once one is removed, their values kept', async () => {
      const sent = onPublish(() => HttpResponse.json({}, { status: 500 }));
      open(detail);
      await fill(wod.day);
      const add = screen.getByRole('button', { name: 'Ajouter une partie' });
      fireEvent.click(add);
      fireEvent.click(add);
      ['Partie B', 'Partie C'].forEach((name, index) => {
        const part = within(screen.getByRole('region', { name }));
        fireEvent.change(part.getByRole('textbox', { name: 'Description de la partie' }), {
          target: { value: index === 0 ? 'Max reps' : 'Max cal' },
        });
      });
      fireEvent.click(screen.getByRole('button', { name: 'Retirer la partie B' }));
      publish();
      const parts = [...wod.parts, { description: 'Max cal' }];
      await waitFor(() => expect(sent.mock.calls).toEqual([[{ ...published, parts }]]));
    });

    it('sends the parts in their new order once one is moved', async () => {
      const sent = onPublish(() => HttpResponse.json({}, { status: 500 }));
      open(detail);
      await fill(wod.day);
      fireEvent.click(screen.getByRole('button', { name: 'Ajouter une partie' }));
      const second = within(await screen.findByRole('region', { name: 'Partie B' }));
      const part = second.getByRole('textbox', { name: 'Description de la partie' });
      fireEvent.change(part, { target: { value: 'Max deadlift' } });
      fireEvent.click(screen.getByRole('button', { name: 'Monter la partie B' }));
      publish();
      const parts = [{ description: 'Max deadlift' }, ...wod.parts];
      await waitFor(() => expect(sent.mock.calls).toEqual([[{ ...published, parts }]]));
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
      expect(variants[1]).toHaveAccessibleDescription(/^Minute 1 : 1 rep, minute 2 : 2 reps/);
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
      expect(await screen.findByText(/^Choisis un jour libre/)).toBeInTheDocument();
      expect(sent).not.toHaveBeenCalled();
    });

    it('says why the server refuses, the entry kept', async () => {
      const error = { code: 'forbidden', message: '' };
      onPublish(() => HttpResponse.json({ error }, { status: 403 }));
      open(detail);
      await fill(wod.day);
      publish();
      expect(await screen.findByRole('alert')).toHaveTextContent("Tu n'as pas accès à cette page.");
      expect(screen.getByRole('textbox', { name: 'Description du WOD (facultative)' })).toHaveValue(
        'Fran',
      );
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
      fireEvent.click(screen.getByRole('button', { name: /^(Publier le|Publish the) WOD$/ }));
    }

    it('shows the fields refused by the server, the first one focused', async () => {
      open({});
      await refuse('2026-12-04', 400, 'validation_failed', 'parts.0.description,format');
      const formats = screen.getByRole('group', { name: 'Type du WOD' });
      const invalid = 'Valeur refusée. Vérifie-la, puis réessaie.';
      await waitFor(() =>
        expect(formats).toHaveAccessibleDescription(`Rx passe toujours devant Scaled. ${invalid}`),
      );
      // The format comes first on the screen.
      expect(within(formats).getByRole('radio', { name: 'AMRAP' })).toHaveFocus();
      const part = screen.getByRole('textbox', { name: 'Description de la partie' });
      expect(part).toHaveAccessibleDescription(invalid);
      const whole = screen.getByRole('textbox', { name: 'Description du WOD (facultative)' });
      expect(whole).not.toHaveAttribute('aria-invalid');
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
      await waitFor(() => expect(name).toHaveAccessibleDescription(invalid));
      expect(name).toHaveFocus();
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
          expect(await description()).toHaveValue('Fran');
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
