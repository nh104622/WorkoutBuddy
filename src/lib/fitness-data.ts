import type { FoodEntry, NutritionProfile } from '../domain/nutrition';
import type {
  BodyMeasurementEntry,
  MuscleGroup,
  WeightEntry,
  WorkoutSession,
} from '../domain/workout';
import type { WorkoutProgram } from '../domain/training-program';
import { weightFromKilograms } from '../domain/units';
import { getStoredFoodEntries } from './nutrition-storage';
import { getStoredNutritionProfile, saveNutritionProfile } from './profile-storage';
import { getStoredBodyMeasurements } from './measurement-storage';
import { getStoredWeightEntries } from './weight-storage';
import { getStoredWorkoutSessions } from './workout-storage';
import { getStoredRoutine, saveRoutine } from './routine-storage';
import { getStoredWorkoutProgram, saveWorkoutProgram } from './program-storage';
import { saveWorkoutTargets } from './workout-target-storage';
import { mergeStoredArrayItems } from './storage';

export type FitnessData = {
  sessions: WorkoutSession[];
  weightEntries: WeightEntry[];
  measurements: BodyMeasurementEntry[];
  foodEntries: FoodEntry[];
  profile: NutritionProfile;
  routine: MuscleGroup[];
  program: WorkoutProgram;
};

export async function loadFitnessData(): Promise<FitnessData> {
  const [sessions, weightEntries, measurements, foodEntries, profile, routine] = await Promise.all([
    getStoredWorkoutSessions(),
    getStoredWeightEntries(),
    getStoredBodyMeasurements(),
    getStoredFoodEntries(),
    getStoredNutritionProfile(),
    getStoredRoutine(),
  ]);
  const program = await getStoredWorkoutProgram(routine);

  return { sessions, weightEntries, measurements, foodEntries, profile, routine, program };
}

export async function saveFitnessData(
  data: FitnessData,
  preferenceTimestamps: { profileUpdatedAt: string; routineUpdatedAt: string },
  accountId: string,
): Promise<void> {
  await Promise.all([
    mergeStoredArrayItems('fitflow.workout-sessions', data.sessions, 'Unable to read stored workouts', accountId),
    mergeStoredArrayItems('fitflow.weight-entries', data.weightEntries, 'Unable to read stored weight entries', accountId),
    mergeStoredArrayItems('fitflow.body-measurements', data.measurements, 'Unable to read stored body measurements', accountId),
    mergeStoredArrayItems('fitflow.food-entries', data.foodEntries, 'Unable to read stored food entries', accountId),
    saveNutritionProfile(data.profile, preferenceTimestamps.profileUpdatedAt),
    saveRoutine(data.routine, preferenceTimestamps.routineUpdatedAt),
    saveWorkoutProgram(data.program, preferenceTimestamps.routineUpdatedAt),
    saveWorkoutTargets(data.program.exercises.map((exercise) => ({
      day: exercise.muscleGroup,
      dayId: exercise.dayId,
      exerciseName: exercise.exerciseName,
      sets: exercise.sets,
      reps: exercise.reps,
      weight: weightFromKilograms(exercise.weightKg, 'lb'),
    })), 'sync'),
  ]);
}
