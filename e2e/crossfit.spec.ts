import type { Page } from '@playwright/test';
import { mockChallenges, mockCrossfitChallengeId, mockWods } from '../src/mocks/handlers';
import { expect, signInAt, test } from './fixtures';

const crossfit = mockChallenges.find((challenge) => challenge.id === mockCrossfitChallengeId);
if (!crossfit) throw new Error('No CrossFit challenge in the mocks');
const programPath = `/challenges/${crossfit.id}/program`;

// The parts of a WOD of the posters, by its title.
function posterParts(title: string | null) {
  const wod = mockWods.find((candidate) => candidate.title === title);
  if (!wod) throw new Error(`No WOD "${title}" in the mocks`);
  return wod.parts;
}

const fill = (page: Page, name: string, value: string) =>
  page.getByRole('textbox', { name, exact: true }).fill(value);

// Picks `names` in the sheet of the exercises, opened by « Ajouter ».
async function addExercises(page: Page, ...names: string[]) {
  await page.getByRole('button', { name: '+ Ajouter un exercice' }).click();
  for (const name of names) await page.getByRole('checkbox', { name, exact: true }).check();
  await page.getByRole('button', { name: /^Ajouter (l'exercice|\d+ exercices)$/ }).click();
}

// Gives the exercise `name` a scaled version, by `exercise` when another one.
async function scale(page: Page, name: string, exercise?: string) {
  await page
    .getByRole('button', { name: `Ajouter une version assouplie (Scaled) de ${name}` })
    .click();
  if (exercise) {
    await page
      .getByRole('combobox', { name: `Exercice en Scaled, ${name}` })
      .selectOption({ label: exercise });
  }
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

  // Its own step: the two WODs of the Tuesday poster, in the order added.
  const step = page.getByRole('heading', { level: 2, name: 'Les WODs' });
  await expect(step).toBeVisible();
  await page.getByRole('button', { name: '+ Ajouter un WOD' }).click();
  await page.getByRole('radio', { name: 'For Time' }).check();
  await page.getByRole('group', { name: 'Time cap' }).getByLabel('Minutes').fill('8');
  await addExercises(page, 'Back squats');
  await fill(page, 'Reps, hommes, Back squats', '100');
  await fill(page, 'Charge, hommes, Back squats', '135');
  await fill(page, 'Charge, femmes, Back squats', '95');
  await scale(page, 'Back squats');
  await fill(page, 'Charge en Scaled, hommes, Back squats', '95');
  await fill(page, 'Charge en Scaled, femmes, Back squats', '65');
  await page.getByLabel('Jour').selectOption('2026-11-24');
  await page.getByRole('textbox', { name: 'Nom du WOD' }).fill('100 back squats');
  await page.getByRole('button', { name: 'Ajouter au défi' }).click();
  await expect(step).toBeVisible();

  await page.getByRole('button', { name: '+ Ajouter un WOD' }).click();
  await page.getByRole('radio', { name: 'AMRAP' }).check();
  await page.getByRole('group', { name: 'Temps imparti' }).getByLabel('Minutes').fill('15');
  await addExercises(page, 'Strict pull-ups', 'Dumbbell bench press', 'Air bike');
  await fill(page, 'Reps, hommes, Strict pull-ups', '6');
  await scale(page, 'Strict pull-ups', 'Ring rows');
  await fill(page, 'Reps, hommes, Dumbbell bench press', '8');
  await fill(page, 'Charge, hommes, Dumbbell bench press', '50');
  await fill(page, 'Charge, femmes, Dumbbell bench press', '35');
  await scale(page, 'Dumbbell bench press');
  await fill(page, 'Charge en Scaled, hommes, Dumbbell bench press', '35');
  await fill(page, 'Charge en Scaled, femmes, Dumbbell bench press', '20');
  await fill(page, 'Calories, hommes, Air bike', '12');
  await fill(page, 'Calories, femmes, Air bike', '10');
  await page.getByLabel('Jour').selectOption('2026-11-24');
  await page.getByRole('button', { name: 'Ajouter au défi' }).click();
  await expect(step).toBeVisible();
  await page.getByRole('button', { name: 'Suivant' }).click();

  await expect(page.getByRole('heading', { level: 2, name: 'Tout vérifier' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'WODs' })).toContainText(
    'mardi 24 nov. : 100 back squats, AMRAP 15 min',
  );
  const creation = page.waitForRequest(
    (request) => request.method() === 'POST' && request.url().endsWith('/api/v1/challenges'),
  );
  await page.getByRole('button', { name: 'Créer le défi' }).click();

  const body: unknown = (await creation).postDataJSON();
  expect(body).toMatchObject({
    title: 'Hiver à la box',
    reference_sport: 'crossfit',
  });
  // Nothing more than typed, the parts as the program of the mocks has them.
  expect(body).toHaveProperty('wods', [
    {
      day: '2026-11-24',
      format: 'for_time',
      title: '100 back squats',
      time_cap_seconds: 480,
      parts: posterParts('100 back squats'),
    },
    { day: '2026-11-24', format: 'amrap', duration_seconds: 900, parts: posterParts(null) },
  ]);
  // Its two categories come with the sport.
  expect(body).not.toHaveProperty('categories');
  // The mocks answer a CrossFit creation with their CrossFit challenge.
  await expect(page).toHaveURL(`/challenges/${crossfit.id}`);
  await expect(page.getByRole('heading', { level: 1, name: crossfit.title })).toBeVisible();
});

// On the Friday: a day past takes no new WOD.
test('a creator publishes the WODs of the Monday poster', async ({ page }) => {
  await signInAt(page, programPath);
  const program = page.getByRole('region', { name: 'Programme · Semaine 3' });
  const heading = page.getByRole('heading', { level: 1, name: 'Ajouter un WOD' });
  const publish = async () => {
    const publishing = page.waitForRequest(
      (request) => request.method() === 'POST' && request.url().endsWith('/wods'),
    );
    await page.getByRole('button', { name: 'Publier le WOD' }).click();
    const body: unknown = (await publishing).postDataJSON();
    // Back to the program.
    await expect(page).toHaveURL(programPath);
    return body;
  };

  await program.getByRole('link', { name: 'Ajouter un WOD' }).click();
  await expect(heading).toBeVisible();
  await page.getByRole('radio', { name: 'Max' }).check();
  await page.getByRole('button', { name: "Choisir l'exercice" }).click();
  await page.getByRole('radio', { name: 'Box jumps' }).check();
  await page.getByRole('button', { name: "Ajouter l'exercice", exact: true }).click();
  await page.getByRole('radio', { name: 'in', exact: true }).check();
  await page.getByRole('group', { name: 'Temps imparti' }).getByLabel('Minutes').fill('10');
  await page.getByLabel('Jour').selectOption('2026-11-20');
  await page.getByRole('textbox', { name: 'Nom du WOD' }).fill('Box jump · hauteur max');
  expect(await publish()).toEqual({
    format: 'max',
    day: '2026-11-20',
    title: 'Box jump · hauteur max',
    duration_seconds: 600,
    max_unit: 'in',
    parts: posterParts('Box jump · hauteur max'),
  });

  await program.getByRole('link', { name: 'Ajouter un WOD' }).click();
  await expect(heading).toBeVisible();
  await page.getByRole('radio', { name: 'For Time' }).check();
  await fill(page, 'Nombre de séries', '5');
  const interval = page.getByRole('group', { name: 'Départ toutes les' });
  await interval.getByLabel('Minutes').fill('3');
  await interval.getByLabel('Secondes').fill('30');
  await addExercises(page, 'Double unders', 'Toes-to-bar', 'Box jumps');
  await fill(page, 'Reps, hommes, Double unders', '60');
  await scale(page, 'Double unders', 'Single unders');
  await fill(page, 'Reps en Scaled, hommes, Double unders', '120');
  await fill(page, 'Reps, hommes, Toes-to-bar', '20');
  // An exercise the lists do not have, created from the scaled version.
  await scale(page, 'Toes-to-bar', 'Créer un exercice…');
  await page.getByRole('textbox', { name: "Nom de l'exercice" }).fill('Knee tucks');
  await page.getByRole('button', { name: "Créer l'exercice" }).click();
  await expect(page.getByRole('combobox', { name: 'Exercice en Scaled, Toes-to-bar' })).toHaveValue(
    'name:Knee tucks',
  );
  await fill(page, 'Reps, hommes, Box jumps', '10');
  await fill(page, 'Hauteur, hommes, Box jumps', '30');
  await fill(page, 'Hauteur, femmes, Box jumps', '24');
  await scale(page, 'Box jumps');
  await fill(page, 'Hauteur en Scaled, hommes, Box jumps', '24');
  await fill(page, 'Hauteur en Scaled, femmes, Box jumps', '20');
  await page.getByLabel('Jour').selectOption('2026-11-20');
  const [series] = posterParts('5 séries for time');
  const [doubleUnders, toesToBar, boxJumps] = series?.exercises ?? [];
  expect(await publish()).toEqual({
    format: 'for_time',
    day: '2026-11-20',
    start_interval_seconds: 210,
    parts: [
      {
        rounds: 5,
        exercises: [doubleUnders, { ...toesToBar, scaled: { name: 'Knee tucks' } }, boxJumps],
      },
    ],
  });
});
