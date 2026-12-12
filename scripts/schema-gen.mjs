import { writeFileSync } from 'node:fs';
const tables = [
  `schema_migrations (id VARCHAR(64) PRIMARY KEY, applied_at VARCHAR(32) NOT NULL)`,
  `seed_versions (id VARCHAR(64) PRIMARY KEY)`,
  `households (id VARCHAR(64) PRIMARY KEY, name VARCHAR(120) NOT NULL, created_at VARCHAR(32) NOT NULL)`,
  `users (id VARCHAR(64) PRIMARY KEY, email VARCHAR(190) NOT NULL UNIQUE, name VARCHAR(100) NOT NULL, password_hash VARCHAR(256) NOT NULL, created_at VARCHAR(32) NOT NULL)`,
  `household_members (household_id VARCHAR(64) NOT NULL, user_id VARCHAR(64) NOT NULL UNIQUE, PRIMARY KEY (household_id,user_id), FOREIGN KEY (household_id) REFERENCES households(id), FOREIGN KEY (user_id) REFERENCES users(id))`,
  `sessions (token_hash VARCHAR(64) PRIMARY KEY, user_id VARCHAR(64) NOT NULL, expires_at VARCHAR(32) NOT NULL, FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE)`,
  `ingredients (id VARCHAR(64) PRIMARY KEY, name VARCHAR(120) NOT NULL, unit VARCHAR(10) NOT NULL, aisle VARCHAR(60) NOT NULL, shelf_days INTEGER NOT NULL CHECK (shelf_days >= 0))`,
  `ingredient_units (unit VARCHAR(10) PRIMARY KEY, base_unit VARCHAR(10) NOT NULL, factor INTEGER NOT NULL CHECK (factor > 0))`,
  `stores (id VARCHAR(64) PRIMARY KEY, name VARCHAR(120) NOT NULL)`,
  `products (id VARCHAR(64) PRIMARY KEY, ingredient_id VARCHAR(64) NOT NULL, name VARCHAR(160) NOT NULL, brand VARCHAR(100), pack_quantity REAL NOT NULL CHECK (pack_quantity > 0), store_id VARCHAR(64) NOT NULL, FOREIGN KEY (ingredient_id) REFERENCES ingredients(id), FOREIGN KEY (store_id) REFERENCES stores(id))`,
  `product_prices (id VARCHAR(64) PRIMARY KEY, product_id VARCHAR(64) NOT NULL, price_cents INTEGER NOT NULL CHECK (price_cents >= 0), observed_at VARCHAR(32) NOT NULL, source VARCHAR(24) NOT NULL, FOREIGN KEY (product_id) REFERENCES products(id), UNIQUE (product_id,observed_at))`,
  `household_product_prices (household_id VARCHAR(64) NOT NULL, product_id VARCHAR(64) NOT NULL, price_cents INTEGER NOT NULL CHECK (price_cents >= 0), updated_at VARCHAR(32) NOT NULL, PRIMARY KEY(household_id,product_id), FOREIGN KEY (household_id) REFERENCES households(id), FOREIGN KEY (product_id) REFERENCES products(id))`,
  `recipes (id VARCHAR(64) PRIMARY KEY, household_id VARCHAR(64), name VARCHAR(120) NOT NULL, data_json TEXT NOT NULL, FOREIGN KEY (household_id) REFERENCES households(id))`,
  `recipe_ingredients (recipe_id VARCHAR(64) NOT NULL, ingredient_id VARCHAR(64) NOT NULL, quantity REAL NOT NULL CHECK (quantity > 0), unit VARCHAR(10) NOT NULL, PRIMARY KEY (recipe_id,ingredient_id), FOREIGN KEY (recipe_id) REFERENCES recipes(id) ON DELETE CASCADE, FOREIGN KEY (ingredient_id) REFERENCES ingredients(id))`,
  `recipe_steps (recipe_id VARCHAR(64) NOT NULL, position INTEGER NOT NULL, instruction TEXT NOT NULL, PRIMARY KEY (recipe_id,position), FOREIGN KEY (recipe_id) REFERENCES recipes(id) ON DELETE CASCADE)`,
  `recipe_favorites (household_id VARCHAR(64) NOT NULL, recipe_id VARCHAR(64) NOT NULL, PRIMARY KEY (household_id,recipe_id), FOREIGN KEY (household_id) REFERENCES households(id), FOREIGN KEY (recipe_id) REFERENCES recipes(id) ON DELETE CASCADE)`,
  `recipe_ratings (recipe_id VARCHAR(64) NOT NULL, user_id VARCHAR(64) NOT NULL, rating INTEGER NOT NULL CHECK (rating >= 0 AND rating <= 4), feedback_json TEXT NOT NULL, updated_at VARCHAR(32) NOT NULL, PRIMARY KEY (recipe_id,user_id), FOREIGN KEY (recipe_id) REFERENCES recipes(id) ON DELETE CASCADE, FOREIGN KEY (user_id) REFERENCES users(id))`,
  `user_preferences (user_id VARCHAR(64) PRIMARY KEY, data_json TEXT NOT NULL, FOREIGN KEY (user_id) REFERENCES users(id))`,
  `meal_plans (id VARCHAR(64) PRIMARY KEY, household_id VARCHAR(64) NOT NULL UNIQUE, options_json TEXT NOT NULL, meta_json TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, FOREIGN KEY (household_id) REFERENCES households(id))`,
  `meal_plan_items (id VARCHAR(64) PRIMARY KEY, plan_id VARCHAR(64) NOT NULL, date VARCHAR(10) NOT NULL, kind VARCHAR(10) NOT NULL, type VARCHAR(12) NOT NULL, recipe_id VARCHAR(64), title VARCHAR(120), servings INTEGER NOT NULL CHECK (servings > 0), locked INTEGER NOT NULL DEFAULT 0, cooked INTEGER NOT NULL DEFAULT 0, UNIQUE (plan_id,date,kind), FOREIGN KEY (plan_id) REFERENCES meal_plans(id) ON DELETE CASCADE, FOREIGN KEY (recipe_id) REFERENCES recipes(id))`,
  `shopping_lists (id VARCHAR(64) PRIMARY KEY, household_id VARCHAR(64) NOT NULL UNIQUE, FOREIGN KEY (household_id) REFERENCES households(id))`,
  `shopping_list_items (list_id VARCHAR(64) NOT NULL, ingredient_id VARCHAR(64) NOT NULL, checked INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (list_id,ingredient_id), FOREIGN KEY (list_id) REFERENCES shopping_lists(id), FOREIGN KEY (ingredient_id) REFERENCES ingredients(id))`,
  `shopping_extras (id VARCHAR(64) PRIMARY KEY, list_id VARCHAR(64) NOT NULL, name VARCHAR(120) NOT NULL, quantity INTEGER NOT NULL CHECK (quantity > 0), price_cents INTEGER NOT NULL CHECK (price_cents >= 0), checked INTEGER NOT NULL DEFAULT 0, FOREIGN KEY (list_id) REFERENCES shopping_lists(id))`,
  `inventory (household_id VARCHAR(64) NOT NULL, ingredient_id VARCHAR(64) NOT NULL, quantity REAL NOT NULL CHECK (quantity >= 0), location VARCHAR(40) NOT NULL, expires_at VARCHAR(10), opened INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (household_id,ingredient_id), FOREIGN KEY (household_id) REFERENCES households(id), FOREIGN KEY (ingredient_id) REFERENCES ingredients(id))`,
  `inventory_movements (id VARCHAR(64) PRIMARY KEY, household_id VARCHAR(64) NOT NULL, ingredient_id VARCHAR(64) NOT NULL, quantity REAL NOT NULL, reason VARCHAR(24) NOT NULL, reference_id VARCHAR(64), created_at VARCHAR(32) NOT NULL, FOREIGN KEY (household_id) REFERENCES households(id), FOREIGN KEY (ingredient_id) REFERENCES ingredients(id))`,
  `purchases (id VARCHAR(64) PRIMARY KEY, household_id VARCHAR(64) NOT NULL, request_id VARCHAR(64) NOT NULL UNIQUE, total_cents INTEGER NOT NULL CHECK (total_cents >= 0), created_at VARCHAR(32) NOT NULL, FOREIGN KEY (household_id) REFERENCES households(id))`,
  `purchase_items (id VARCHAR(64) PRIMARY KEY, purchase_id VARCHAR(64) NOT NULL, ingredient_id VARCHAR(64), name VARCHAR(160) NOT NULL, quantity REAL NOT NULL, total_cents INTEGER NOT NULL CHECK (total_cents >= 0), FOREIGN KEY (purchase_id) REFERENCES purchases(id), FOREIGN KEY (ingredient_id) REFERENCES ingredients(id))`,
];
for (const dialect of ['sqlite', 'mysql']) {
  const statements = tables.map(
    (t) =>
      `CREATE TABLE IF NOT EXISTS ${dialect === 'mysql' ? t.replaceAll(' REAL ', ' DOUBLE ') : t}${dialect === 'mysql' ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci' : ''};`,
  );
  writeFileSync(`database/migrations/001_initial.${dialect}.sql`, statements.join('\n\n') + '\n');
}
