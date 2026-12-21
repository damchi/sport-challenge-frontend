import type { Page } from '@playwright/test';
import { http, HttpResponse } from 'msw';
import type { components } from '../src/api/generated/schema';
import { mockActivities, mockCrossfitChallengeId, mockWods } from '../src/mocks/handlers';
import { expect, signInAt, test } from './fixtures';

type Wod = components['schemas']['WOD'];

test('a user records an activity with an idempotency key', async ({ page }) => {
  await signInAt(page, '/activities/new');

  await page
    .locator('label')
    .filter({ hasText: /^Course$/ })
    .click();
  await page.getByLabel('Date', { exact: true }).fill('2026-11-19');
  await page.getByRole('textbox', { name: 'Heure de début' }).fill('7');
  await page.getByRole('textbox', { name: 'Minutes de début' }).fill('30');
  await page.getByRole('textbox', { name: 'Minutes', exact: true }).fill('45');
  await page.getByRole('textbox', { name: 'Distance en kilomètres' }).fill('8,2');
  await expect(page.getByRole('region', { name: 'Résumé' })).toContainText('8,2');
  const recording = page.waitForRequest(
    (request) => request.method() === 'POST' && request.url().endsWith('/api/v1/activities'),
  );
  await page.getByRole('button', { name: "Enregistrer l'activité" }).click();

  const request = await recording;
  expect(await request.headerValue('Idempotency-Key')).toMatch(/\S/);
  expect(request.postDataJSON()).toMatchObject({
    sport_code: 'run',
    // 7:30 in Montréal.
    started_at: '2026-11-19T12:30:00.000Z',
    duration_seconds: 2700,
    distance_meters: 8200,
  });
  await expect(page.getByText('Activité enregistrée.')).toBeVisible();
});

test('an activity added from a challenge leads back to it', async ({ page }) => {
  const challengePath = '/challenges/00000000-0000-4000-8000-000000000005';
  await signInAt(page, challengePath);
  await page.getByRole('link', { name: 'Ajouter une activité' }).click();
  await expect(page).toHaveURL(/\/activities\/new\?from=/);

  await page
    .locator('label')
    .filter({ hasText: /^Course$/ })
    .click();
  await page.getByLabel('Date', { exact: true }).fill('2026-11-19');
  await page.getByRole('textbox', { name: 'Heure de début' }).fill('7');
  await page.getByRole('textbox', { name: 'Minutes de début' }).fill('30');
  await page.getByRole('textbox', { name: 'Minutes', exact: true }).fill('45');
  await page.getByRole('textbox', { name: 'Distance en kilomètres' }).fill('8,2');
  await page.getByRole('button', { name: "Enregistrer l'activité" }).click();
  await expect(page.getByText('Activité enregistrée.')).toBeVisible();

  // The link of the outcome; the header's arrow has the same words.
  await page.getByRole('link', { name: 'Retour au défi' }).last().click();
  await expect(page).toHaveURL(challengePath);
});

test('the lock of a judged week keeps its size, as the menu of the others', async ({ page }) => {
  // Run at 360 px (mobile project), where the lock shows alone, and on desktop.
  await signInAt(page, '/activities');

  const lock = page.getByText('Semaine jugée').first().locator('..');
  const menu = page.getByRole('button', { name: /Actions/ }).first();
  await expect(lock).toBeVisible();
  const row = (locator: typeof lock) => locator.locator('xpath=ancestor::article');
  const [lockBox, menuBox, lockRow, menuRow] = await Promise.all([
    lock.boundingBox(),
    menu.boundingBox(),
    row(lock).boundingBox(),
    row(menu).boundingBox(),
  ]);
  if (!lockBox || !menuBox || !lockRow || !menuRow) throw new Error('Not laid out');
  // A 44 px touch target, not stretched to the height of its row.
  expect(lockBox.height).toBeGreaterThanOrEqual(44);
  expect(lockBox.height).toBeLessThanOrEqual(menuBox.height);
  expect(lockBox.width).toBeGreaterThanOrEqual(44);
  // On a phone, at the top of its row, as the menu in its own, whatever their
  // heights (from `lg`, the rows center their action).
  if ((page.viewportSize()?.width ?? 0) < 1024) {
    expect(Math.abs(lockBox.y - lockRow.y - (menuBox.y - menuRow.y))).toBeLessThanOrEqual(1);
  }
});

