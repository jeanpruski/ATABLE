import { type DB } from './db';
import { ingredients, products, recipes } from './catalog';
export async function seed(db: DB) {
  await db.transaction(async (tx) => {
    if (await tx.get('SELECT id FROM seed_versions WHERE id = ?', ['catalog-v1'])) return;
    await tx.run('INSERT INTO stores (id,name) VALUES (?,?)', ['estimate-fr', 'Estimation France']);
    for (const [unit, base, factor] of [
      ['g', 'g', 1],
      ['kg', 'g', 1000],
      ['ml', 'ml', 1],
      ['l', 'ml', 1000],
      ['piece', 'piece', 1],
    ])
      await tx.run('INSERT INTO ingredient_units (unit,base_unit,factor) VALUES (?,?,?)', [
        unit as string,
        base as string,
        factor as number,
      ]);
    for (const i of ingredients)
      await tx.run('INSERT INTO ingredients (id,name,unit,aisle,shelf_days) VALUES (?,?,?,?,?)', [
        i.id,
        i.name,
        i.unit,
        i.aisle,
        i.shelfDays,
      ]);
    for (const p of products) {
      await tx.run(
        'INSERT INTO products (id,ingredient_id,name,pack_quantity,store_id) VALUES (?,?,?,?,?)',
        [p.id, p.ingredientId, p.name, p.packQuantity, 'estimate-fr'],
      );
      await tx.run(
        'INSERT INTO product_prices (id,product_id,price_cents,observed_at,source) VALUES (?,?,?,?,?)',
        [`price-${p.id}`, p.id, p.priceCents, p.observedAt, p.source],
      );
    }
    for (const r of recipes) {
      await tx.run('INSERT INTO recipes (id,household_id,name,data_json) VALUES (?,?,?,?)', [
        r.id,
        null,
        r.name,
        JSON.stringify(r),
      ]);
      for (const i of r.ingredients)
        await tx.run(
          'INSERT INTO recipe_ingredients (recipe_id,ingredient_id,quantity,unit) VALUES (?,?,?,?)',
          [r.id, i.ingredientId, i.quantity, i.unit],
        );
      for (const [position, instruction] of r.steps.entries())
        await tx.run('INSERT INTO recipe_steps (recipe_id,position,instruction) VALUES (?,?,?)', [
          r.id,
          position,
          instruction,
        ]);
    }
    await tx.run('INSERT INTO seed_versions (id) VALUES (?)', ['catalog-v1']);
  });
}
