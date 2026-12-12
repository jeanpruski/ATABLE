import {
  defaultWeights,
  createMealSchedule,
  type Basket,
  type BasketLine,
  type GenerateOptions,
  type Ingredient,
  type Meal,
  type Product,
  type Recipe,
  type Stock,
  type Unit,
  type Weights,
} from '@atable/shared';

export function normalize(quantity: number, unit: Unit, base: Ingredient['unit']): number {
  const dimensions = { g: 'g', kg: 'g', ml: 'ml', l: 'ml', piece: 'piece' };
  if (!Number.isFinite(quantity) || quantity < 0 || dimensions[unit] !== base)
    throw new Error('Unités incompatibles ou quantité invalide.');
  return Math.round(quantity * (unit === 'kg' || unit === 'l' ? 1000 : 1) * 1000) / 1000;
}
const roundQ = (n: number) => Math.round(n * 1000) / 1000;
export function basketFor(
  meals: Pick<Meal, 'recipeId' | 'servings'>[],
  recipes: Recipe[],
  ingredients: Ingredient[],
  products: Product[],
  stock: Stock[],
): Basket {
  const byId = new Map(ingredients.map((i) => [i.id, i]));
  const required = new Map<string, { quantity: number; names: Set<string> }>();
  for (const meal of meals) {
    const recipe = recipes.find((r) => r.id === meal.recipeId);
    if (!recipe) continue;
    for (const ri of recipe.ingredients) {
      const ingredient = byId.get(ri.ingredientId);
      if (!ingredient) throw new Error(`Ingrédient inconnu : ${ri.ingredientId}`);
      const line = required.get(ingredient.id) ?? { quantity: 0, names: new Set<string>() };
      line.quantity = roundQ(
        line.quantity +
          (normalize(ri.quantity, ri.unit, ingredient.unit) * meal.servings) / recipe.portions,
      );
      line.names.add(recipe.name);
      required.set(ingredient.id, line);
    }
  }
  const lines: BasketLine[] = [];
  for (const [id, need] of required) {
    const ingredient = byId.get(id)!;
    const available = roundQ(
      stock.filter((s) => s.ingredientId === id).reduce((n, s) => n + s.quantity, 0),
    );
    const missing = roundQ(Math.max(0, need.quantity - available));
    const candidates = products.filter(
      (p) => p.ingredientId === id && p.priceCents !== null && p.packQuantity > 0,
    );
    candidates.sort((a, b) => {
      const costA = missing
        ? Math.ceil(missing / a.packQuantity) * a.priceCents!
        : a.priceCents! / a.packQuantity;
      const costB = missing
        ? Math.ceil(missing / b.packQuantity) * b.priceCents!
        : b.priceCents! / b.packQuantity;
      return costA - costB || a.packQuantity - b.packQuantity || a.id.localeCompare(b.id);
    });
    const product = candidates[0];
    const packQuantity = product?.packQuantity ?? 0;
    const packages = missing && packQuantity ? Math.ceil(missing / packQuantity) : 0;
    const bought = packages * packQuantity;
    lines.push({
      ingredientId: id,
      name: ingredient.name,
      aisle: ingredient.aisle,
      unit: ingredient.unit,
      required: need.quantity,
      available,
      stockUsed: Math.min(available, need.quantity),
      missing,
      productId: product?.id ?? null,
      packQuantity,
      packages,
      priceCents: product?.priceCents ?? null,
      totalCents: missing ? (product ? packages * product.priceCents! : null) : 0,
      consumedCents: product
        ? Math.round((need.quantity / product.packQuantity) * product.priceCents!)
        : null,
      remaining: roundQ(available + bought - need.quantity),
      purchasedRemaining: roundQ(Math.max(0, bought - missing)),
      recipeNames: [...need.names],
      source: product?.source ?? null,
    });
  }
  return {
    lines: lines.sort(
      (a, b) => a.aisle.localeCompare(b.aisle, 'fr') || a.name.localeCompare(b.name, 'fr'),
    ),
    totalCents: lines.reduce((n, l) => n + (l.totalCents ?? 0), 0),
    consumedCents: lines.reduce((n, l) => n + (l.consumedCents ?? 0), 0),
    unknownPrices: lines.filter((l) => l.totalCents === null).map((l) => l.name),
    wasteCents: lines.reduce(
      (n, l) =>
        n +
        (byId.get(l.ingredientId)!.shelfDays <= 10 && l.priceCents !== null
          ? Math.round((l.purchasedRemaining / l.packQuantity) * l.priceCents)
          : 0),
      0,
    ),
  };
}
const modeWeights: Record<string, Weights> = {
  economy: { economy: 60, pleasure: 10, diversity: 10, waste: 15, ease: 5 },
  pleasure: { economy: 15, pleasure: 50, diversity: 20, waste: 5, ease: 10 },
  express: { economy: 20, pleasure: 15, diversity: 10, waste: 10, ease: 45 },
  waste: { economy: 20, pleasure: 10, diversity: 10, waste: 50, ease: 10 },
  pantry: { economy: 50, pleasure: 10, diversity: 10, waste: 25, ease: 5 },
  roasted: { economy: 25, pleasure: 30, diversity: 10, waste: 15, ease: 20 },
};
export function scoreMenu(
  meals: Pick<Meal, 'recipeId' | 'servings'>[],
  recipes: Recipe[],
  basket: Basket,
  options: GenerateOptions,
  stock: Stock[],
): number {
  const selected = meals
    .map((m) => recipes.find((r) => r.id === m.recipeId))
    .filter((r): r is Recipe => !!r);
  if (!selected.length) return 0;
  const weights = options.weights ?? modeWeights[options.mode] ?? defaultWeights;
  const n = selected.length;
  const economy = 1 / (1 + basket.totalCents / options.budgetCents);
  const pleasure =
    selected.reduce(
      (s, r) =>
        s +
        Math.min(
          1,
          0.5 +
            (r.favorite ? 0.35 : 0) +
            (r.pleasure ? 0.1 : 0) +
            (options.mode === 'roasted' && r.tags.includes('Au four') ? 0.3 : 0),
        ),
      0,
    ) / n;
  const unique = new Set(selected.map((r) => r.id)).size / n;
  const mainCounts = new Map<string, number>();
  selected.forEach((r) => mainCounts.set(r.main, (mainCounts.get(r.main) ?? 0) + 1));
  const diversity = 0.5 * unique + 0.5 * Math.min(1, mainCounts.size / Math.min(n, 5));
  const priority = new Set([
    ...options.priority,
    ...stock.filter((s) => s.opened || s.expiresAt).map((s) => s.ingredientId),
  ]);
  const priorityUsed = priority.size
    ? basket.lines.filter((l) => priority.has(l.ingredientId)).length / priority.size
    : 1;
  const waste =
    0.65 / (1 + basket.wasteCents / Math.max(100, basket.totalCents)) + 0.35 * priorityUsed;
  const ease =
    selected.reduce((s, r) => s + 1 / (1 + r.prepMinutes / 15 + r.cookMinutes / 90), 0) / n;
  const sum = Object.values(weights).reduce((s, w) => s + w, 0);
  const repeatPenalty =
    Math.max(0, ...mainCounts.values()) > Math.max(2, Math.ceil(n * 0.45)) ? 0.08 : 0;
  return (
    (economy * weights.economy +
      pleasure * weights.pleasure +
      diversity * weights.diversity +
      waste * weights.waste +
      ease * weights.ease) /
      sum -
    repeatPenalty
  );
}
function hash(value: string, seed: number): number {
  let n = seed;
  for (const c of value) n = Math.imul(n ^ c.charCodeAt(0), 16777619);
  return n >>> 0;
}
export function generateMenu(
  options: GenerateOptions,
  recipes: Recipe[],
  ingredients: Ingredient[],
  products: Product[],
  stock: Stock[],
  locked: Meal[] = [],
): { meals: Meal[]; basket: Basket; score: number; warnings: string[]; reasons: string[] } {
  const slots: Meal[] = createMealSchedule(options).map(({ date, kind }) => {
    const old = locked.find((meal) => meal.date === date && meal.kind === kind);
    return old
      ? { ...old }
      : {
          id: `${date}-${kind}`,
          date,
          kind,
          type: 'recipe',
          recipeId: null,
          title: null,
          servings: options.people,
          locked: false,
          cooked: false,
        };
  });
  const matches = (r: Recipe) =>
    r.prepMinutes <= options.maxPrep &&
    r.cookMinutes <= options.maxCook &&
    !r.ingredients.some((i) => options.excluded.includes(i.ingredientId));
  const candidates = recipes
    .filter(matches)
    .sort((a, b) => hash(a.id, options.seed) - hash(b.id, options.seed));
  for (const slot of slots.filter((s) => s.locked && s.recipeId))
    if (!recipes.some((r) => r.id === slot.recipeId && matches(r)))
      throw new Error(
        'Un repas verrouillé contredit les exclusions ou les temps maximum. Déverrouillez-le ou adaptez les contraintes.',
      );
  if (!candidates.length)
    throw new Error(
      'Aucune recette ne respecte vos contraintes. Augmentez les temps ou retirez une exclusion.',
    );
  type State = { meals: Meal[]; score: number; veg: number; pleasure: number };
  let beam: State[] = [{ meals: [], score: 0, veg: 0, pleasure: 0 }];
  for (let index = 0; index < slots.length; index++) {
    const slot = slots[index]!;
    const next: State[] = [];
    for (const state of beam) {
      const choices = slot.locked
        ? [slot.recipeId ? recipes.find((r) => r.id === slot.recipeId)! : null]
        : candidates;
      for (const recipe of choices) {
        if (!slot.locked && recipe && state.meals.some((m) => m.recipeId === recipe.id)) continue;
        const meal = slot.locked ? slot : { ...slot, recipeId: recipe!.id };
        const meals = [...state.meals, meal];
        const veg = state.veg + Number(recipe?.vegetarian ?? false);
        const pleasure = state.pleasure + Number(recipe?.pleasure ?? false);
        const remaining = slots.length - index - 1;
        if (veg + remaining < options.minVegetarian || pleasure + remaining < options.minPleasure)
          continue;
        const basket = basketFor(
          meals.filter((m) => !m.cooked),
          recipes,
          ingredients,
          products,
          stock,
        );
        if (basket.unknownPrices.length) continue;
        // Partial-budget scaling compares beams at the same depth and reserves room for later meals.
        const score = scoreMenu(
          meals,
          recipes,
          basket,
          {
            ...options,
            budgetCents: Math.round((options.budgetCents * (index + 1)) / slots.length),
          },
          stock,
        );
        next.push({ meals, score, veg, pleasure });
      }
    }
    next.sort((a, b) => b.score - a.score);
    beam = next.slice(0, 18);
    if (!beam.length)
      throw new Error(
        'Aucun menu trouvé avec ces contraintes et des prix connus. Réduisez les minimums, le nombre de jours ou les exclusions.',
      );
  }
  // One-coordinate local improvement, preserving hard constraints and locked/cooked meals.
  let best = beam[0]!;
  for (let index = 0; index < best.meals.length; index++) {
    if (best.meals[index]!.locked) continue;
    for (const recipe of candidates) {
      if (best.meals.some((m, i) => i !== index && m.recipeId === recipe.id)) continue;
      const meals = best.meals.map((m, i) => (i === index ? { ...m, recipeId: recipe.id } : m));
      const selected = meals.map((m) => recipes.find((r) => r.id === m.recipeId));
      if (
        selected.filter((r) => r?.vegetarian).length < options.minVegetarian ||
        selected.filter((r) => r?.pleasure).length < options.minPleasure
      )
        continue;
      const basket = basketFor(
        meals.filter((m) => !m.cooked),
        recipes,
        ingredients,
        products,
        stock,
      );
      if (basket.unknownPrices.length) continue;
      const score = scoreMenu(meals, recipes, basket, options, stock);
      if (score > best.score) best = { ...best, meals, score };
    }
  }
  const basket = basketFor(
    best.meals.filter((m) => !m.cooked),
    recipes,
    ingredients,
    products,
    stock,
  );
  const warnings =
    basket.totalCents > options.budgetCents
      ? [
          `Le meilleur menu trouvé dépasse l'objectif de ${((basket.totalCents - options.budgetCents) / 100).toFixed(2).replace('.', ',')} €. Essayez moins de repas ou davantage de temps de préparation.`,
        ]
      : [];
  const reasons: string[] = [];
  const shared = basket.lines
    .filter(
      (l) =>
        l.recipeNames.length > 1 &&
        ingredients.find((i) => i.id === l.ingredientId)!.shelfDays <= 10,
    )
    .sort((a, b) => b.recipeNames.length - a.recipeNames.length)[0];
  if (shared)
    reasons.push(
      `${shared.name} est partagé entre ${shared.recipeNames.length} recettes pour mieux utiliser les paquets.`,
    );
  const used = basket.lines.filter((l) => l.stockUsed > 0);
  if (used.length)
    reasons.push(
      `${used.length} ingrédient${used.length > 1 ? 's' : ''} provien${used.length > 1 ? 'nent' : 't'} déjà de vos placards.`,
    );
  if (best.meals.some((m) => recipes.find((r) => r.id === m.recipeId)?.favorite))
    reasons.push('Vos recettes favorites ont été favorisées.');
  reasons.push(
    'Recherche heuristique par faisceau puis amélioration locale ; meilleur compromis trouvé, sans garantie d’optimum.',
  );
  return { meals: best.meals, basket, score: best.score, warnings, reasons };
}
