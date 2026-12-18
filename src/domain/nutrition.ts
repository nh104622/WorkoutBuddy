export type MealType = 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack';
export type Sex = 'male' | 'female';
export type NutritionGoal = 'fat-loss' | 'maintenance' | 'muscle-gain';
export type FitnessGoal = 'build-strength' | 'lose-weight' | 'tone-up' | 'general-fitness';
export type TrainingExperience = 'beginner' | 'intermediate' | 'advanced';
export type WeightUnit = 'kg' | 'lb';
export type HeightUnit = 'cm' | 'ft-in';

export type FoodEntry = {
  id: string;
  date: string;
  mealType: MealType;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  note?: string;
};

export type NutritionProfile = {
  age: number;
  heightCm: number;
  weightKg: number;
  goal: NutritionGoal;
  sex: Sex;
  fitnessGoal?: FitnessGoal;
  targetWeightKg?: number;
  trainingExperience?: TrainingExperience;
  weightUnit?: WeightUnit;
  heightUnit?: HeightUnit;
};

export function normalizeNutritionProfile(profile?: Partial<NutritionProfile> | null): NutritionProfile {
  const fitnessGoal: FitnessGoal | undefined =
    profile?.fitnessGoal === 'build-strength'
    || profile?.fitnessGoal === 'lose-weight'
    || profile?.fitnessGoal === 'tone-up'
    || profile?.fitnessGoal === 'general-fitness'
      ? profile.fitnessGoal
      : undefined;
  const safeGoal: NutritionGoal = fitnessGoal
    ? fitnessGoal === 'build-strength'
      ? 'muscle-gain'
      : fitnessGoal === 'lose-weight'
        ? 'fat-loss'
        : 'maintenance'
    : profile?.goal === 'fat-loss' || profile?.goal === 'muscle-gain' || profile?.goal === 'maintenance'
      ? profile.goal
      : 'maintenance';
  const safeSex = profile?.sex === 'male' || profile?.sex === 'female' ? profile.sex : 'male';
  const trainingExperience: TrainingExperience | undefined =
    profile?.trainingExperience === 'beginner'
    || profile?.trainingExperience === 'intermediate'
    || profile?.trainingExperience === 'advanced'
      ? profile.trainingExperience
      : undefined;
  const weightUnit: WeightUnit = profile?.weightUnit === 'kg' ? 'kg' : 'lb';
  const heightUnit: HeightUnit = profile?.heightUnit === 'cm' ? 'cm' : 'ft-in';
  const targetWeightKg = Number(profile?.targetWeightKg);

  return {
    age: Math.max(18, Number(profile?.age ?? 30) || 18),
    heightCm: Math.max(150, Number(profile?.heightCm ?? 180) || 150),
    weightKg: Math.max(45, Number(profile?.weightKg ?? 82) || 45),
    goal: safeGoal,
    sex: safeSex,
    ...(fitnessGoal ? { fitnessGoal } : {}),
    ...(trainingExperience ? { trainingExperience } : {}),
    weightUnit,
    heightUnit,
    ...(Number.isFinite(targetWeightKg) && targetWeightKg >= 30 && targetWeightKg <= 400
      ? { targetWeightKg }
      : {}),
  };
}

export type NutritionSummary = {
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  mealCount: number;
};

export type CaloriePlan = {
  targetCalories: number;
  protein: number;
  carbs: number;
  fats: number;
  suggestedGoal: string;
};

export type NutritionAdherenceSummary = {
  averageCalories: number;
  targetCalories: number;
  adherence: number;
  daysTracked: number;
  isOnTrack: boolean;
};

export function summarizeNutritionForDate(
  entries: FoodEntry[],
  date: string,
): NutritionSummary {
  const dayEntries = entries.filter((entry) => entry.date === date);

  return dayEntries.reduce<NutritionSummary>(
    (summary, entry) => ({
      calories: summary.calories + entry.calories,
      protein: summary.protein + entry.protein,
      carbs: summary.carbs + entry.carbs,
      fats: summary.fats + entry.fats,
      mealCount: summary.mealCount + 1,
    }),
    { calories: 0, protein: 0, carbs: 0, fats: 0, mealCount: 0 },
  );
}

