import { describe, expect, it } from 'vitest';
import {
  createMealSchedule,
  generateSchema,
  nextMonday,
  shiftISODate,
  suggestStartDate,
} from './index';

describe('lots de repas et dates proposées', () => {
  it('place exactement cinq repas midi/soir, sans ajouter le dernier dîner', () => {
    const options = generateSchema.parse({
      startDate: '2026-12-30',
      mealCount: 5,
      lunches: true,
      dinners: true,
    });
    expect(options).toMatchObject({ days: 3, mealCount: 5, startMeal: 'lunch' });
    expect(createMealSchedule(options)).toEqual([
      { date: '2026-12-30', kind: 'lunch' },
      { date: '2026-12-30', kind: 'dinner' },
      { date: '2026-12-31', kind: 'lunch' },
      { date: '2026-12-31', kind: 'dinner' },
      { date: '2027-01-01', kind: 'lunch' },
    ]);
  });
  it('peut commencer au dîner et terminer au déjeuner avec un nombre pair', () => {
    const options = generateSchema.parse({
      startDate: '2026-12-30',
      mealCount: 4,
      lunches: true,
      dinners: true,
      startMeal: 'dinner',
    });
    expect(options.days).toBe(3);
    expect(createMealSchedule(options)).toEqual([
      { date: '2026-12-30', kind: 'dinner' },
      { date: '2026-12-31', kind: 'lunch' },
      { date: '2026-12-31', kind: 'dinner' },
      { date: '2027-01-01', kind: 'lunch' },
    ]);
  });
  it('gère un seul repas et vingt-huit dîners à travers le changement d’heure', () => {
    const single = generateSchema.parse({
      startDate: '2027-03-27',
      mealCount: 1,
      minVegetarian: 1,
    });
    expect(createMealSchedule(single)).toEqual([{ date: '2027-03-27', kind: 'dinner' }]);
    const options = generateSchema.parse({ startDate: '2027-03-27', mealCount: 28 });
    expect(options.days).toBe(28);
    const slots = createMealSchedule(options);
    expect(slots).toHaveLength(28);
    expect(slots.at(-1)).toEqual({ date: '2027-04-23', kind: 'dinner' });
  });
  it('conserve les anciens appels par nombre de jours', () => {
    const options = generateSchema.parse({ startDate: '2026-12-14', days: 3, lunches: true });
    expect(options).toMatchObject({ days: 3, mealCount: 6, startMeal: 'lunch' });
    expect(createMealSchedule(options)).toHaveLength(6);
  });
  it('valide les minimums sur le nombre réel de repas et refuse un créneau exclu', () => {
    expect(
      generateSchema.safeParse({ startDate: '2026-12-14', mealCount: 1, minVegetarian: 2 }).success,
    ).toBe(false);
    expect(generateSchema.safeParse({ startDate: '2026-12-14', mealCount: 29 }).success).toBe(
      false,
    );
    expect(
      generateSchema.safeParse({ startDate: '2026-12-14', mealCount: 5, startMeal: 'lunch' })
        .success,
    ).toBe(false);
    expect(
      generateSchema.safeParse({ startDate: '2026-12-14', lunches: false, dinners: false }).success,
    ).toBe(false);
    expect(
      generateSchema.safeParse({ startDate: '2026-12-14', days: 28, lunches: true }).success,
    ).toBe(false);
  });
  it('propose le prochain repas non préparé ou aujourd’hui sans proposer une date passée', () => {
    const meals = [
      { date: '2026-12-11', cooked: false },
      { date: '2026-12-15', cooked: false },
      { date: '2026-12-13', cooked: true },
    ];
    expect(suggestStartDate(meals, '2026-12-12')).toBe('2026-12-15');
    expect(suggestStartDate(meals, '2026-12-16')).toBe('2026-12-16');
    expect(suggestStartDate([], '2026-12-12')).toBe('2026-12-12');
  });
  it('propose demain et un lundi strictement à venir, même au changement d’année', () => {
    expect(shiftISODate('2026-12-31', 1)).toBe('2027-01-01');
    expect(nextMonday('2026-12-27')).toBe('2026-12-28');
    expect(nextMonday('2026-12-28')).toBe('2027-01-04');
  });
});
