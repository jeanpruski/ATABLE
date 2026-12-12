import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createApp } from '../src/app';
import { connectDB, migrate, type DB } from '../src/db';
import { seed } from '../src/seed';
import { type AppState, type Meal } from '@atable/shared';
let db: DB;
let app: ReturnType<typeof createApp>;
let agent: ReturnType<typeof request.agent>;
const password = 'mot-de-passe-de-test-12';
beforeAll(async () => {
  if (process.env.ATABLE_TEST_MYSQL === '1') {
    // Explicit CI-only disposable database. Never use production .env credentials.
    if (process.env.CI !== 'true' || process.env.NODE_ENV === 'production')
      throw new Error('Les tests MySQL demandent le service jetable de CI.');
    process.env.DB_DRIVER = 'mysql';
    process.env.DB_HOST = '127.0.0.1';
    process.env.DB_PORT = '3306';
    process.env.DB_NAME = 'atable_ci';
    process.env.DB_USER = 'atable_ci';
    process.env.DB_PASSWORD = process.env.TEST_MYSQL_PASSWORD ?? '';
    // Copied directly from our disposable container, never fetched over MySQL.
    const trustedKey = await readFile('.data/ci-mysql-public-key.pem');
    db = await connectDB(undefined, trustedKey);
    const tables = await db.get<{ count: number }>(
      'SELECT COUNT(*) AS count FROM information_schema.tables WHERE table_schema = ?',
      ['atable_ci'],
    );
    if (Number(tables?.count) !== 0)
      throw new Error('La base MySQL de CI doit être neuve et vide. Aucun reset automatique.');
  } else {
    db = await connectDB(':memory:');
  }
  await migrate(db);
  await seed(db);
  app = createApp(db);
  agent = request.agent(app);
});
afterAll(async () => {
  if (db) await db.close();
});
const change = (method: 'post' | 'put' | 'patch' | 'delete', url: string, body: object = {}) =>
  agent[method](`/api${url}`).set('X-Atable-Request', '1').send(body);
