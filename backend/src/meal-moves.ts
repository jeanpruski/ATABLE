import type { MoveMealInput } from '@atable/shared';
import type { DB } from './db';
import { HttpError, planFor } from './store';

// The caller must own the household lock and transaction used by all plan mutations.
export async function movePlannedMeal(db: DB, householdId: string, input: MoveMealInput) {
  const plan = await planFor(db, householdId);
  const source = plan?.meals.find((meal) => meal.id === input.mealId);
  if (!plan || !source) throw new HttpError(404, 'Repas introuvable.');
  if (source.cooked) throw new HttpError(409, 'Un repas déjà préparé ne peut plus être déplacé.');
  // Retrying an already applied move must not exchange the meals a second time.
  if (source.date === input.to.date && source.kind === input.to.kind)
    return { ok: true, swapped: false, unchanged: true };
  if (
    source.date !== input.from.date ||
    source.kind !== input.from.kind ||
    source.recipeId !== input.from.recipeId
  )
    throw new HttpError(
      409,
      'Ce repas a changé sur un autre appareil. Le calendrier a été actualisé ; recommencez le déplacement.',
    );
  const target = plan.meals.find(
    (meal) => meal.date === input.to.date && meal.kind === input.to.kind,
  );
  if ((target?.id ?? null) !== input.expectedTargetId)
    throw new HttpError(
      409,
      'Le créneau de destination a changé. Le calendrier a été actualisé ; choisissez-le à nouveau.',
    );
  if (target?.cooked)
    throw new HttpError(
      409,
      'Le repas de destination a déjà été préparé. Choisissez un autre créneau.',
    );
  if ((source.locked || target?.locked) && !input.confirmLocked)
    throw new HttpError(
      409,
      'Confirmez le déplacement des repas verrouillés. Leurs verrous seront conservés.',
    );

  // Park one row inside this transaction to preserve the unique (plan,date,kind) key.
  // This sentinel is never committed or visible to other household operations.
  await db.run('UPDATE meal_plan_items SET date=? WHERE id=? AND plan_id=?', [
    '__moving__',
    source.id,
    plan.id,
  ]);
  if (target)
    await db.run('UPDATE meal_plan_items SET date=?,kind=? WHERE id=? AND plan_id=?', [
      source.date,
      source.kind,
      target.id,
      plan.id,
    ]);
  await db.run('UPDATE meal_plan_items SET date=?,kind=? WHERE id=? AND plan_id=?', [
    input.to.date,
    input.to.kind,
    source.id,
    plan.id,
  ]);
  const meals = plan.meals
    .map((meal) =>
      meal.id === source.id
        ? { ...meal, ...input.to }
        : meal.id === target?.id
          ? { ...meal, date: source.date, kind: source.kind }
          : meal,
    )
    .sort((a, b) => a.date.localeCompare(b.date) || (a.kind === 'lunch' ? -1 : 1));
  const start = meals[0]!;
  const end = meals.at(-1)!;
  const days = Math.round((Date.parse(end.date) - Date.parse(start.date)) / 86400000) + 1;
  const options = {
    ...plan.options,
    startDate: start.date,
    startMeal: start.kind,
    days,
    mealCount: meals.length,
    lunches: meals.some((meal) => meal.kind === 'lunch'),
    dinners: meals.some((meal) => meal.kind === 'dinner'),
  };
  await db.run(
    'UPDATE meal_plans SET options_json=?,version=version+1 WHERE id=? AND household_id=?',
    [JSON.stringify(options), plan.id, householdId],
  );
  return { ok: true, swapped: !!target, unchanged: false };
}
