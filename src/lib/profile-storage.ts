import { normalizeNutritionProfile, type NutritionProfile } from '../domain/nutrition';
import {
  getStoredValue,
  savePreferenceValues,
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
): Promise<NutritionProfile> {
  const normalized = normalizeNutritionProfile(profile);
  await savePreferenceValues('profile', [[STORAGE_KEY, normalized]]);
  return normalized;
}