export function estimateWorkoutCaloriesBurned(
  durationMinutes: number,
  weightKg: number,
  workoutType: 'strength' | 'cardio' | 'hiit' | 'general' = 'general',
): number {
  const metValues: Record<typeof workoutType, number> = {
    strength: 6.5,
    cardio: 8.5,
    hiit: 10,
    general: 7,
  };

  const calories = (durationMinutes * metValues[workoutType] * weightKg) / 60;
  return Number(calories.toFixed(1));
}

export function calculateDailyCalorieTarget(
  profile: NutritionProfile,
  workoutCaloriesBurned: number = 0,
): number {
  const safeWeight = Math.max(profile.weightKg, 1);
  const safeHeight = Math.max(profile.heightCm, 1);
  const safeAge = Math.max(profile.age, 1);

  const bmr = profile.sex === 'male'
    ? 10 * safeWeight + 6.25 * safeHeight - 5 * safeAge + 5
    : 10 * safeWeight + 6.25 * safeHeight - 5 * safeAge - 161;

  const maintenance = bmr * 1.2 + workoutCaloriesBurned * 0.5;

  if (profile.goal === 'fat-loss') {
    return Math.round(maintenance - 300);
  }

  if (profile.goal === 'muscle-gain') {
    return Math.round(maintenance + 250);
  }

  return Math.round(maintenance);
}

export function buildCaloriePlan(
  profile: NutritionProfile,
  workoutCaloriesBurned: number = 0,
): CaloriePlan {
  const targetCalories = calculateDailyCalorieTarget(profile, workoutCaloriesBurned);
  const proteinCalories = Math.round((targetCalories * 0.3) / 4);
  const carbCalories = Math.round((targetCalories * 0.45) / 4);
  const fatCalories = Math.round((targetCalories * 0.25) / 9);

  return {
    targetCalories,
    protein: proteinCalories,
    carbs: carbCalories,
    fats: fatCalories,
    suggestedGoal:
      profile.goal === 'fat-loss'
        ? 'Lean down while preserving muscle'
        : profile.goal === 'muscle-gain'
          ? 'Build size with progressive intake'
          : 'Maintain energy balance and performance',
  };
}

export function getNutritionAdherenceSummary(
  entries: FoodEntry[],
  profile: NutritionProfile,
  workoutCaloriesBurned: number = 0,
  days: number = 7,
): NutritionAdherenceSummary {
  const targetCalories = calculateDailyCalorieTarget(profile, workoutCaloriesBurned);

  const cutoffDate = new Date();
  cutoffDate.setUTCDate(cutoffDate.getUTCDate() - (days - 1));
  cutoffDate.setUTCHours(0, 0, 0, 0);

  const recentEntries = [...entries]
    .filter((entry) => {
      const entryDate = new Date(`${entry.date}T00:00:00Z`);
      return entryDate >= cutoffDate;
    })
    .sort((left, right) => left.date.localeCompare(right.date));

  const uniqueDates = [...new Set(recentEntries.map((entry) => entry.date))];
  const dailyCalories = uniqueDates.map((date) => summarizeNutritionForDate(recentEntries, date).calories);
  const averageCalories = dailyCalories.length > 0
    ? Number((dailyCalories.reduce((sum, value) => sum + value, 0) / dailyCalories.length).toFixed(1))
    : 0;

  const adherence = averageCalories === 0 ? 0 : Math.min(100, Math.round((averageCalories / targetCalories) * 100));

  return {
    averageCalories,
    targetCalories,
    adherence,
    daysTracked: uniqueDates.length,
    isOnTrack: adherence >= 90 && adherence <= 110,
  };
}
