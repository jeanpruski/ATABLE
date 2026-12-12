import { randomUUID, timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import express, { type Request } from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import {
  dateSchema,
  generateSchema,
  recipeSchema,
  moveMealSchema,
  type User,
} from '@atable/shared';
import { basketFor, generateMenu, normalize } from '@atable/optimizer';
import { type DB } from './db';
import { movePlannedMeal } from './meal-moves';
import {
  cookieName,
  createSession,
  getUser,
  hashPassword,
  sessionToken,
  tokenHash,
  verifyPassword,
} from './auth';
import {
  catalog,
  HttpError,
  inventory,
  lockHousehold,
  moveStock,
  planFor,
  savePlan,
  saveRecipe,
  stateFor,
  usableStock,
} from './store';
const memberSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z
    .string()
    .email()
    .max(190)
    .transform((s) => s.toLowerCase()),
  password: z.string().min(12, 'Le mot de passe doit contenir au moins 12 caractères.').max(128),
});
const idSchema = z.string().min(1).max(64);
export function createApp(db: DB) {
  const app = express();
  app.disable('x-powered-by');
  if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          'img-src': ["'self'", 'data:'],
          'style-src': ["'self'", "'unsafe-inline'"],
          'script-src': ["'self'"],
          'font-src': ["'self'"],
          'connect-src': ["'self'"],
          ...(process.env.NODE_ENV === 'production' ? {} : { 'upgrade-insecure-requests': null }),
        },
      },
    }),
  );
  app.use(express.json({ limit: '150kb' }));
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use('/api', (req, res, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const origins = [process.env.APP_ORIGIN ?? 'http://localhost:5173'];
      if (process.env.NODE_ENV !== 'production')
        origins.push('http://127.0.0.1:5173', 'http://localhost:3001', 'http://127.0.0.1:3001');
      if (
        req.headers['x-atable-request'] !== '1' ||
        (req.headers.origin && !origins.includes(req.headers.origin))
      ) {
        res.status(403).json({ error: 'Origine de la requête refusée.' });
        return;
      }
    }
    next();
  });
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Trop de tentatives. Réessayez dans quelques minutes.' },
  });
  app.get('/api/health', async (_req, res) => {
    const migration = await db.get('SELECT id FROM schema_migrations WHERE id = ?', ['001']);
    if (!migration) throw new Error('Schéma de base absent.');
    res.json({
      status: 'ok',
      ...(process.env.ATABLE_RELEASE && /^[0-9a-f]{40}$/.test(process.env.ATABLE_RELEASE)
        ? { release: process.env.ATABLE_RELEASE }
        : {}),
    });
  });
  app.get('/api/session', async (req, res) => {
    const count = await db.get<{ count: number }>('SELECT COUNT(*) AS count FROM users');
    res.json({
      initialized: !!count?.count,
      requiresSetupToken: process.env.NODE_ENV === 'production',
      user: await getUser(db, req),
    });
  });
  app.post('/api/setup', authLimiter, async (req, res) => {
    const body = z
      .object({ user: memberSchema, token: z.string().max(256).optional() })
      .parse(req.body);
    if (process.env.NODE_ENV === 'production') {
      const expected = process.env.SETUP_TOKEN;
      if (!expected)
        throw new HttpError(
          503,
          'La création initiale doit être activée par la configuration du serveur.',
        );
      if (
        !body.token ||
        !timingSafeEqual(Buffer.from(tokenHash(body.token)), Buffer.from(tokenHash(expected)))
      )
        throw new HttpError(403, 'Clé de configuration invalide.');
    }
    const passwordHash = await hashPassword(body.user.password);
    const id = randomUUID();
    await db.transaction(async (tx) => {
      await tx.get(
        `SELECT id FROM seed_versions WHERE id=?${tx.dialect === 'mysql' ? ' FOR UPDATE' : ''}`,
        ['catalog-v1'],
      );
      if ((await tx.get<{ count: number }>('SELECT COUNT(*) AS count FROM users'))!.count)
        throw new HttpError(409, 'Le foyer est déjà créé. Connectez-vous.');
      const hid = randomUUID();
      await tx.run('INSERT INTO households (id,name,created_at) VALUES (?,?,?)', [
        hid,
        'Notre table',
        new Date().toISOString(),
      ]);
      await tx.run(
        'INSERT INTO users (id,name,email,password_hash,created_at) VALUES (?,?,?,?,?)',
        [id, body.user.name, body.user.email, passwordHash, new Date().toISOString()],
      );
      await tx.run('INSERT INTO household_members (household_id,user_id) VALUES (?,?)', [hid, id]);
      await tx.run('INSERT INTO shopping_lists (id,household_id) VALUES (?,?)', [
        randomUUID(),
        hid,
      ]);
    });
    await createSession(db, res, id);
    res.status(201).json({ ok: true });
  });
  app.post('/api/login', authLimiter, async (req, res) => {
    const body = z
      .object({
        email: z
          .string()
          .email()
          .max(190)
          .transform((s) => s.toLowerCase()),
        password: z.string().min(1).max(128),
      })
      .parse(req.body);
    const user = await db.get<{ id: string; password_hash: string }>(
      'SELECT id,password_hash FROM users WHERE email=?',
      [body.email],
    );
    // Fixed-cost check also for unknown accounts, to reduce account enumeration through timing.
    const valid = await verifyPassword(
      body.password,
      user?.password_hash ??
        '00000000000000000000000000000000:00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000',
    );
    if (!user || !valid) throw new HttpError(401, 'Adresse e-mail ou mot de passe incorrect.');
    await createSession(db, res, user.id);
    res.json({ ok: true });
  });
  app.post('/api/logout', async (req, res) => {
    const token = sessionToken(req);
    if (token) await db.run('DELETE FROM sessions WHERE token_hash=?', [tokenHash(token)]);
    res.clearCookie(cookieName, {
      path: '/',
      httpOnly: true,
      sameSite: 'strict',
      secure: process.env.NODE_ENV === 'production',
    });
    res.json({ ok: true });
  });
  app.use('/api', async (req, res, next) => {
    const user = await getUser(db, req);
    if (!user) {
      res.status(401).json({ error: 'Connectez-vous pour accéder au foyer.' });
      return;
    }
    res.locals.user = user;
    next();
  });
  const userOf = (res: express.Response) => res.locals.user as User;
  const mutate = async <T>(user: User, fn: (tx: DB) => Promise<T>) =>
    db.transaction(async (tx) => {
      await lockHousehold(tx, user.householdId);
      return fn(tx);
    });
  const recipeAccessible = async (tx: DB, id: string, user: User) => {
    const row = await tx.get<{ household_id: string | null }>(
      'SELECT household_id FROM recipes WHERE id=? AND (household_id IS NULL OR household_id=?)',
      [id, user.householdId],
    );
    if (!row) throw new HttpError(404, 'Recette introuvable.');
    return row;
  };
  app.get('/api/state', async (_req, res) => {
    const state = await db.transaction(async (tx) => {
      await lockHousehold(tx, userOf(res).householdId);
      return stateFor(tx, userOf(res));
    });
    res.json(state);
  });
  app.post('/api/members', async (req, res) => {
    const input = memberSchema.parse(req.body);
    const u = userOf(res);
    const password = await hashPassword(input.password);
    await mutate(u, async (tx) => {
      if (
        (await tx.get<{ count: number }>(
          'SELECT COUNT(*) AS count FROM household_members WHERE household_id=?',
          [u.householdId],
        ))!.count >= 2
      )
        throw new HttpError(409, 'Ce foyer possède déjà ses deux comptes.');
      if (await tx.get('SELECT id FROM users WHERE email=?', [input.email]))
        throw new HttpError(409, 'Cette adresse possède déjà un compte.');
      const id = randomUUID();
      await tx.run(
        'INSERT INTO users (id,name,email,password_hash,created_at) VALUES (?,?,?,?,?)',
        [id, input.name, input.email, password, new Date().toISOString()],
      );
      await tx.run('INSERT INTO household_members (household_id,user_id) VALUES (?,?)', [
        u.householdId,
        id,
      ]);
    });
    res.status(201).json({ ok: true });
  });
  app.post('/api/plan/generate', async (req, res) => {
    const options = generateSchema.parse(req.body);
    const u = userOf(res);
    await mutate(u, async (tx) => {
      const data = await catalog(tx, u.householdId);
      const old = await planFor(tx, u.householdId);
      const stock = usableStock(await inventory(tx, u.householdId));
      let result;
      try {
        result = generateMenu(
          options,
          data.recipes,
          data.ingredients,
          data.products,
          stock,
          old?.meals.filter((m) => m.locked || m.cooked).map((m) => ({ ...m, locked: true })) ?? [],
        );
      } catch (e) {
        throw new HttpError(422, e instanceof Error ? e.message : 'Génération impossible.');
      }
      await savePlan(tx, u.householdId, options, result.meals, result);
    });
    res.json({ ok: true });
  });
  app.patch('/api/plan/items/:id', async (req, res) => {
    const input = z
      .object({
        locked: z.boolean().optional(),
        recipeId: idSchema.nullable().optional(),
        type: z.enum(['recipe', 'free', 'out']).optional(),
        title: z.string().trim().min(1).max(120).nullable().optional(),
        servings: z.number().int().min(1).max(8).optional(),
      })
      .strict()
      .parse(req.body);
    const u = userOf(res);
    await mutate(u, async (tx) => {
      const plan = await planFor(tx, u.householdId);
      const meal = plan?.meals.find((m) => m.id === req.params.id);
      if (!meal || !plan) throw new HttpError(404, 'Repas introuvable.');
      if (meal.cooked) throw new HttpError(409, 'Un repas déjà préparé ne peut plus être modifié.');
      if (meal.locked && Object.keys(input).some((k) => k !== 'locked'))
        throw new HttpError(409, 'Déverrouillez ce repas avant de le modifier.');
      const updated = { ...meal, ...input };
      if (updated.type !== 'recipe') updated.recipeId = null;
      if (updated.type === 'recipe' && !updated.recipeId)
        throw new HttpError(400, 'Choisissez une recette.');
      if (updated.recipeId) await recipeAccessible(tx, updated.recipeId, u);
      await tx.run(
        'UPDATE meal_plan_items SET locked=?,recipe_id=?,type=?,title=?,servings=? WHERE id=?',
        [
          Number(updated.locked),
          updated.recipeId,
          updated.type,
          updated.title,
          updated.servings,
          meal.id,
        ],
      );
    });
    res.json({ ok: true });
  });
  app.post('/api/plan/move', async (req, res) => {
    const input = moveMealSchema.parse(req.body);
    const user = userOf(res);
    const result = await mutate(user, (tx) => movePlannedMeal(tx, user.householdId, input));
    res.json(result);
  });
  app.post('/api/plan/swap', async (req, res) => {
    const input = z.object({ first: idSchema, second: idSchema }).parse(req.body);
    const u = userOf(res);
    await mutate(u, async (tx) => {
      const plan = await planFor(tx, u.householdId);
      const a = plan?.meals.find((m) => m.id === input.first),
        b = plan?.meals.find((m) => m.id === input.second);
      if (!a || !b) throw new HttpError(404, 'Repas introuvable.');
      if (a.locked || b.locked || a.cooked || b.cooked)
        throw new HttpError(409, 'Déverrouillez les repas à déplacer.');
      if (a.id === b.id) return;
      // Swap content, preserving the unique date/kind slots.
      await tx.run('UPDATE meal_plan_items SET recipe_id=?,type=?,title=?,servings=? WHERE id=?', [
        b.recipeId,
        b.type,
        b.title,
        b.servings,
        a.id,
      ]);
      await tx.run('UPDATE meal_plan_items SET recipe_id=?,type=?,title=?,servings=? WHERE id=?', [
        a.recipeId,
        a.type,
        a.title,
        a.servings,
        b.id,
      ]);
    });
    res.json({ ok: true });
  });
  app.post('/api/plan/items/:id/cook', async (req, res) => {
    const u = userOf(res);
    await mutate(u, async (tx) => {
      const plan = await planFor(tx, u.householdId);
      const meal = plan?.meals.find((m) => m.id === req.params.id);
      if (!meal || !meal.recipeId) throw new HttpError(404, 'Repas introuvable.');
      if (meal.cooked) return;
      const data = await catalog(tx, u.householdId);
      const basket = basketFor(
        [meal],
        data.recipes,
        data.ingredients,
        data.products,
        usableStock(await inventory(tx, u.householdId)),
      );
      if (basket.lines.some((l) => l.missing > 0))
        throw new HttpError(
          409,
          'Stock insuffisant. Validez les courses ou corrigez le placard avant de confirmer la préparation.',
        );
      for (const line of basket.lines)
        await moveStock(tx, u.householdId, line.ingredientId, -line.required, 'cooking', meal.id);
      await tx.run('UPDATE meal_plan_items SET cooked=1,locked=1 WHERE id=?', [meal.id]);
    });
    res.json({ ok: true });
  });
  app.put('/api/inventory/:id', async (req, res) => {
    const input = z
      .object({
        quantity: z.number().min(0).max(1000000),
        unit: z.enum(['g', 'kg', 'ml', 'l', 'piece']),
        location: z.enum(['Réfrigérateur', 'Congélateur', 'Placard', 'Épices et condiments']),
        expiresAt: dateSchema.nullable().default(null),
        opened: z.boolean().default(false),
      })
      .parse(req.body);
    const u = userOf(res);
    await mutate(u, async (tx) => {
      const ingredient = await tx.get<{ unit: 'g' | 'ml' | 'piece' }>(
        'SELECT unit FROM ingredients WHERE id=?',
        [req.params.id as string],
      );
      if (!ingredient) throw new HttpError(404, 'Ingrédient inconnu.');
      let quantity;
      try {
        quantity = normalize(input.quantity, input.unit, ingredient.unit);
      } catch {
        throw new HttpError(400, 'L’unité choisie est incompatible avec cet ingrédient.');
      }
      const old = await tx.get<{ quantity: number }>(
        'SELECT quantity FROM inventory WHERE household_id=? AND ingredient_id=?',
        [u.householdId, req.params.id as string],
      );
      await moveStock(
        tx,
        u.householdId,
        req.params.id as string,
        quantity - (old?.quantity ?? 0),
        'adjustment',
        null,
      );
      await tx.run(
        'UPDATE inventory SET location=?,expires_at=?,opened=? WHERE household_id=? AND ingredient_id=?',
        [
          input.location,
          input.expiresAt,
          Number(input.opened),
          u.householdId,
          req.params.id as string,
        ],
      );
    });
    res.json({ ok: true });
  });
  app.put('/api/prices/:id', async (req, res) => {
    const input = z.object({ priceCents: z.number().int().min(0).max(1000000) }).parse(req.body);
    const u = userOf(res);
    await mutate(u, async (tx) => {
      if (!(await tx.get('SELECT id FROM products WHERE id=?', [req.params.id as string])))
        throw new HttpError(404, 'Produit inconnu.');
      await tx.run('DELETE FROM household_product_prices WHERE household_id=? AND product_id=?', [
        u.householdId,
        req.params.id as string,
      ]);
      await tx.run(
        'INSERT INTO household_product_prices (household_id,product_id,price_cents,updated_at) VALUES (?,?,?,?)',
        [u.householdId, req.params.id as string, input.priceCents, new Date().toISOString()],
      );
    });
    res.json({ ok: true });
  });
  app.put('/api/shopping/check', async (req, res) => {
    const input = z.object({ ingredientId: idSchema, checked: z.boolean() }).parse(req.body);
    const u = userOf(res);
    await mutate(u, async (tx) => {
      if (!(await tx.get('SELECT id FROM ingredients WHERE id=?', [input.ingredientId])))
        throw new HttpError(404, 'Ingrédient inconnu.');
      const list = (await tx.get<{ id: string }>(
        'SELECT id FROM shopping_lists WHERE household_id=?',
        [u.householdId],
      ))!;
      await tx.run('DELETE FROM shopping_list_items WHERE list_id=? AND ingredient_id=?', [
        list.id,
        input.ingredientId,
      ]);
      await tx.run(
        'INSERT INTO shopping_list_items (list_id,ingredient_id,checked) VALUES (?,?,?)',
        [list.id, input.ingredientId, Number(input.checked)],
      );
    });
    res.json({ ok: true });
  });
  app.post('/api/shopping/extras', async (req, res) => {
    const input = z
      .object({
        name: z.string().trim().min(1).max(120),
        quantity: z.number().int().min(1).max(100),
        priceCents: z.number().int().min(0).max(1000000),
      })
      .parse(req.body);
    const u = userOf(res);
    await mutate(u, async (tx) => {
      const list = (await tx.get<{ id: string }>(
        'SELECT id FROM shopping_lists WHERE household_id=?',
        [u.householdId],
      ))!;
      await tx.run(
        'INSERT INTO shopping_extras (id,list_id,name,quantity,price_cents) VALUES (?,?,?,?,?)',
        [randomUUID(), list.id, input.name, input.quantity, input.priceCents],
      );
    });
    res.status(201).json({ ok: true });
  });
  app.patch('/api/shopping/extras/:id', async (req, res) => {
    const input = z.object({ checked: z.boolean() }).parse(req.body);
    const u = userOf(res);
    await mutate(u, async (tx) => {
      await tx.run(
        'UPDATE shopping_extras SET checked=? WHERE id=? AND list_id IN (SELECT id FROM shopping_lists WHERE household_id=?)',
        [Number(input.checked), req.params.id as string, u.householdId],
      );
    });
    res.json({ ok: true });
  });
  app.delete('/api/shopping/extras/:id', async (req, res) => {
    const u = userOf(res);
    await mutate(u, async (tx) => {
      await tx.run(
        'DELETE FROM shopping_extras WHERE id=? AND list_id IN (SELECT id FROM shopping_lists WHERE household_id=?)',
        [req.params.id as string, u.householdId],
      );
    });
    res.json({ ok: true });
  });
  app.post('/api/shopping/purchase', async (req, res) => {
    const input = z.object({ requestId: z.string().uuid() }).parse(req.body);
    const u = userOf(res);
    await mutate(u, async (tx) => {
      const prior = await tx.get<{ household_id: string }>(
        'SELECT household_id FROM purchases WHERE request_id=?',
        [input.requestId],
      );
      if (prior) {
        if (prior.household_id !== u.householdId)
          throw new HttpError(409, 'Référence déjà utilisée.');
        return;
      }
      const state = await stateFor(tx, u);
      const lines = state.basket.lines.filter(
        (l) => state.checked.includes(l.ingredientId) && l.missing > 0,
      );
      const extras = state.extras.filter((e) => e.checked);
      if (!lines.length && !extras.length)
        throw new HttpError(400, 'Cochez les produits réellement achetés.');
      if (lines.some((l) => l.totalCents === null))
        throw new HttpError(400, 'Renseignez les prix inconnus avant validation.');
      const id = randomUUID();
      const total =
        lines.reduce((n, l) => n + l.totalCents!, 0) +
        extras.reduce((n, e) => n + e.quantity * e.priceCents, 0);
      await tx.run(
        'INSERT INTO purchases (id,household_id,request_id,total_cents,created_at) VALUES (?,?,?,?,?)',
        [id, u.householdId, input.requestId, total, new Date().toISOString()],
      );
      for (const line of lines) {
        const expired = state.inventory.find(
          (s) =>
            s.ingredientId === line.ingredientId &&
            s.expiresAt &&
            s.expiresAt <
              new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' }).format(new Date()),
        );
        if (expired)
          throw new HttpError(
            409,
            `Corrigez d’abord la date ou le stock de ${line.name} : un ancien lot est périmé.`,
          );
        await moveStock(
          tx,
          u.householdId,
          line.ingredientId,
          line.packages * line.packQuantity,
          'purchase',
          id,
        );
        await tx.run(
          'INSERT INTO purchase_items (id,purchase_id,ingredient_id,name,quantity,total_cents) VALUES (?,?,?,?,?,?)',
          [
            randomUUID(),
            id,
            line.ingredientId,
            line.name,
            line.packages * line.packQuantity,
            line.totalCents,
          ],
        );
      }
      for (const extra of extras) {
        await tx.run(
          'INSERT INTO purchase_items (id,purchase_id,ingredient_id,name,quantity,total_cents) VALUES (?,?,?,?,?,?)',
          [randomUUID(), id, null, extra.name, extra.quantity, extra.priceCents * extra.quantity],
        );
        await tx.run('DELETE FROM shopping_extras WHERE id=?', [extra.id]);
      }
      await tx.run(
        'DELETE FROM shopping_list_items WHERE list_id IN (SELECT id FROM shopping_lists WHERE household_id=?)',
        [u.householdId],
      );
    });
    res.json({ ok: true });
  });
  app.put('/api/recipes/:id/favorite', async (req, res) => {
    const input = z.object({ favorite: z.boolean() }).parse(req.body);
    const u = userOf(res);
    await mutate(u, async (tx) => {
      await recipeAccessible(tx, req.params.id as string, u);
      await tx.run('DELETE FROM recipe_favorites WHERE household_id=? AND recipe_id=?', [
        u.householdId,
        req.params.id as string,
      ]);
      if (input.favorite)
        await tx.run('INSERT INTO recipe_favorites (household_id,recipe_id) VALUES (?,?)', [
          u.householdId,
          req.params.id as string,
        ]);
    });
    res.json({ ok: true });
  });
  app.post('/api/recipes', async (req, res) => {
    const input = recipeSchema.parse(req.body);
    const u = userOf(res);
    const id = randomUUID();
    await mutate(u, async (tx) => {
      await saveRecipe(tx, id, u.householdId, input, true);
    });
    res.status(201).json({ id });
  });
  app.put('/api/recipes/:id', async (req, res) => {
    const input = recipeSchema.parse(req.body);
    const u = userOf(res);
    await mutate(u, async (tx) => {
      const row = await recipeAccessible(tx, req.params.id as string, u);
      if (row.household_id !== u.householdId)
        throw new HttpError(403, 'Dupliquez une recette du catalogue pour la personnaliser.');
      await saveRecipe(tx, req.params.id as string, u.householdId, input, false);
    });
    res.json({ ok: true });
  });
  app.delete('/api/recipes/:id', async (req, res) => {
    const u = userOf(res);
    await mutate(u, async (tx) => {
      const row = await recipeAccessible(tx, req.params.id as string, u);
      if (row.household_id !== u.householdId)
        throw new HttpError(403, 'Seules vos recettes personnelles peuvent être supprimées.');
      if (
        await tx.get('SELECT i.id FROM meal_plan_items i WHERE i.recipe_id=?', [
          req.params.id as string,
        ])
      )
        throw new HttpError(
          409,
          'Cette recette figure au menu. Remplacez-la avant de la supprimer.',
        );
      await tx.run('DELETE FROM recipes WHERE id=? AND household_id=?', [
        req.params.id as string,
        u.householdId,
      ]);
    });
    res.json({ ok: true });
  });
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Ressource introuvable.' });
  });
  const frontend = resolve('frontend/dist');
  if (existsSync(frontend)) {
    app.use(express.static(frontend, { index: false, maxAge: '1h' }));
    app.get('/{*path}', (_req, res) => {
      res.set('Cache-Control', 'no-cache').sendFile(resolve(frontend, 'index.html'));
    });
  }
  app.use((err: unknown, _req: Request, res: express.Response, _next: express.NextFunction) => {
    if (err instanceof z.ZodError) {
      res
        .status(400)
        .json({ error: err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join(' ') });
      return;
    }
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    if (err instanceof SyntaxError) {
      res.status(400).json({ error: 'Requête JSON invalide.' });
      return;
    }
    console.error('Erreur serveur', err instanceof Error ? err.name : 'inconnue');
    res.status(500).json({ error: 'Une erreur est survenue. Réessayez.' });
  });
  return app;
}
