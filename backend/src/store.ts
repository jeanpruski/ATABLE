import { randomUUID } from 'node:crypto';
import {
  type AppState,
  type Ingredient,
  type Meal,
  type Plan,
  type Product,
  type Recipe,
  type RecipeInput,
  type Stock,
  type User,
  type GenerateOptions,
} from '@atable/shared';
import { basketFor, normalize } from '@atable/optimizer';
import { type DB } from './db';
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export const today = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' }).format(new Date());
export const usableStock = (stock: Stock[]) =>
  stock.filter((s) => !s.expiresAt || s.expiresAt >= today());
export async function lockHousehold(db: DB, id: string) {
  await db.get(
    `SELECT id FROM households WHERE id=?${db.dialect === 'mysql' ? ' FOR UPDATE' : ''}`,
    [id],
  );
}
export async function catalog(db: DB, householdId: string) {
  const ingredients = await db.all<Ingredient>(
    'SELECT id,name,unit,aisle,shelf_days AS shelfDays FROM ingredients',
  );
  const products = await db.all<Product>(
    `SELECT p.id,p.ingredient_id AS ingredientId,p.name,p.pack_quantity AS packQuantity,COALESCE(h.price_cents,pp.price_cents) AS priceCents,s.name AS store,CASE WHEN h.price_cents IS NOT NULL THEN 'manual' ELSE pp.source END AS source,COALESCE(h.updated_at,pp.observed_at) AS observedAt FROM products p JOIN stores s ON s.id=p.store_id LEFT JOIN product_prices pp ON pp.product_id=p.id AND pp.observed_at=(SELECT MAX(p2.observed_at) FROM product_prices p2 WHERE p2.product_id=p.id) LEFT JOIN household_product_prices h ON h.product_id=p.id AND h.household_id=?`,
    [householdId],
  );
  const favorites = new Set(
    (
      await db.all<{ recipe_id: string }>(
        'SELECT recipe_id FROM recipe_favorites WHERE household_id=?',
        [householdId],
      )
    ).map((r) => r.recipe_id),
  );
  const rows = await db.all<{ id: string; household_id: string | null; data_json: string }>(
    'SELECT id,household_id,data_json FROM recipes WHERE household_id IS NULL OR household_id=? ORDER BY name',
    [householdId],
  );
  const recipes: Recipe[] = rows.map((r) => ({
    ...(JSON.parse(r.data_json) as Recipe),
    id: r.id,
    householdId: r.household_id,
    favorite: favorites.has(r.id),
  }));
  return { recipes, ingredients, products };
}
export async function inventory(db: DB, householdId: string): Promise<Stock[]> {
  const rows = await db.all<Stock>(
    'SELECT ingredient_id AS ingredientId,quantity,location,expires_at AS expiresAt,opened FROM inventory WHERE household_id=?',
    [householdId],
  );
  return rows.map((r) => ({ ...r, opened: !!r.opened }));
}
export async function planFor(db: DB, householdId: string): Promise<Plan | null> {
  const row = await db.get<{ id: string; options_json: string; meta_json: string }>(
    'SELECT id,options_json,meta_json FROM meal_plans WHERE household_id=?',
    [householdId],
  );
  if (!row) return null;
  const rows = await db.all<Meal>(
    'SELECT id,date,kind,type,recipe_id AS recipeId,title,servings,locked,cooked FROM meal_plan_items WHERE plan_id=? ORDER BY date,kind DESC',
    [row.id],
  );
  return {
    id: row.id,
    options: JSON.parse(row.options_json) as GenerateOptions,
    ...(JSON.parse(row.meta_json) as Pick<Plan, 'score' | 'warnings' | 'reasons'>),
    meals: rows.map((r) => ({ ...r, locked: !!r.locked, cooked: !!r.cooked })),
  };
}
export async function savePlan(
  db: DB,
  householdId: string,
  options: GenerateOptions,
  meals: Meal[],
  meta: Pick<Plan, 'score' | 'warnings' | 'reasons'>,
) {
  const old = await planFor(db, householdId);
  const id = old?.id ?? randomUUID();
  if (old) {
    await db.run('UPDATE meal_plans SET options_json=?,meta_json=?,version=version+1 WHERE id=?', [
      JSON.stringify(options),
      JSON.stringify(meta),
      id,
    ]);
    await db.run('DELETE FROM meal_plan_items WHERE plan_id=?', [id]);
  } else
    await db.run(
      'INSERT INTO meal_plans (id,household_id,options_json,meta_json) VALUES (?,?,?,?)',
      [id, householdId, JSON.stringify(options), JSON.stringify(meta)],
    );
  for (const meal of meals)
    await db.run(
      'INSERT INTO meal_plan_items (id,plan_id,date,kind,type,recipe_id,title,servings,locked,cooked) VALUES (?,?,?,?,?,?,?,?,?,?)',
      [
        meal.id.includes('-lunch') || meal.id.includes('-dinner') ? randomUUID() : meal.id,
        id,
        meal.date,
        meal.kind,
        meal.type,
        meal.recipeId,
        meal.title,
        meal.servings,
        Number(meal.locked),
        Number(meal.cooked),
      ],
    );
  // A new plan gets fresh checkboxes. Cooked slots are retained by the caller.
  await db.run(
    'DELETE FROM shopping_list_items WHERE list_id IN (SELECT id FROM shopping_lists WHERE household_id=?)',
    [householdId],
  );
}
export async function saveRecipe(
  db: DB,
  id: string,
  householdId: string,
  input: RecipeInput,
  create: boolean,
) {
  const all = await db.all<Ingredient>('SELECT id,unit FROM ingredients');
  const seen = new Set<string>();
  for (const i of input.ingredients) {
    const ingredient = all.find((a) => a.id === i.ingredientId);
    if (!ingredient || seen.has(i.ingredientId))
      throw new HttpError(400, 'Ingrédient inconnu ou présent deux fois.');
    normalize(i.quantity, i.unit, ingredient.unit);
    seen.add(i.ingredientId);
  }
  if (create)
    await db.run('INSERT INTO recipes (id,household_id,name,data_json) VALUES (?,?,?,?)', [
      id,
      householdId,
      input.name,
      JSON.stringify(input),
    ]);
  else {
    await db.run('UPDATE recipes SET name=?,data_json=? WHERE id=? AND household_id=?', [
      input.name,
      JSON.stringify(input),
      id,
      householdId,
    ]);
    await db.run('DELETE FROM recipe_ingredients WHERE recipe_id=?', [id]);
    await db.run('DELETE FROM recipe_steps WHERE recipe_id=?', [id]);
  }
  for (const i of input.ingredients)
    await db.run(
      'INSERT INTO recipe_ingredients (recipe_id,ingredient_id,quantity,unit) VALUES (?,?,?,?)',
      [id, i.ingredientId, i.quantity, i.unit],
    );
  for (const [index, step] of input.steps.entries())
    await db.run('INSERT INTO recipe_steps (recipe_id,position,instruction) VALUES (?,?,?)', [
      id,
      index,
      step,
    ]);
}
export async function stateFor(db: DB, user: User): Promise<AppState> {
  const data = await catalog(db, user.householdId);
  const stock = await inventory(db, user.householdId);
  const plan = await planFor(db, user.householdId);
  const basket = basketFor(
    plan?.meals.filter((m) => m.type === 'recipe' && !m.cooked) ?? [],
    data.recipes,
    data.ingredients,
    data.products,
    usableStock(stock),
  );
  const checked = await db.all<{ ingredient_id: string }>(
    'SELECT i.ingredient_id FROM shopping_list_items i JOIN shopping_lists l ON l.id=i.list_id WHERE l.household_id=? AND i.checked=1',
    [user.householdId],
  );
  const extras = await db.all<AppState['extras'][number]>(
    'SELECT e.id,e.name,e.quantity,e.price_cents AS priceCents,e.checked FROM shopping_extras e JOIN shopping_lists l ON l.id=e.list_id WHERE l.household_id=? ORDER BY e.name',
    [user.householdId],
  );
  const members = await db.all<AppState['members'][number]>(
    'SELECT u.id,u.name,u.email FROM users u JOIN household_members m ON m.user_id=u.id WHERE m.household_id=?',
    [user.householdId],
  );
  const purchases = await db.get<{ totalCents: number; count: number }>(
    'SELECT COALESCE(SUM(total_cents),0) AS totalCents,COUNT(*) AS count FROM purchases WHERE household_id=?',
    [user.householdId],
  );
  return {
    user,
    members,
    ...data,
    inventory: stock,
    plan,
    basket,
    checked: checked.map((c) => c.ingredient_id),
    extras: extras.map((e) => ({ ...e, checked: !!e.checked })),
    purchases: purchases ?? { totalCents: 0, count: 0 },
  };
}
export async function moveStock(
  db: DB,
  householdId: string,
  ingredientId: string,
  delta: number,
  reason: string,
  reference: string | null,
) {
  const previous = await db.get<{ quantity: number }>(
    'SELECT quantity FROM inventory WHERE household_id=? AND ingredient_id=?',
    [householdId, ingredientId],
  );
  const quantity = Math.round(((previous?.quantity ?? 0) + delta) * 1000) / 1000;
  if (quantity < 0)
    throw new HttpError(
      409,
      'Stock insuffisant. Corrigez le placard ou validez les courses avant de confirmer la préparation.',
    );
  if (previous)
    await db.run('UPDATE inventory SET quantity=? WHERE household_id=? AND ingredient_id=?', [
      quantity,
      householdId,
      ingredientId,
    ]);
  else
    await db.run(
      'INSERT INTO inventory (household_id,ingredient_id,quantity,location,expires_at,opened) VALUES (?,?,?,?,?,?)',
      [householdId, ingredientId, quantity, 'Placard', null, 0],
    );
  await db.run(
    'INSERT INTO inventory_movements (id,household_id,ingredient_id,quantity,reason,reference_id,created_at) VALUES (?,?,?,?,?,?,?)',
    [randomUUID(), householdId, ingredientId, delta, reason, reference, new Date().toISOString()],
  );
}
