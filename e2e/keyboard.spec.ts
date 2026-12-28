import type { Page } from '@playwright/test';
import { mockCrossfitChallengeId, mockWods } from '../src/mocks/handlers';
import { expect, signInAt, test } from './fixtures';

/**
 * Presses Tab until the control named `name` has the focus and returns the
 * controls met on the way, in order. Each one shows the focus ring.
 */
async function tabTo(page: Page, name: string): Promise<string[]> {
  const met: string[] = [];
  for (let step = 0; step < 30; step += 1) {
    await page.keyboard.press('Tab');
    const focused = await page.evaluate(() => {
      const element = document.activeElement;
      if (!element || element === document.body) return undefined;
      // A field's own label, or the one around it (a sport's chip).
      const label =
        (element.id ? document.querySelector(`label[for="${element.id}"]`) : null) ??
        element.closest('label');
      return {
        // A control named apart from its text (a shortened label on a phone, a
        // card's title).
        name:
          element.getAttribute('aria-label') ??
          (
            document.getElementById(element.getAttribute('aria-labelledby') ?? '') ??
            label ??
            element
          ).textContent?.trim() ??
          '',
        // Not :focus while on a date field's own picker button, which the
        // browser rings itself.
        ring:
          !element.matches(':focus') && element.matches('input[type="date"]')
            ? 'solid 2px'
            : `${getComputedStyle(element).outlineStyle} ${getComputedStyle(element).outlineWidth}`,
      };
    });
    if (!focused) throw new Error(`The focus left the page after: ${met.join(' › ')}`);
    expect(focused.ring, `focus ring of "${focused.name}"`).toBe('solid 2px');
    // A date field keeps the focus across its parts (day, month, time).
    if (met.at(-1) !== focused.name) met.push(focused.name);
    if (focused.name === name) return met;
  }
  throw new Error(`"${name}" never got the focus; met: ${met.join(' › ')}`);
}

test('a user records an activity with the keyboard only', async ({ page, isMobile }) => {
  await signInAt(page, '/challenges');
  await expect(page.getByRole('heading', { level: 1, name: 'Défis' })).toBeVisible();

  // The main navigation comes first (the app name is shown from a tablet).
  expect(await tabTo(page, 'Activités')).toEqual(
    isMobile ? ['Défis', 'Activités'] : ['Olympish', 'Défis', 'Activités'],
  );
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Mes activités' })).toBeFocused();

  // The focus moved to the new page's title: Tab goes on with its content.
  expect(await tabTo(page, 'Ajouter une activité')).toEqual(['Ajouter une activité']);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Ajouter une activité' })).toBeFocused();
  // The form shows once its sports are loaded.
  await expect(page.getByRole('group', { name: 'Sport' })).toBeVisible();

  // The form, field after field: the sports are one stop, Space picks one.
  expect(await tabTo(page, 'Course')).toEqual(['Course']);
  await page.keyboard.press('Space');
  await expect(page.getByRole('radio', { name: 'Course' })).toBeChecked();
  expect(await tabTo(page, 'Date')).toEqual(['Date']);
  // The order of the date's parts (day, month, year) depends on the system:
  // the value is set directly, the field is still left with Tab.
  await page.getByLabel('Date', { exact: true }).fill('2026-11-19');
  expect(await tabTo(page, 'Heure de début')).toEqual(['Date', 'Heure de début']);
  // The time is typed on 24 hours: an hour, then its minutes.
  await page.keyboard.type('7');
  expect(await tabTo(page, 'Minutes de début')).toEqual(['Minutes de début']);
  await page.keyboard.type('30');
  expect(await tabTo(page, 'Minutes')).toEqual(['Heures', 'Minutes']);
  await page.keyboard.type('45');
  expect(await tabTo(page, 'Distance en kilomètres')).toEqual([
    'Secondes',
    'Distance en kilomètres',
  ]);
  await page.keyboard.type('8,2');
  // With a distance, the run takes an elevation gain, next in the order.
  expect(await tabTo(page, 'Dénivelé positif en mètres')).toEqual(['Dénivelé positif en mètres']);
  await page.keyboard.type('85');
  expect(await tabTo(page, "Enregistrer l'activité")).toEqual(["Enregistrer l'activité"]);
  const recording = page.waitForRequest(
    (request) => request.method() === 'POST' && request.url().endsWith('/api/v1/activities'),
  );
  await page.keyboard.press('Enter');

  expect((await recording).postDataJSON()).toMatchObject({
    sport_code: 'run',
    // 7:30 in Montréal.
    started_at: '2026-11-19T12:30:00.000Z',
    duration_seconds: 2700,
    distance_meters: 8200,
    elevation_gain_meters: 85,
  });
  await expect(page.getByText('Activité enregistrée.')).toBeVisible();
});

test('a creator builds a WOD in two parts with the keyboard only', async ({ page }) => {
  await signInAt(page, `/challenges/${mockCrossfitChallengeId}/program/new`);
  // The title also shows while the WODs load: only the form can be tabbed through.
  await expect(page.getByRole('radio', { name: 'AMRAP' })).toBeVisible();
  await tabTo(page, 'AMRAP');
  await page.keyboard.press('Space');
  await tabTo(page, 'Ajouter une partie avant les tours');
  await page.keyboard.press('Enter');

  // The focus goes to the title of the part added, then on with its content.
  await expect(page.getByRole('heading', { name: 'Partie 1' })).toBeFocused();
  await tabTo(page, '+ Ajouter un exercice');
  await page.keyboard.press('Enter');
  const sheet = page.getByRole('dialog', { name: 'Ajouter des exercices' });
  await expect(sheet.getByRole('checkbox', { name: 'Air bike' })).toBeVisible();
  await tabTo(page, 'Chercher un exercice');
  await page.keyboard.type('run');
  await tabTo(page, 'Run');
  await page.keyboard.press('Space');
  await tabTo(page, "Ajouter l'exercice");
  await page.keyboard.press('Enter');

  // Back on the button that opened the sheet, now closed.
  const first = page.getByRole('region', { name: 'Partie 1' });
  await expect(first.getByRole('button', { name: '+ Ajouter un exercice' })).toBeFocused();
  await expect(sheet).toBeHidden();
  await expect(first.getByRole('textbox', { name: 'Distance, hommes, Run' })).toBeVisible();
});

test('a participant validates a WOD with the keyboard only', async ({ page }) => {
  const wod = mockWods.find(({ scoring }) => scoring === 'set_times');
  if (!wod) throw new Error('No WOD with a time per set in the mocks');
  await signInAt(page, `/activities/new?from=${mockCrossfitChallengeId}&wod=${wod.id}`);
  await expect(page.getByRole('checkbox', { name: '5 séries for time' })).toBeChecked();
  for (const number of [1, 2, 3, 4, 5]) {
    await tabTo(page, `Série ${number}\u00a0: minutes`);
    await page.keyboard.type('2');
    expect(await tabTo(page, `Série ${number}\u00a0: secondes`)).toHaveLength(1);
    await page.keyboard.type('45');
  }
  await tabTo(page, 'Heures');
  await page.keyboard.type('1');
  await tabTo(page, 'Valider le WOD');
  const recording = page.waitForRequest(
    (request) => request.method() === 'POST' && request.url().endsWith('/api/v1/activities'),
  );
  await page.keyboard.press('Enter');

  expect((await recording).postDataJSON()).toMatchObject({
    duration_seconds: 3600,
    wod_results: [{ wod_id: wod.id, set_times: [165, 165, 165, 165, 165] }],
  });
  await expect(page).toHaveURL(`/challenges/${mockCrossfitChallengeId}/program`);
});