test('a user edits, then deletes an activity of this week', async ({ page }) => {
  const activity = mockActivities[0];
  if (!activity || activity.locked) throw new Error('No open activity in the mocks');
  await signInAt(page, '/activities');

  const menu = page.getByRole('button', { name: "Actions de l'activité" }).first();
  await menu.click();
  await page.getByRole('link', { name: 'Modifier' }).first().click();
  await expect(page).toHaveURL(`/activities/${activity.id}/edit`);
  await page.getByRole('textbox', { name: 'Distance en kilomètres' }).fill('9,5');
  const editing = page.waitForRequest((request) => request.method() === 'PATCH');
  await page.getByRole('button', { name: 'Enregistrer les modifications' }).click();
  expect((await editing).postDataJSON()).toMatchObject({ distance_meters: 9500 });
  await expect(page.getByText('Activité modifiée.')).toBeVisible();

  // Back through the app: a reload would ask to sign in again (fakeAuth0.ts).
  await page.getByRole('link', { name: 'Retour à mes activités' }).click();
  await menu.click();
  await page.getByRole('button', { name: 'Supprimer', exact: true }).first().click();
  const deleting = page.waitForRequest((request) => request.method() === 'DELETE');
  await page.getByRole('button', { name: "Supprimer l'activité" }).click();
  expect((await deleting).url()).toMatch(new RegExp(`/api/v1/activities/${activity.id}$`));
  await expect(page.getByText('Activité supprimée.')).toBeVisible();
});

const fran = mockWods.find(({ title }) => title === 'Fran');
if (!fran) throw new Error('No WOD in the mocks');
// What a typed WOD has in place of the WOD of the mocks: no settings of
// another type.
const typedWod = { variant: null, duration_seconds: null, time_cap_seconds: null };

interface ResultCase {
  name: string;
  wod: Partial<Wod>;
  notFinished?: boolean;
  /** The values typed, by the labels of their fields. */
  fieldValues: Record<string, string>;
  expectedResult: Record<string, number>;
}

const resultCases: ResultCase[] = [
  {
    name: 'an AMRAP',
    wod: { ...typedWod, format: 'amrap', scoring: 'rounds_reps', duration_seconds: 1200 },
    fieldValues: { Tours: '5', 'Reps du tour entamé': '25' },
    expectedResult: { rounds: 5, reps: 25 },
  },
  {
    name: 'a For Time not finished at its cap',
    wod: { ...typedWod, format: 'for_time', scoring: 'time', time_cap_seconds: 600 },
    notFinished: true,
    // Fran: 21-15-9 of two exercises, 90 reps; more stays possible.
    fieldValues: { 'Reps faites au cap (sur 90)': '92' },
    expectedResult: { reps: 92 },
  },
  {
    name: 'a Tabata',
    wod: { ...typedWod, format: 'tabata', variant: 'total', scoring: 'reps' },
    fieldValues: { 'Total des 8 intervalles': '86' },
    expectedResult: { reps: 86 },
  },
];

