import { normalizeNutritionProfile, type NutritionProfile } from '../domain/nutrition';
import {
  getStoredValue,
  saveStoredValue,
  saveSyncPreferenceTimestamp,
  setSyncPreferenceTimestamp,
} from './storage';

const STORAGE_KEY = 'fitflow.nutrition-profile';
const READ_WARNING = 'Unable to read stored nutrition profile';

export const DEFAULT_PROFILE: NutritionProfile = normalizeNutritionProfile({
  age: 30,
  heightCm: 180,
  weightKg: 82,
  goal: 'maintenance',
  sex: 'male',
});

export async function getStoredNutritionProfile(): Promise<NutritionProfile> {
  const stored = await getStoredValue<Partial<NutritionProfile> | null>(
    STORAGE_KEY,
    null,
    READ_WARNING,
  );
  return normalizeNutritionProfile(stored);
}

export async function saveNutritionProfile(
  profile: NutritionProfile,
  updatedAt?: string,
): Promise<NutritionProfile> {
  const normalized = normalizeNutritionProfile(profile);
  await saveStoredValue(STORAGE_KEY, normalized, updatedAt ? 'sync' : 'local');
  if (updatedAt) {
    await saveSyncPreferenceTimestamp('profile', updatedAt);
  } else {
    await setSyncPreferenceTimestamp('profile');
  }
  return normalized;
}
