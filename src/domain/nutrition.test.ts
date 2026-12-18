import { describe, expect, it } from 'vitest';

import {
  buildCaloriePlan,
  calculateDailyCalorieTarget,
  estimateWorkoutCaloriesBurned,
  getNutritionAdherenceSummary,
  normalizeNutritionProfile,
  summarizeNutritionForDate,
  type FoodEntry,
  type NutritionProfile,
} from './nutrition';

describe('nutrition domain', () => {
  it('sums calories and macros for a selected day', () => {
    const entries: FoodEntry[] = [
      {
        id: 'm1',
        date: '2026-10-15',
        mealType: 'Breakfast',
        calories: 420,
        protein: 30,
        carbs: 45,
        fats: 12,
      },
      {
        id: 'm2',
        date: '2026-10-15',
        mealType: 'Lunch',
        calories: 610,
        protein: 35,
        carbs: 65,
        fats: 18,
      },
      {
        id: 'm3',
        date: '2026-10-14',
        mealType: 'Dinner',
        calories: 500,
        protein: 28,
        carbs: 40,
        fats: 15,
      },
    ];

    expect(summarizeNutritionForDate(entries, '2026-10-15')).toEqual({
      calories: 1030,
      protein: 65,
      carbs: 110,
      fats: 30,
      mealCount: 2,
    });
  });

  it('returns zeros for an empty day', () => {
    expect(summarizeNutritionForDate([], '2026-10-15')).toEqual({
      calories: 0,
      protein: 0,
      carbs: 0,
      fats: 0,
      mealCount: 0,
    });
  });

  it('calculates a calorie target from height, weight, and workout burn', () => {
    const profile: NutritionProfile = {
      age: 30,
      heightCm: 180,
      weightKg: 82,
      goal: 'fat-loss',
      sex: 'male',
    };

    expect(calculateDailyCalorieTarget(profile, 350)).toBeGreaterThan(0);
    expect(calculateDailyCalorieTarget(profile, 350)).toBeLessThan(2200);
    expect(calculateDailyCalorieTarget(profile, 0)).toBeGreaterThan(0);
  });

  it('estimates calories burned for workouts from duration and body weight', () => {
    expect(estimateWorkoutCaloriesBurned(30, 80, 'strength')).toBeGreaterThan(150);
    expect(estimateWorkoutCaloriesBurned(30, 80, 'cardio')).toBeGreaterThan(
      estimateWorkoutCaloriesBurned(30, 80, 'strength'),
    );
  });

  it('builds calorie plans for each nutrition goal and sex profile', () => {
    const maleFatLoss: NutritionProfile = {
      age: 30,
      heightCm: 180,
      weightKg: 82,
      goal: 'fat-loss',
      sex: 'male',
    };

    const maleMuscleGain: NutritionProfile = {
      ...maleFatLoss,
      goal: 'muscle-gain',
    };

    const femaleMaintenance: NutritionProfile = {
      age: 28,
      heightCm: 170,
      weightKg: 68,
      goal: 'maintenance',
      sex: 'female',
    };

    expect(buildCaloriePlan(maleFatLoss, 350)).toMatchObject({
      targetCalories: 2035,
      protein: 153,
      carbs: 229,
      fats: 57,
      suggestedGoal: 'Lean down while preserving muscle',
    });

    expect(buildCaloriePlan(maleMuscleGain, 350)).toMatchObject({
      suggestedGoal: 'Build size with progressive intake',
      targetCalories: 2585,
    });

    expect(buildCaloriePlan(femaleMaintenance, 250)).toMatchObject({
      suggestedGoal: 'Maintain energy balance and performance',
      targetCalories: 1855,
    });

    expect(calculateDailyCalorieTarget(femaleMaintenance, 250)).toBe(1855);
  });

  it('calculates adherence to the calorie plan over a weekly window', () => {
    const profile: NutritionProfile = {
      age: 30,
      heightCm: 180,
      weightKg: 82,
      goal: 'maintenance',
      sex: 'male',
      weightUnit: 'lb',
      heightUnit: 'ft-in',
    };

    const entries: FoodEntry[] = [
      { id: 'd1', date: '2026-10-10', mealType: 'Breakfast', calories: 400, protein: 20, carbs: 40, fats: 10 },
      { id: 'd2', date: '2026-10-10', mealType: 'Lunch', calories: 600, protein: 25, carbs: 60, fats: 15 },
      { id: 'd3', date: '2026-10-11', mealType: 'Dinner', calories: 750, protein: 30, carbs: 70, fats: 20 },
      { id: 'd4', date: '2026-10-12', mealType: 'Snack', calories: 300, protein: 10, carbs: 20, fats: 8 },
    ];

    expect(getNutritionAdherenceSummary(entries, profile, 150, 7, '2026-10-12')).toEqual({
      averageCalories: 683.3,
      targetCalories: 2235,
      adherence: 31,
      daysTracked: 3,
      isOnTrack: false,
    });

  });

  it('excludes future meals and entries outside the requested window', () => {
    const profile = normalizeNutritionProfile(null);
    const entry = (date: string, calories: number): FoodEntry => ({
      id: date, date, mealType: 'Lunch', calories, protein: 0, carbs: 0, fats: 0,
    });
    const result = getNutritionAdherenceSummary([
      entry('2026-10-05', 200),
      entry('2026-10-06', 400),
      entry('2026-10-12', 800),
      entry('2026-10-13', 1000),
    ], profile, 0, 7, '2026-10-12');
    expect(result.daysTracked).toBe(2);
    expect(result.averageCalories).toBe(600);
  });

  it('normalizes profile input so onboarding values remain safe and usable', () => {
    expect(normalizeNutritionProfile(undefined)).toEqual({
      age: 30,
      heightCm: 180,
      weightKg: 82,
      goal: 'maintenance',
      sex: 'male',
      weightUnit: 'lb',
      heightUnit: 'ft-in',
    });

    expect(normalizeNutritionProfile({
      age: 0,
      heightCm: 0,
      weightKg: 0,
      goal: 'fat-loss',
      sex: 'female',
    })).toEqual({
      age: 18,
      heightCm: 150,
      weightKg: 45,
      goal: 'fat-loss',
      sex: 'female',
      weightUnit: 'lb',
      heightUnit: 'ft-in',
    });

    expect(normalizeNutritionProfile({
      age: 32,
      heightCm: 172,
      weightKg: 70,
      goal: 'unknown' as any,
      sex: 'other' as any,
    })).toEqual({
      age: 32,
      heightCm: 172,
      weightKg: 70,
      goal: 'maintenance',
      sex: 'male',
      weightUnit: 'lb',
      heightUnit: 'ft-in',
    });
  });

  it('maps fitness goals to nutrition goals and keeps an optional target weight', () => {
    expect(normalizeNutritionProfile({
      fitnessGoal: 'build-strength',
      targetWeightKg: 78,
    })).toMatchObject({
      fitnessGoal: 'build-strength',
      goal: 'muscle-gain',
      targetWeightKg: 78,
    });
    expect(normalizeNutritionProfile({
      fitnessGoal: 'lose-weight',
      targetWeightKg: 500,
    })).toMatchObject({
      fitnessGoal: 'lose-weight',
      goal: 'fat-loss',
    });
    expect(normalizeNutritionProfile({
      fitnessGoal: 'tone-up',
      goal: 'fat-loss',
    }).goal).toBe('maintenance');
  });
});
