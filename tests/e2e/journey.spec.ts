import { expect, test } from '@playwright/test';
import { dragMeal } from './drag';
test('du compte au menu, aux achats et à la préparation', async ({ page }, testInfo) => {
  const email = `${testInfo.project.name}@example.test`;
  await page.goto('/');
  await expect(page.getByLabel('Adresse e-mail')).toBeVisible();
  const setup = page.getByRole('button', { name: 'Créer notre foyer' });
  if (await setup.isVisible()) {
    await page.getByLabel('Prénom', { exact: true }).fill('Jean');
    await page.getByLabel('Adresse e-mail').fill(email);
    await page.getByLabel('Mot de passe', { exact: true }).fill('mot-de-passe-fiable-12');
    await setup.click();
  } else {
    await page.getByLabel('Adresse e-mail').fill('chromium@example.test');
    await page.getByLabel('Mot de passe', { exact: true }).fill('mot-de-passe-fiable-12');
    await page.getByRole('button', { name: 'Se connecter', exact: true }).click();
  }
  await expect(page.getByText('Bonjour Jean')).toBeVisible();
  await page.getByRole('link', { name: 'Composer mes menus', exact: true }).click();
  const today = await page.evaluate(() =>
    new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' }).format(new Date()),
  );
  await expect(page.getByLabel('À partir du')).toHaveValue(today);
  await page.getByRole('button', { name: /^Demain/ }).click();
  expect(await page.getByLabel('À partir du').inputValue()).not.toBe(today);
  await page.getByRole('button', { name: /^Aujourd’hui/ }).click();
  await expect(page.getByLabel('À partir du')).toHaveValue(today);
  await page.getByLabel('À partir du').fill('2026-12-27');
  await page.getByLabel('Nombre de repas').fill('5');
  await page.getByLabel('Déjeuners', { exact: true }).check();
  await page.getByLabel('Repas végétariens minimum').fill('1');
  const preview = page.locator('.generation-preview');
  await expect(preview).toContainText('5 repas pour 2 personnes · 3 jours');
  await page.getByLabel('Premier repas', { exact: true }).selectOption('dinner');
  await expect(preview).toContainText('dimanche 27 décembre (dîner)');
  await page.getByLabel('Premier repas', { exact: true }).selectOption('lunch');
  await expect(preview).toContainText('mardi 29 décembre (déjeuner)');
  await preview.getByText('Voir les dates proposées', { exact: true }).click();
  await expect(preview.locator('li')).toHaveCount(5);
  await page.screenshot({
    path: `test-results/${testInfo.project.name}-generateur.png`,
    fullPage: true,
  });
  await page.getByRole('button', { name: 'Générer mes menus', exact: true }).click();
  await expect(page.locator('.modal')).toHaveCount(0);
  const calendar = page.getByRole('region', { name: 'Calendrier des menus' });
  await expect(calendar).toBeVisible();
  await expect(calendar.locator('.calendar-day')).toHaveCount(7);
  await expect(calendar.locator('time[datetime="2026-12-21"]')).toBeAttached();
  await expect(calendar.locator('.meal-row')).toHaveCount(2);
  await expect(
    page.getByRole('button', { name: 'Semaine précédente', exact: true }),
  ).toBeDisabled();
  await page.getByRole('button', { name: 'Semaine suivante', exact: true }).click();
  await expect(calendar.locator('time[datetime="2027-01-03"]')).toBeAttached();
  await expect(calendar.locator('.meal-row')).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Semaine suivante', exact: true })).toBeDisabled();
  const mobile = testInfo.project.name === 'mobile';
  const slot = (date: string, kind: string) =>
    calendar.locator(`.calendar-slot[data-date="${date}"][data-kind="${kind}"]`);
  const origin = slot('2026-12-28', 'lunch');
  const occupied = mobile ? slot('2026-12-28', 'dinner') : slot('2026-12-29', 'lunch');
  const originalMealName = await origin.getByRole('heading').innerText();
  const otherMealName = await occupied.getByRole('heading').innerText();
  const beforeMove = await (await page.request.get('/api/state')).json();
  await calendar.locator('.calendar-day:has(time[datetime="2026-12-28"])').scrollIntoViewIfNeeded();
  await dragMeal(
    page,
    origin.locator('.meal-drag-handle'),
    occupied,
    mobile,
    `test-results/${testInfo.project.name}-glisser.png`,
  );
  await expect(occupied.getByRole('heading')).toHaveText(originalMealName);
  await expect(origin.getByRole('heading')).toHaveText(otherMealName);
  const freeSlot = slot('2026-12-29', 'dinner');
  if (mobile) {
    const moveButton = occupied.getByRole('button', { name: 'Déplacer ce repas', exact: true });
    await moveButton.focus();
    await page.keyboard.press('Enter');
    await page.getByLabel('Nouvelle date').fill('2026-12-29');
    await page.getByLabel('Créneau de destination', { exact: true }).selectOption('dinner');
    await page.getByRole('button', { name: 'Déplacer le repas', exact: true }).click();
  } else {
    await calendar
      .locator('.calendar-day:has(time[datetime="2026-12-29"])')
      .scrollIntoViewIfNeeded();
    await dragMeal(
      page,
      occupied.locator('.meal-drag-handle'),
      freeSlot,
      false,
      `test-results/${testInfo.project.name}-deposer.png`,
    );
  }
  await expect(freeSlot.getByRole('heading')).toHaveText(originalMealName);
  await expect(occupied.getByRole('heading')).toHaveCount(0);
  const afterMove = await (await page.request.get('/api/state')).json();
  expect(afterMove.plan.meals).toHaveLength(5);
  expect(afterMove.basket.totalCents).toBe(beforeMove.basket.totalCents);
  expect(afterMove.inventory).toEqual(beforeMove.inventory);
  await page.reload();
  await page.getByRole('button', { name: 'Semaine suivante', exact: true }).click();
  await expect(freeSlot.getByRole('heading')).toHaveText(originalMealName);
  await freeSlot.getByRole('button', { name: 'Verrouiller', exact: true }).click();
  await expect(freeSlot.getByRole('button', { name: 'Déverrouiller', exact: true })).toBeVisible();
  const chooseMove = async () => {
    await freeSlot.getByRole('button', { name: 'Déplacer ce repas', exact: true }).click();
    await page.getByLabel('Nouvelle date').fill('2026-12-28');
    await page.getByLabel('Créneau de destination', { exact: true }).selectOption('lunch');
    await page.getByRole('button', { name: 'Échanger les repas', exact: true }).click();
    await expect(
      page.getByRole('dialog', { name: 'Déplacer un repas verrouillé ?', exact: true }),
    ).toBeVisible();
  };
  await chooseMove();
  await page.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(freeSlot.getByRole('heading')).toHaveText(originalMealName);
  await chooseMove();
  await page.getByRole('button', { name: 'Confirmer le déplacement', exact: true }).click();
  await expect(origin.getByRole('heading')).toHaveText(originalMealName);
  await expect(origin.getByRole('button', { name: 'Déverrouiller', exact: true })).toBeVisible();
  await origin.getByRole('button', { name: 'Déverrouiller', exact: true }).click();
  await expect(origin.getByRole('button', { name: 'Verrouiller', exact: true })).toBeVisible();
  const title = await calendar.locator('.meal-row').first().getByRole('heading').innerText();
  await calendar.locator('.meal-row').first().getByRole('heading').click();
  await expect(page.getByRole('dialog', { name: title, exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Fermer', exact: true }).click();
  await expect(page.locator('.toast')).toHaveCount(0);
  await page.screenshot({
    path: `test-results/${testInfo.project.name}-calendrier.png`,
    fullPage: true,
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(
    false,
  );
  await page.getByRole('button', { name: 'Début du menu', exact: true }).click();
  await expect(calendar.locator('time[datetime="2026-12-21"]')).toBeAttached();
  await page.getByRole('button', { name: 'Liste', exact: true }).click();
  await expect(page.locator('.meal-row')).toHaveCount(5);
  const original = await page.locator('.meal-row').first().getByRole('heading').innerText();
  await page
    .locator('.meal-row')
    .first()
    .getByRole('button', { name: 'Verrouiller', exact: true })
    .click();
  await expect(
    page.locator('.meal-row').first().getByRole('button', { name: 'Déverrouiller', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Régénérer mes menus', exact: true }).click();
  await expect(page.getByLabel('Nombre de repas')).toHaveValue('5');
  await expect(page.getByLabel('À partir du')).toHaveValue('2026-12-27');
  await page.getByRole('button', { name: 'Générer mes menus', exact: true }).click();
  await expect(page.locator('.modal')).toHaveCount(0);
  await expect(page.locator('.meal-row').first().getByRole('heading')).toHaveText(original);
  await page.getByRole('link', { name: 'Voir les courses', exact: true }).click();
  const checks = page.locator('.shopping-line input[type=checkbox]');
  await expect(checks.first()).toBeVisible();
  const count = await checks.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    const checkbox = checks.nth(i);
    if (!(await checkbox.isChecked())) await checkbox.check();
    await expect(checkbox).toBeEnabled();
  }
  await page.getByRole('button', { name: 'Valider mes achats', exact: true }).click();
  await page.getByRole('button', { name: 'Confirmer les achats', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Tout est déjà au placard.' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Tout est déjà au placard.' })).toBeVisible();
  await page.getByRole('link', { name: 'Menus', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Calendrier des menus' })).toBeVisible();
  await page.getByRole('button', { name: 'Liste', exact: true }).click();
  await page
    .locator('.meal-row')
    .first()
    .getByRole('button', { name: 'Cuisiné', exact: true })
    .click();
  await page.getByRole('button', { name: 'Confirmer la préparation', exact: true }).click();
  await expect(
    page.locator('.meal-row').first().getByText('Préparé', { exact: true }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Recettes', exact: true }).click();
  await page.getByRole('button', { name: 'Ma recette maison', exact: true }).click();
  await page.getByLabel('Nom', { exact: true }).fill('Tartine maison de test');
  await page.getByLabel('Quelques mots').fill('Une tartine de légumes toute simple.');
  await page.getByLabel('Ingrédient principal').fill('Courgettes');
  await page
    .getByLabel('Étapes (une par ligne)')
    .fill('Cuire les courgettes émincées à la poêle avec un peu d’eau.');
  await page.getByRole('button', { name: 'Enregistrer ma recette', exact: true }).click();
  await expect(page.locator('.modal')).toHaveCount(0);
  await page.getByRole('button', { name: 'Mes recettes', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Tartine maison de test', exact: true }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'À Table — Accueil' }).click();
  const photo = await page.request.get('/images/table.jpg');
  expect(photo.status()).toBe(200);
  expect(photo.headers()['content-type']).toContain('image/jpeg');
  await page.evaluate(async () => {
    const image = new Image();
    image.src = '/images/table.jpg';
    await image.decode();
  });
  await expect(page.locator('.toast')).toHaveCount(0);
  await page.screenshot({
    path: `test-results/${testInfo.project.name}-accueil.png`,
    fullPage: true,
  });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
});