for (const { name, wod, notFinished, fieldValues, expectedResult } of resultCases) {
  test(`a CrossFit session sends the result of ${name}`, async ({ page, network }) => {
    network.use(
      http.get(`*/api/v1/challenges/${mockCrossfitChallengeId}/wods`, () =>
        HttpResponse.json({ wods: [{ ...fran, ...wod }] }),
      ),
    );
    await signInAt(page, '/activities/new');

    await page
      .locator('label')
      .filter({ hasText: /^CrossFit$/ })
      .click();
    await page.getByLabel('Date', { exact: true }).fill('2026-11-19');
    await page.getByRole('textbox', { name: 'Heure de début' }).fill('7');
    await page.getByRole('textbox', { name: 'Minutes de début' }).fill('30');
    await page.getByRole('textbox', { name: 'Minutes', exact: true }).fill('45');
    await page.getByRole('checkbox', { name: /Fran/ }).check();
    if (notFinished) {
      await page.getByRole('checkbox', { name: 'Pas fini avant le cap' }).check();
    }
    for (const [label, value] of Object.entries(fieldValues)) {
      await page.getByRole('textbox', { name: label, exact: true }).fill(value);
    }
    // The radio of the level hides under its label.
    const level = page.getByRole('group', { name: 'Rx ou Scaled' });
    await level.getByText('Rx', { exact: true }).click();
    await expect(level.getByRole('radio', { name: 'Rx', exact: true })).toBeChecked();
    const recording = page.waitForRequest(
      (request) => request.method() === 'POST' && request.url().endsWith('/api/v1/activities'),
    );
    await page.getByRole('button', { name: "Enregistrer l'activité" }).click();

    const body: unknown = (await recording).postDataJSON();
    expect(body).toMatchObject({
      sport_code: 'crossfit',
      wod_results: [{ wod_id: fran.id, rx: true, ...expectedResult }],
    });
    expect(body).not.toHaveProperty('scores');
    await expect(page.getByText('Activité enregistrée.')).toBeVisible();
  });
}

// The WODs of the posters, validated from the program.
const validations = [
  {
    title: 'Box jump · hauteur max',
    enter: (page: Page) => page.getByRole('textbox', { name: /^Valeur/ }).fill('36'),
    result: { max_value: 36 },
  },
  {
    title: '5 séries for time',
    enter: async (page: Page) => {
      for (const [index, seconds] of ['50', '55', '58', '59', '57'].entries()) {
        const set = page.getByRole('group', { name: `Série ${index + 1}` });
        await set.getByLabel('minutes').fill('2');
        await set.getByLabel('secondes').fill(seconds);
      }
      await expect(page.getByText('14:39')).toBeVisible();
    },
    result: { rx: false, set_times: [170, 175, 178, 179, 177] },
  },
  {
    title: null,
    enter: async (page: Page) => {
      await expect(page.getByRole('radio', { name: 'Scaled', exact: true })).toBeChecked();
      await expect(page.getByText('Ring rows')).toBeVisible();
      await page.getByRole('textbox', { name: 'Tours', exact: true }).fill('5');
      await page.getByRole('textbox', { name: 'Reps du tour entamé' }).fill('12');
    },
    result: { rx: false, rounds: 5, reps: 12 },
  },
];

for (const { title, enter, result } of validations) {
  // Without a title, its type and its day.
  const name = title ?? 'AMRAP 15 min du mardi 17 nov.';
  test(`a participant validates "${name}" from the program`, async ({ page }) => {
    const wod = mockWods.find((candidate) => candidate.title === title);
    if (!wod) throw new Error(`No WOD "${name}" in the mocks`);
    const program = `/challenges/${mockCrossfitChallengeId}/program`;
    await signInAt(page, program);
    await page.getByRole('link', { name: `Valider ce WOD : ${name}`, exact: true }).click();

    await expect(page.getByRole('heading', { level: 1, name: 'Valider un WOD' })).toBeVisible();
    await expect(page.getByRole('checkbox', { name })).toBeChecked();
    await enter(page);
    await page.getByRole('textbox', { name: 'Heures', exact: true }).fill('1');
    const recording = page.waitForRequest(
      (request) => request.method() === 'POST' && request.url().endsWith('/api/v1/activities'),
    );
    await page.getByRole('button', { name: 'Valider le WOD' }).click();

    // Nothing more: the server refuses the Rx of a Max.
    expect((await recording).postDataJSON()).toEqual({
      sport_code: 'crossfit',
      // An hour before now.
      started_at: '2026-11-19T16:00:00.000Z',
      duration_seconds: 3600,
      wod_results: [{ wod_id: wod.id, ...result }],
    });
    await expect(page).toHaveURL(program);
  });
}