const state = async () => {
  const response = await agent.get('/api/state').expect(200);
  return response.body as AppState;
};
const comparableBasket = (basket: AppState['basket']) => ({
  ...basket,
  lines: basket.lines.map((line) => ({ ...line, recipeNames: [...line.recipeNames].sort() })),
});
const moveInput = (
  meal: Meal,
  date: string,
  kind: Meal['kind'],
  target: Meal | undefined,
  confirmLocked = false,
) => ({
  mealId: meal.id,
  from: { date: meal.date, kind: meal.kind, recipeId: meal.recipeId },
  to: { date, kind },
  expectedTargetId: target?.id ?? null,
  confirmLocked,
});
describe.sequential('API privée et cycle menu → courses → stock → cuisine', () => {
  it('identifie la version réellement servie lors du contrôle de déploiement', async () => {
    vi.stubEnv('ATABLE_RELEASE', 'a'.repeat(40));
    try {
      await request(app)
        .get('/api/health')
        .expect(200, { status: 'ok', release: 'a'.repeat(40) });
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it('protège les données privées et les requêtes de sites tiers', async () => {
    await request(app).get('/api/state').expect(401);
    await request(app).post('/api/setup').send({}).expect(403);
    await request(app)
      .post('/api/login')
      .set('X-Atable-Request', '1')
      .set('Origin', 'https://site-tiers.test')
      .send({})
      .expect(403);
  });
  it('crée le premier compte sans inscription publique ultérieure', async () => {
    const response = await change('post', '/setup', {
      user: { name: 'Jean', email: 'jean@example.test', password },
    }).expect(201);
    expect(response.headers['set-cookie']?.[0]).toContain('HttpOnly');
    await change('post', '/setup', {
      user: { name: 'Intrus', email: 'intrus@example.test', password },
    }).expect(409);
    const u = await db.get<{ password_hash: string }>('SELECT password_hash FROM users');
    expect(u!.password_hash).not.toContain(password);
  });
  it('préserve le seed et démarre sans données fictives de foyer', async () => {
    await seed(db);
    const s = await state();
    expect(s.recipes.length).toBeGreaterThanOrEqual(80);
    expect(s.inventory).toEqual([]);
    expect(s.plan).toBeNull();
    expect(s.purchases).toEqual({ totalCents: 0, count: 0 });
  });
  it('partage le foyer avec un deuxième compte et limite à deux', async () => {
    await change('post', '/members', {
      name: 'Camille',
      email: 'camille@example.test',
      password,
    }).expect(201);
    await change('post', '/members', {
      name: 'Troisième',
      email: 'trois@example.test',
      password,
    }).expect(409);
    const other = request.agent(app);
    await other
      .post('/api/login')
      .set('X-Atable-Request', '1')
      .send({ email: 'camille@example.test', password })
      .expect(200);
    const second = await other.get('/api/state');
    expect(second.body.user.householdId).toBe((await state()).user.householdId);
  });
  it('persiste le nombre exact de repas et leurs dates, puis refuse les minimums impossibles', async () => {
    await change('post', '/plan/generate', {
      startDate: '2026-12-30',
      mealCount: 5,
      lunches: true,
      dinners: true,
      minVegetarian: 1,
    }).expect(200);
    const current = await state();
    expect(current.plan!.options).toMatchObject({ mealCount: 5, days: 3, startMeal: 'lunch' });
    expect(current.plan!.meals).toHaveLength(5);
    expect(current.plan!.meals.at(-1)).toMatchObject({ date: '2027-01-01', kind: 'lunch' });
    await change('post', '/plan/generate', {
      startDate: '2026-12-30',
      mealCount: 1,
      minVegetarian: 2,
    }).expect(400);
    expect((await state()).plan!.meals.map((meal) => meal.id)).toEqual(
      current.plan!.meals.map((meal) => meal.id),
    );
  });
  it('génère et persiste un menu sans déduire le stock', async () => {
    await change('put', '/inventory/feta', {
      quantity: 50,
      unit: 'g',
      location: 'Réfrigérateur',
      expiresAt: null,
      opened: true,
    }).expect(200);
    await change('post', '/plan/generate', {
      startDate: '2026-12-14',
      days: 3,
      minVegetarian: 1,
      minPleasure: 1,
    }).expect(200);
    const s = await state();
    expect(s.plan!.meals).toHaveLength(3);
    expect(s.basket.totalCents).toBeGreaterThan(0);
    expect(s.inventory[0]!.quantity).toBe(50);
    await change('put', '/inventory/feta', {
      quantity: 1,
      unit: 'ml',
      location: 'Réfrigérateur',
    }).expect(400);
  });
  it('échange deux repas sans toucher aux ingrédients, au stock ou au panier, et tolère une reprise réseau', async () => {
    const before = await state();
    const a = before.plan!.meals[0]!,
      b = before.plan!.meals[1]!;
    const body = moveInput(a, b.date, b.kind, b);
    await change('post', '/plan/move', body).expect(200);
    await change('post', '/plan/move', body).expect(200);
    const after = await state();
    expect(after.plan!.meals.find((meal) => meal.id === a.id)).toEqual({
      ...a,
      date: b.date,
      kind: b.kind,
    });
    expect(after.plan!.meals.find((meal) => meal.id === b.id)).toEqual({
      ...b,
      date: a.date,
      kind: a.kind,
    });
    expect(comparableBasket(after.basket)).toEqual(comparableBasket(before.basket));
    expect(after.inventory).toEqual(before.inventory);
    expect(after.plan!.meals).toHaveLength(3);
  });
  it('déplace sur un créneau libre, conserve l’identité et actualise la période', async () => {
    const before = await state();
    const source = before.plan!.meals[0]!;
    await change('post', '/plan/move', moveInput(source, '2027-01-02', 'lunch', undefined)).expect(
      200,
    );
    const after = await state();
    expect(after.plan!.meals.find((meal) => meal.id === source.id)).toEqual({
      ...source,
      date: '2027-01-02',
      kind: 'lunch',
    });
    expect(after.plan!.options).toMatchObject({
      startDate: '2026-12-15',
      days: 19,
      mealCount: 3,
      lunches: true,
      dinners: true,
    });
    expect(after.inventory).toEqual(before.inventory);
    expect(comparableBasket(after.basket)).toEqual(comparableBasket(before.basket));
  });
  it('refuse les positions périmées, un créneau modifié et les dates invalides sans réorganiser le menu', async () => {
    const before = await state();
    const a = before.plan!.meals[0]!,
      b = before.plan!.meals[1]!;
    await change('post', '/plan/move', {
      ...moveInput(a, b.date, b.kind, b),
      from: { date: '2020-01-01', kind: a.kind, recipeId: a.recipeId },
    }).expect(409);
    await change('post', '/plan/move', moveInput(a, b.date, b.kind, undefined)).expect(409);
    await change('post', '/plan/move', moveInput(a, '2027-02-31', 'dinner', undefined)).expect(400);
    expect((await state()).plan!.meals).toEqual(before.plan!.meals);
  });
  it('demande confirmation des verrous et les conserve avec les repas déplacés', async () => {
    let before = await state();
    const a = before.plan!.meals[0]!,
      b = before.plan!.meals[1]!;
    await change('patch', `/plan/items/${b.id}`, { locked: true }).expect(200);
    before = await state();
    const locked = before.plan!.meals.find((meal) => meal.id === b.id)!;
    await change('post', '/plan/move', moveInput(a, b.date, b.kind, locked)).expect(409);
    expect((await state()).plan!.meals).toEqual(before.plan!.meals);
    await change('post', '/plan/move', moveInput(a, b.date, b.kind, locked, true)).expect(200);
    let after = await state();
    expect(after.plan!.meals.find((meal) => meal.id === b.id)).toMatchObject({
      date: a.date,
      kind: a.kind,
      locked: true,
    });
    const movedLocked = after.plan!.meals.find((meal) => meal.id === b.id)!;
    await change(
      'post',
      '/plan/move',
      moveInput(movedLocked, '2027-01-03', 'dinner', undefined),
    ).expect(409);
    await change(
      'post',
      '/plan/move',
      moveInput(movedLocked, '2027-01-03', 'dinner', undefined, true),
    ).expect(200);
    after = await state();
    expect(after.plan!.meals.find((meal) => meal.id === b.id)).toMatchObject({
      date: '2027-01-03',
      kind: 'dinner',
      locked: true,
    });
    await change('patch', `/plan/items/${b.id}`, { locked: false }).expect(200);
  });
  it('refuse de cuisiner avec un stock insuffisant sans mouvement partiel', async () => {
    const s = await state();
    const count = (await db.get<{ count: number }>(
      'SELECT COUNT(*) AS count FROM inventory_movements',
    ))!.count;
    await change('post', `/plan/items/${s.plan!.meals[0]!.id}/cook`).expect(409);
    expect(
      (await db.get<{ count: number }>('SELECT COUNT(*) AS count FROM inventory_movements'))!.count,
    ).toBe(count);
  });
  it('enregistre les achats et reste idempotent après une reprise réseau', async () => {
    const s = await state();
    for (const line of s.basket.lines.filter((l) => l.missing > 0))
      await change('put', '/shopping/check', {
        ingredientId: line.ingredientId,
        checked: true,
      }).expect(200);
    const requestId = randomUUID();
    await Promise.all([
      change('post', '/shopping/purchase', { requestId }).expect(200),
      change('post', '/shopping/purchase', { requestId }).expect(200),
    ]);
    const after = await state();
    expect(after.purchases.count).toBe(1);
    expect(after.purchases.totalCents).toBe(s.basket.totalCents);
    expect(after.basket.totalCents).toBe(0);
    expect(after.inventory.length).toBeGreaterThan(1);
  });
  it('consomme un repas une seule fois même avec deux confirmations', async () => {
    const s = await state();
    const meal = s.plan!.meals[0]!;
    const before = (await db.get<{ count: number }>(
      'SELECT COUNT(*) AS count FROM inventory_movements WHERE reason=?',
      ['cooking'],
    ))!.count;
    await Promise.all([
      change('post', `/plan/items/${meal.id}/cook`).expect(200),
      change('post', `/plan/items/${meal.id}/cook`).expect(200),
    ]);
    const after = await state();
    expect(after.plan!.meals[0]!.cooked).toBe(true);
    const count = (await db.get<{ count: number }>(
      'SELECT COUNT(*) AS count FROM inventory_movements WHERE reason=?',
      ['cooking'],
    ))!.count;
    expect(count - before).toBe(s.recipes.find((r) => r.id === meal.recipeId)!.ingredients.length);
    await change('patch', `/plan/items/${meal.id}`, { locked: false }).expect(409);
  });
  it('ne déplace ni ne remplace un repas déjà préparé', async () => {
    const before = await state();
    const cooked = before.plan!.meals.find((meal) => meal.cooked)!,
      other = before.plan!.meals.find((meal) => !meal.cooked)!;
    await change(
      'post',
      '/plan/move',
      moveInput(cooked, '2027-01-04', 'dinner', undefined, true),
    ).expect(409);
    await change(
      'post',
      '/plan/move',
      moveInput(other, cooked.date, cooked.kind, cooked, true),
    ).expect(409);
    const after = await state();
    expect(after.plan!.meals).toEqual(before.plan!.meals);
    expect(after.inventory).toEqual(before.inventory);
  });
  it('enregistre les prix du foyer et les produits ajoutés', async () => {
    await change('put', '/prices/prod-feta', { priceCents: 349 }).expect(200);
    let s = await state();
    expect(s.products.find((p) => p.id === 'prod-feta')).toMatchObject({
      priceCents: 349,
      source: 'manual',
    });
    await change('post', '/shopping/extras', { name: 'Café', quantity: 2, priceCents: 350 }).expect(
      201,
    );
    s = await state();
    const extra = s.extras[0]!;
    await change('patch', `/shopping/extras/${extra.id}`, { checked: true }).expect(200);
    await change('post', '/shopping/purchase', { requestId: randomUUID() }).expect(200);
    s = await state();
    expect(s.extras).toHaveLength(0);
    expect(s.purchases.count).toBe(2);
  });
  it('isole toutes les ressources des autres foyers', async () => {
    const s = await state();
    const other = 'foyer-etranger';
    await db.run('INSERT INTO households (id,name,created_at) VALUES (?,?,?)', [
      other,
      'Autre foyer',
      new Date().toISOString(),
    ]);
    const sample = { ...s.recipes[0]!, name: 'Recette privée' };
    await db.run('INSERT INTO recipes (id,household_id,name,data_json) VALUES (?,?,?,?)', [
      'private-other',
      other,
      sample.name,
      JSON.stringify(sample),
    ]);
    await db.run(
      'INSERT INTO meal_plans (id,household_id,options_json,meta_json) VALUES (?,?,?,?)',
      [
        'foreign-plan',
        other,
        JSON.stringify(s.plan!.options),
        JSON.stringify({ score: 0, warnings: [], reasons: [] }),
      ],
    );
    await db.run(
      'INSERT INTO meal_plan_items (id,plan_id,date,kind,type,recipe_id,title,servings,locked,cooked) VALUES (?,?,?,?,?,?,?,?,?,?)',
      ['foreign-meal', 'foreign-plan', '2027-01-01', 'dinner', 'recipe', sample.id, null, 2, 0, 0],
    );
    await change('post', '/plan/move', {
      mealId: 'foreign-meal',
      from: { date: '2027-01-01', kind: 'dinner', recipeId: sample.id },
      to: { date: '2027-01-02', kind: 'dinner' },
      expectedTargetId: null,
    }).expect(404);
    await change('put', '/recipes/private-other/favorite', { favorite: true }).expect(404);
    await change('put', '/recipes/private-other', sample).expect(404);
    await change('patch', '/plan/items/inconnu', { locked: true }).expect(404);
    expect((await state()).recipes.some((r) => r.id === 'private-other')).toBe(false);
  });
  it('permet le CRUD personnel et refuse de modifier le catalogue commun', async () => {
    const s = await state();
    const input = { ...s.recipes[0]!, name: 'Ma recette de test' };
    const created = await change('post', '/recipes', input).expect(201);
    await change('put', `/recipes/${created.body.id}`, {
      ...input,
      name: 'Ma recette modifiée',
    }).expect(200);
    expect((await state()).recipes.some((r) => r.name === 'Ma recette modifiée')).toBe(true);
    await change('put', `/recipes/${s.recipes[0]!.id}`, input).expect(403);
    await change('delete', `/recipes/${created.body.id}`).expect(200);
  });
  it('déconnecte et refuse une ancienne session', async () => {
    await change('post', '/logout').expect(200);
    await agent.get('/api/state').expect(401);
    await change('post', '/login', { email: 'jean@example.test', password: 'incorrect' }).expect(
      401,
    );
  });
});
