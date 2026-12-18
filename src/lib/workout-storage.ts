import type { WorkoutSession } from '../domain/workout';
import { addStoredArrayItem, getStoredArray } from './storage';

const STORAGE_KEY = 'fitflow.workout-sessions';
const READ_WARNING = 'Unable to read stored workouts';

export async function getStoredWorkoutSessions(): Promise<WorkoutSession[]> {
  return getStoredArray<WorkoutSession>(STORAGE_KEY, READ_WARNING);
}

export async function addWorkoutSession(workout: WorkoutSession): Promise<WorkoutSession[]> {
  return addStoredArrayItem(STORAGE_KEY, workout, READ_WARNING);
}
