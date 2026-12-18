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
import { getStoredNutritionProfile } from './profile-storage';
import { getStoredBodyMeasurements } from './measurement-storage';
import { getStoredWeightEntries } from './weight-storage';
import { getStoredWorkoutSessions } from './workout-storage';
import { getStoredRoutine } from './routine-storage';
import { getStoredWorkoutProgram } from './program-storage';
import { mergeStoredArrayItems, savePreferenceValues } from './storage';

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
    savePreferenceValues('profile', [['fitflow.nutrition-profile', data.profile]], {
      updatedAt: preferenceTimestamps.profileUpdatedAt, accountId,
    }),
    savePreferenceValues('routine', [
      ['fitflow.routine', data.routine],
      ['fitflow.workout-program', data.program],
      ['fitflow.workout-targets', data.program.exercises.map((exercise) => ({
      day: exercise.muscleGroup,
      dayId: exercise.dayId,
      exerciseName: exercise.exerciseName,
      sets: exercise.sets,
      reps: exercise.reps,
      weight: weightFromKilograms(exercise.weightKg, 'lb'),
      }))],
    ], { updatedAt: preferenceTimestamps.routineUpdatedAt, accountId }),
  ]);
}
