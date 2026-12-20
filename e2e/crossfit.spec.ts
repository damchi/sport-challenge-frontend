import type { Page } from '@playwright/test';
import { mockChallenges, mockCrossfitChallengeId } from '../src/mocks/handlers';
import { expect, signInAt, test } from './fixtures';

const crossfit = mockChallenges.find((challenge) => challenge.id === mockCrossfitChallengeId);
if (!crossfit) throw new Error('No CrossFit challenge in the mocks');
const programPath = `/challenges/${crossfit.id}/program`;

// Adds 21 Thrusters, the exercise a WOD needs (Q-AB).
async function addThrusters(page: Page) {
  await page.getByRole('button', { name: '+ Ajouter un exercice' }).click();
  await page.getByRole('checkbox', { name: 'Thrusters', exact: true }).check();
  await page.getByRole('button', { name: "Ajouter l'exercice", exact: true }).click();
  await page.getByRole('textbox', { name: 'Reps, hommes, Thrusters' }).fill('21');
}

test('a user creates a CrossFit challenge and lands on its page', async ({ page }) => {
  await signInAt(page, '/challenges/new');

  await page.getByRole('textbox', { name: 'Titre' }).fill('Hiver à la box');
  await page.getByRole('radio', { name: 'Privé' }).check();
  await page.getByRole('button', { name: 'Suivant' }).click();

  await expect(page.getByRole('heading', { level: 2, name: 'Quand ça se passe' })).toBeVisible();
  await page.getByRole('spinbutton', { name: 'Durée' }).fill('4');
  // A Monday after the fixtures' clock (NOW, 19 November 2026).
  await page.getByLabel('Premier jour').fill('2026-11-23');
  await page.getByRole('button', { name: 'Suivant' }).click();

  await expect(page.getByRole('heading', { level: 2, name: 'Comment on gagne' })).toBeVisible();
  await page.getByRole('combobox', { name: 'Sport de référence' }).selectOption('crossfit');
  await expect(page.getByRole('heading', { name: 'WOD' }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Suivant' }).click();

  // Its own step: two WODs on its first day, in the order added.
  await expect(page.getByRole('heading', { level: 2, name: 'Les WODs' })).toBeVisible();
  for (const name of ['Fran', 'Cindy']) {
    await page.getByRole('button', { name: '+ Ajouter un WOD' }).click();
    await page.getByRole('textbox', { name: 'Nom du WOD' }).fill(name);
    await page.getByRole('radio', { name: 'For Time' }).check();
    await addThrusters(page);
    await page.getByRole('button', { name: 'Ajouter au défi' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Les WODs' })).toBeVisible();
  }
  await page.getByRole('button', { name: 'Suivant' }).click();

  await expect(page.getByRole('heading', { level: 2, name: 'Tout vérifier' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'WODs' })).toContainText(
    'lundi 23 nov. : Fran, Cindy',
  );
  const creation = page.waitForRequest(
    (request) => request.method() === 'POST' && request.url().endsWith('/api/v1/challenges'),
  );
  await page.getByRole('button', { name: 'Créer le défi' }).click();

  const body: unknown = (await creation).postDataJSON();
  expect(body).toMatchObject({
    title: 'Hiver à la box',
    reference_sport: 'crossfit',
    wods: [
      { day: '2026-11-23', format: 'for_time', title: 'Fran' },
      { day: '2026-11-23', format: 'for_time', title: 'Cindy' },
    ],
  });
  // Its two categories come with the sport.
  expect(body).not.toHaveProperty('categories');
  // The mocks answer a CrossFit creation with their CrossFit challenge.
  await expect(page).toHaveURL(`/challenges/${crossfit.id}`);
  await expect(page.getByRole('heading', { level: 1, name: crossfit.title })).toBeVisible();
});

test('a creator adds a WOD to the program', async ({ page }) => {
  await signInAt(page, programPath);

  // Week 3 of the mocks, with the WOD of Tuesday.
  const program = page.getByRole('region', { name: 'Programme · Semaine 3' });
  await expect(program.getByText('Fran')).toBeVisible();
  await program.getByRole('link', { name: 'Ajouter un WOD' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Ajouter un WOD' })).toBeVisible();
  await page.getByLabel('Jour').selectOption('2026-11-20');
  await page.getByRole('textbox', { name: /^Nom du WOD/ }).fill('Murph');
  await page.getByRole('radio', { name: 'For Time' }).check();
  await addThrusters(page);
  const publishing = page.waitForRequest(
    (request) => request.method() === 'POST' && request.url().endsWith('/wods'),
  );
  await page.getByRole('button', { name: 'Publier le WOD' }).click();

  expect((await publishing).postDataJSON()).toMatchObject({
    format: 'for_time',
    day: '2026-11-20',
    title: 'Murph',
    parts: [{ exercises: [{ code: 'thruster', unit: 'reps', quantity: { men: 21 } }] }],
  });
  // Back to the program, at the week of the WOD.
  await expect(page).toHaveURL(programPath);
  await expect(program).toBeVisible();
});
