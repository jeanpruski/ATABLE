import { describe, expect, it } from 'vitest';
import {
  generateSchema,
  recipeSchema,
  type Ingredient,
  type Product,
  type Recipe,
  type Stock,
} from '@atable/shared';
import { basketFor, generateMenu, normalize } from './index';
import { ingredients, products, recipes } from '../../../backend/src/catalog';
const feta: Ingredient = { id: 'feta', name: 'Feta', unit: 'g', aisle: 'Crèmerie', shelfDays: 7 };
const product: Product = {
  id: 'feta-200',
  ingredientId: 'feta',
  name: 'Feta',
  packQuantity: 200,
  priceCents: 200,
  store: 'Estimation',
  source: 'estimate',
  observedAt: '2026-12-12',
};
const recipe = (id: string, q: number, unit: 'g' | 'kg' = 'g'): Recipe => ({
  ...recipes[0]!,
  id,
  ingredients: [{ ingredientId: 'feta', quantity: q, unit }],
  portions: 2,
});
describe('unités et panier', () => {
  it('normalise les unités compatibles et refuse masse/volume', () => {
    expect(normalize(0.15, 'kg', 'g')).toBe(150);
    expect(normalize(0.2, 'l', 'ml')).toBe(200);
    expect(() => normalize(1, 'ml', 'g')).toThrow();
    expect(() => normalize(-1, 'g', 'g')).toThrow();
  });
  it('mutualise 150g et 50g dans un seul paquet de 200g', () => {
    const r = [recipe('a', 150), recipe('b', 0.05, 'kg')];
    const b = basketFor(
      [
        { recipeId: 'a', servings: 2 },
        { recipeId: 'b', servings: 2 },
      ],
      r,
      [feta],
      [product],
      [],
    );
    expect(b.totalCents).toBe(200);
    expect(b.lines[0]).toMatchObject({
      required: 200,
      packages: 1,
      remaining: 0,
      recipeNames: [r[0]!.name],
    });
  });
  it('distingue valeur consommée, montant payé et reste', () => {
    const b = basketFor(
      [{ recipeId: 'a', servings: 2 }],
      [recipe('a', 150)],
      [feta],
      [product],
      [],
    );
    expect(b).toMatchObject({ totalCents: 200, consumedCents: 150 });
    expect(b.lines[0]).toMatchObject({ remaining: 50, purchasedRemaining: 50 });
  });
  it('déduit les stocks avant l’arrondi des paquets et adapte les portions', () => {
    const stock: Stock[] = [
      {
        ingredientId: 'feta',
        quantity: 50,
        location: 'Réfrigérateur',
        expiresAt: null,
        opened: true,
      },
    ];
    const b = basketFor(
      [{ recipeId: 'a', servings: 4 }],
      [recipe('a', 150)],
      [feta],
      [product],
      stock,
    );
    expect(b.lines[0]).toMatchObject({ required: 300, missing: 250, packages: 2, remaining: 150 });
    expect(b.totalCents).toBe(400);
    expect(stock[0]!.quantity).toBe(50);
  });
  it('choisit le montant du panier plutôt que le prix au kilo', () => {
    const b = basketFor(
      [{ recipeId: 'a', servings: 2 }],
      [recipe('a', 150)],
      [feta],
      [product, { ...product, id: 'large', packQuantity: 1000, priceCents: 600 }],
      [],
    );
    expect(b.totalCents).toBe(200);
  });
  it('signale un prix inconnu sans inventer zéro euro', () => {
    const b = basketFor([{ recipeId: 'a', servings: 2 }], [recipe('a', 150)], [feta], [], []);
    expect(b.unknownPrices).toEqual(['Feta']);
    expect(b.lines[0]!.totalCents).toBeNull();
  });
  it('aucun achat si le stock couvre la recette', () => {
    const b = basketFor(
      [{ recipeId: 'a', servings: 2 }],
      [recipe('a', 150)],
      [feta],
      [],
      [
        {
          ingredientId: 'feta',
          quantity: 200,
          location: 'Réfrigérateur',
          expiresAt: null,
          opened: false,
        },
      ],
    );
    expect(b.totalCents).toBe(0);
    expect(b.unknownPrices).toEqual([]);
    expect(b.lines[0]!.remaining).toBe(50);
  });
});
describe('générateur', () => {
  it('fournit au moins 80 recettes valides avec des références complètes', () => {
    expect(recipes.length).toBeGreaterThanOrEqual(80);
    expect(new Set(recipes.map((r) => r.name)).size).toBe(recipes.length);
    for (const r of recipes) {
      expect(recipeSchema.safeParse(r).success).toBe(true);
      expect(r.ingredients.length).toBeGreaterThanOrEqual(5);
      for (const i of r.ingredients) {
        expect(ingredients.some((v) => v.id === i.ingredientId)).toBe(true);
        expect(products.some((p) => p.ingredientId === i.ingredientId)).toBe(true);
      }
    }
  });
  it('respecte les exclusions, les temps, les minimums et la diversité', () => {
    const options = generateSchema.parse({
      startDate: '2026-12-14',
      days: 7,
      excluded: ['poulet'],
      minVegetarian: 3,
      minPleasure: 2,
      maxPrep: 12,
      maxCook: 30,
    });
    const result = generateMenu(options, recipes, ingredients, products, []);
    const selected = result.meals.map((m) => recipes.find((r) => r.id === m.recipeId)!);
    expect(new Set(selected.map((r) => r.id)).size).toBe(7);
    expect(selected.filter((r) => r.vegetarian).length).toBeGreaterThanOrEqual(3);
    expect(selected.filter((r) => r.pleasure).length).toBeGreaterThanOrEqual(2);
    expect(
      selected.every(
        (r) =>
          r.prepMinutes <= 12 &&
          r.cookMinutes <= 30 &&
          !r.ingredients.some((i) => i.ingredientId === 'poulet'),
      ),
    ).toBe(true);
    expect(result.meals[0]!.date).toBe('2026-12-14');
    expect(result.meals[6]!.date).toBe('2026-12-20');
  });
  it('génère exactement le lot demandé, y compris le créneau de départ', () => {
    const options = generateSchema.parse({
      startDate: '2026-12-30',
      mealCount: 4,
      lunches: true,
      startMeal: 'dinner',
      minVegetarian: 1,
      minPleasure: 1,
    });
    const result = generateMenu(options, recipes, ingredients, products, []);
    expect(result.meals.map(({ date, kind }) => ({ date, kind }))).toEqual([
      { date: '2026-12-30', kind: 'dinner' },
      { date: '2026-12-31', kind: 'lunch' },
      { date: '2026-12-31', kind: 'dinner' },
      { date: '2027-01-01', kind: 'lunch' },
    ]);
  });
  it('conserve les repas verrouillés et ne modifie aucun stock', () => {
    const options = generateSchema.parse({
      startDate: '2026-12-14',
      days: 3,
      minVegetarian: 1,
      minPleasure: 0,
    });
    const locked = {
      id: 'locked',
      date: '2026-12-14',
      kind: 'dinner' as const,
      type: 'recipe' as const,
      recipeId: recipes[0]!.id,
      title: null,
      servings: 2,
      locked: true,
      cooked: false,
    };
    const stock: Stock[] = [
      {
        ingredientId: 'feta',
        quantity: 200,
        location: 'Réfrigérateur',
        expiresAt: null,
        opened: true,
      },
    ];
    const result = generateMenu(options, recipes, ingredients, products, stock, [locked]);
    expect(result.meals[0]).toEqual(locked);
    expect(stock[0]!.quantity).toBe(200);
  });
  it('explique un dépassement plutôt que de promettre le budget', () => {
    const result = generateMenu(
      generateSchema.parse({
        startDate: '2026-12-14',
        days: 2,
        budgetCents: 100,
        minVegetarian: 0,
        minPleasure: 0,
      }),
      recipes,
      ingredients,
      products,
      [],
    );
    expect(result.basket.totalCents).toBeGreaterThan(100);
    expect(result.warnings[0]).toContain('dépasse');
  });
  it('refuse une incompatibilité obligatoire sur un verrou', () => {
    const options = generateSchema.parse({
      startDate: '2026-12-14',
      days: 1,
      excluded: ['feta'],
      minVegetarian: 0,
      minPleasure: 0,
    });
    expect(() =>
      generateMenu(
        options,
        recipes,
        ingredients,
        products,
        [],
        [
          {
            id: 'a',
            date: options.startDate,
            kind: 'dinner',
            type: 'recipe',
            recipeId: recipes[0]!.id,
            title: null,
            servings: 2,
            locked: true,
            cooked: false,
          },
        ],
      ),
    ).toThrow('verrouillé');
  });
  it('valide les dates et la cohérence du nombre de repas', () => {
    expect(generateSchema.safeParse({ startDate: '2026-02-31' }).success).toBe(false);
    expect(
      generateSchema.safeParse({ startDate: '2026-12-14', days: 1, minVegetarian: 2 }).success,
    ).toBe(false);
  });
});
