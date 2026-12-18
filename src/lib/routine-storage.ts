import {
  ALL_MUSCLE_GROUPS,
  DEFAULT_STRENGTH_SPLIT,
  normalizeSplit,
  type MuscleGroup,
} from '../domain/workout';
import {
  getStoredArray,
  saveStoredValue,
  saveSyncPreferenceTimestamp,
  setSyncPreferenceTimestamp,
} from './storage';

const STORAGE_KEY = 'fitflow.routine';
const READ_WARNING = 'Unable to read stored routine';

export async function getStoredRoutine(): Promise<MuscleGroup[]> {
  const stored = await getStoredArray<MuscleGroup>(STORAGE_KEY, READ_WARNING);
  const normalized = normalizeSplit(stored);
  return normalized.length > 0 ? normalized : [...DEFAULT_STRENGTH_SPLIT];
}

export async function saveRoutine(split: MuscleGroup[], updatedAt?: string): Promise<MuscleGroup[]> {
  const normalized = normalizeSplit(split);
  const next: MuscleGroup[] = normalized.length > 0 ? normalized : [...DEFAULT_STRENGTH_SPLIT];
  await saveStoredValue(STORAGE_KEY, next, updatedAt ? 'sync' : 'local');
  if (updatedAt) {
    await saveSyncPreferenceTimestamp('routine', updatedAt);
  } else {
    await setSyncPreferenceTimestamp('routine');
  }
  return next;
}

export function getAvailableRoutineDays(selectedDays: MuscleGroup[]): MuscleGroup[] {
  return ALL_MUSCLE_GROUPS.filter((day) => !selectedDays.includes(day));
}
