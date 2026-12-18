import {
  ALL_MUSCLE_GROUPS,
  DEFAULT_STRENGTH_SPLIT,
  normalizeSplit,
  type MuscleGroup,
} from '../domain/workout';
import {
  getStoredArray,
  savePreferenceValues,
} from './storage';

const STORAGE_KEY = 'fitflow.routine';
const READ_WARNING = 'Unable to read stored routine';

export async function getStoredRoutine(): Promise<MuscleGroup[]> {
  const stored = await getStoredArray<MuscleGroup>(STORAGE_KEY, READ_WARNING);
  const normalized = normalizeSplit(stored);
  return normalized.length > 0 ? normalized : [...DEFAULT_STRENGTH_SPLIT];
}

export async function saveRoutine(split: MuscleGroup[]): Promise<MuscleGroup[]> {
  const normalized = normalizeSplit(split);
  const next: MuscleGroup[] = normalized.length > 0 ? normalized : [...DEFAULT_STRENGTH_SPLIT];
  await savePreferenceValues('routine', [[STORAGE_KEY, next]]);
  return next;
}

export function getAvailableRoutineDays(selectedDays: MuscleGroup[]): MuscleGroup[] {
  return ALL_MUSCLE_GROUPS.filter((day) => !selectedDays.includes(day));
}
