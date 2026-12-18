import type { MuscleGroup } from '../domain/workout';
import {
  createProgramFromRoutine,
  isWorkoutProgram,
  type WorkoutProgram,
} from '../domain/training-program';
import {
  getStoredValue,
  savePreferenceValues,
} from './storage';

const STORAGE_KEY = 'fitflow.workout-program';

export async function getStoredWorkoutProgram(routine: MuscleGroup[]): Promise<WorkoutProgram> {
  const stored = await getStoredValue<unknown>(STORAGE_KEY, null, 'Unable to read workout program');
  return isWorkoutProgram(stored) ? stored : createProgramFromRoutine(routine);
}

export async function saveWorkoutProgram(program: WorkoutProgram): Promise<void> {
  if (!isWorkoutProgram(program)) {
    throw new Error('Cannot save an invalid workout program.');
  }
  await savePreferenceValues('routine', [[STORAGE_KEY, program]]);
}
