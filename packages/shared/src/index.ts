import { z } from 'zod';
export {
  createMealSchedule,
  shiftISODate,
  suggestStartDate,
  nextMonday,
  type MealKind,
} from './planning';

export const unitSchema = z.enum(['g', 'kg', 'ml', 'l', 'piece']);
export type Unit = z.infer<typeof unitSchema>;
export type BaseUnit = 'g' | 'ml' | 'piece';
export const modeSchema = z.enum([
  'balanced',
  'economy',
  'pleasure',
  'express',
  'waste',
  'pantry',
  'roasted',
]);
export type Mode = z.infer<typeof modeSchema>;
export const modeLabels: Record<Mode, string> = {
  balanced: 'Équilibré',
  economy: 'Économique',
  pleasure: 'Plaisir',
  express: 'Express',
  waste: 'Anti-gaspillage',
  pantry: 'Fond de placard',
  roasted: 'Légumes au four',
};
export const aisles = [
  'Fruits et légumes',
  'Boucherie',
  'Poissonnerie',
  'Produits frais',
  'Crèmerie',
  'Épicerie',
  'Surgelés',
  'Boulangerie',
  'Autres',
] as const;
export interface Ingredient {
  id: string;
  name: string;
  unit: BaseUnit;
  aisle: string;
  shelfDays: number;
}
export interface Product {
  id: string;
  ingredientId: string;
  name: string;
  packQuantity: number;
  priceCents: number | null;
  store: string;
  source: 'estimate' | 'manual';
  observedAt: string;
}
export interface RecipeIngredient {
  ingredientId: string;
  quantity: number;
  unit: Unit;
}
export const recipeSchema = z.object({
  name: z.string().trim().min(3).max(120),
  description: z.string().trim().min(5).max(800),
  portions: z.number().int().min(1).max(12),
  prepMinutes: z.number().int().min(1).max(180),
  cookMinutes: z.number().int().min(0).max(600),
  ovenTemperature: z.number().int().min(50).max(300).nullable().default(null),
  difficulty: z.enum(['Facile', 'Intermédiaire']).default('Facile'),
  utensils: z.array(z.string().max(80)).min(1).max(12),
  seasons: z.array(z.number().int().min(1).max(12)).min(1).max(12),
  tags: z.array(z.string().trim().min(1).max(40)).min(1).max(12),
  main: z.string().trim().min(1).max(60),
  vegetarian: z.boolean(),
  pleasure: z.boolean(),
  storageDays: z.number().int().min(0).max(5),
  batchable: z.boolean(),
  ingredients: z
    .array(
      z.object({
        ingredientId: z.string().min(1).max(64),
        quantity: z.number().positive().max(100000),
        unit: unitSchema,
      }),
    )
    .min(1)
    .max(30),
  steps: z.array(z.string().trim().min(5).max(1000)).min(1).max(15),
});
export type RecipeInput = z.infer<typeof recipeSchema>;
export interface Recipe extends RecipeInput {
  id: string;
  householdId: string | null;
  favorite: boolean;
}
export interface Stock {
  ingredientId: string;
  quantity: number;
  location: string;
  expiresAt: string | null;
  opened: boolean;
}
export interface Meal {
  id: string;
  date: string;
  kind: 'lunch' | 'dinner';
  type: 'recipe' | 'free' | 'out';
  recipeId: string | null;
  title: string | null;
  servings: number;
  locked: boolean;
  cooked: boolean;
}
export const weightsSchema = z
  .object({
    economy: z.number().min(0).max(100),
    pleasure: z.number().min(0).max(100),
    diversity: z.number().min(0).max(100),
    waste: z.number().min(0).max(100),
    ease: z.number().min(0).max(100),
  })
  .refine(
    (w) => Object.values(w).reduce((a, b) => a + b, 0) > 0,
    'La somme des poids doit être positive.',
  );
export type Weights = z.infer<typeof weightsSchema>;
export const defaultWeights: Weights = {
  economy: 35,
  pleasure: 25,
  diversity: 15,
  waste: 15,
  ease: 10,
};
export const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (v) => !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v,
    'Date invalide.',
  );
export const moveMealSchema = z
  .object({
    mealId: z.string().min(1).max(64),
    from: z.object({
      date: dateSchema,
      kind: z.enum(['lunch', 'dinner']),
      recipeId: z.string().min(1).max(64).nullable(),
    }),
    to: z.object({ date: dateSchema, kind: z.enum(['lunch', 'dinner']) }),
    expectedTargetId: z.string().min(1).max(64).nullable(),
    confirmLocked: z.boolean().default(false),
  })
  .strict();
