import type { MuscleGroup } from '../domain/workout';
import { getStoredArray, saveStoredValue } from './storage';

export type WorkoutTarget = {
  day: MuscleGroup;
  dayId?: string;
  exerciseName: string;
  sets: number;
  reps: number;
  weight: number;
};

const STORAGE_KEY = 'fitflow.workout-targets';

export async function getStoredWorkoutTargets(): Promise<WorkoutTarget[]> {
  const targets = await getStoredArray<WorkoutTarget>(STORAGE_KEY, 'Unable to read workout targets');
  return targets.filter((target) =>
    typeof target.day === 'string'
    && (target.dayId === undefined || typeof target.dayId === 'string')
    && typeof target.exerciseName === 'string'
    && Number.isFinite(target.sets)
    && Number.isFinite(target.reps)
    && Number.isFinite(target.weight),
  );
}

export async function saveWorkoutTargets(targets: WorkoutTarget[], source: 'local' | 'sync' = 'local'): Promise<void> {
  await saveStoredValue(STORAGE_KEY, targets, source);
}
