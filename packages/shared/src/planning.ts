export type MealKind = 'lunch' | 'dinner';
export interface ScheduleOptions {
  startDate: string;
  days?: number;
  mealCount?: number;
  lunches: boolean;
  dinners: boolean;
  startMeal?: MealKind;
}
export function shiftISODate(date: string, days: number): string {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}
export function createMealSchedule(options: ScheduleOptions): { date: string; kind: MealKind }[] {
  const kinds = (['lunch', 'dinner'] as const).filter((kind) =>
    kind === 'lunch' ? options.lunches : options.dinners,
  );
  if (!kinds.length) return [];
  const count = options.mealCount ?? (options.days ?? 7) * kinds.length;
  if (!Number.isInteger(count) || count < 1 || count > 28)
    throw new Error('Choisissez entre 1 et 28 repas.');
  const first = options.startMeal ?? kinds[0]!;
  const offset = kinds.indexOf(first);
  if (offset < 0) throw new Error('Le premier créneau doit faire partie des repas choisis.');
  return Array.from({ length: count }, (_, index) => {
    const position = index + offset;
    return {
      date: shiftISODate(options.startDate, Math.floor(position / kinds.length)),
      kind: kinds[position % kinds.length]!,
    };
  });
}
export function suggestStartDate(
  meals: readonly { date: string; cooked: boolean }[],
  today: string,
): string {
  return (
    meals
      .filter((meal) => !meal.cooked && meal.date >= today)
      .map((meal) => meal.date)
      .sort()[0] ?? today
  );
}
export function nextMonday(date: string): string {
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  return shiftISODate(date, (8 - weekday) % 7 || 7);
}