export type MoveMealInput = z.infer<typeof moveMealSchema>;
export type MealDestination = MoveMealInput['to'];
export const generateSchema = z
  .object({
    startDate: dateSchema,
    days: z.number().int().min(1).max(28).default(7),
    mealCount: z.number().int().min(1).max(28).optional(),
    startMeal: z.enum(['lunch', 'dinner']).optional(),
    people: z.number().int().min(1).max(8).default(2),
    lunches: z.boolean().default(false),
    dinners: z.boolean().default(true),
    budgetCents: z.number().int().min(100).max(200000).default(5000),
    maxPrep: z.number().int().min(1).max(180).default(15),
    maxCook: z.number().int().min(0).max(600).default(45),
    minVegetarian: z.number().int().min(0).max(28).default(2),
    minPleasure: z.number().int().min(0).max(28).default(1),
    excluded: z.array(z.string().max(64)).max(100).default([]),
    priority: z.array(z.string().max(64)).max(100).default([]),
    mode: modeSchema.default('balanced'),
    weights: weightsSchema.optional(),
    seed: z.number().int().min(0).max(2147483647).default(1),
  })
  .superRefine((v, ctx) => {
    const perDay = Number(v.lunches) + Number(v.dinners);
    const count = v.mealCount ?? v.days * perDay;
    if (!perDay) ctx.addIssue({ code: 'custom', message: 'Choisissez au moins un type de repas.' });
    if (count > 28)
      ctx.addIssue({ code: 'custom', message: 'Un lot peut contenir au maximum 28 repas.' });
    if (v.startMeal && !(v.startMeal === 'lunch' ? v.lunches : v.dinners))
      ctx.addIssue({
        code: 'custom',
        message: 'Le premier créneau doit faire partie des repas choisis.',
      });
    if (v.minVegetarian > count || v.minPleasure > count)
      ctx.addIssue({ code: 'custom', message: 'Les minimums dépassent le nombre de repas.' });
  })
  .transform((v) => {
    const perDay = Number(v.lunches) + Number(v.dinners);
    const mealCount = v.mealCount ?? v.days * perDay;
    const startMeal = v.startMeal ?? (v.lunches ? 'lunch' : 'dinner');
    const days = Math.ceil((mealCount + (perDay === 2 && startMeal === 'dinner' ? 1 : 0)) / perDay);
    return { ...v, mealCount, startMeal, days };
  });
export type GenerateOptions = z.infer<typeof generateSchema>;
export interface BasketLine {
  ingredientId: string;
  name: string;
  aisle: string;
  unit: BaseUnit;
  required: number;
  available: number;
  stockUsed: number;
  missing: number;
  productId: string | null;
  packQuantity: number;
  packages: number;
  priceCents: number | null;
  totalCents: number | null;
  consumedCents: number | null;
  remaining: number;
  purchasedRemaining: number;
  recipeNames: string[];
  source: 'estimate' | 'manual' | null;
}
export interface Basket {
  lines: BasketLine[];
  totalCents: number;
  consumedCents: number;
  unknownPrices: string[];
  wasteCents: number;
}
export interface Plan {
  id: string;
  options: GenerateOptions;
  meals: Meal[];
  warnings: string[];
  reasons: string[];
  score: number;
}
export interface ShoppingExtra {
  id: string;
  name: string;
  quantity: number;
  priceCents: number;
  checked: boolean;
}
export interface User {
  id: string;
  name: string;
  email: string;
  householdId: string;
}
export interface AppState {
  user: User;
  members: Pick<User, 'id' | 'name' | 'email'>[];
  recipes: Recipe[];
  ingredients: Ingredient[];
  products: Product[];
  inventory: Stock[];
  plan: Plan | null;
  basket: Basket;
  checked: string[];
  extras: ShoppingExtra[];
  purchases: { totalCents: number; count: number };
}
export const euro = (cents: number) =>
  new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(cents / 100);
export const quantityLabel = (q: number, u: BaseUnit) =>
  u === 'g' && q >= 1000
    ? `${+(q / 1000).toFixed(3)} kg`
    : u === 'ml' && q >= 1000
      ? `${+(q / 1000).toFixed(3)} l`
      : `${+q.toFixed(2)} ${u === 'piece' ? (q > 1 ? 'pièces' : 'pièce') : u}`;
