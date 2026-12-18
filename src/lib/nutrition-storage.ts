import type { FoodEntry } from '../domain/nutrition';
import { addStoredArrayItem, getStoredArray, saveStoredValue } from './storage';

const STORAGE_KEY = 'fitflow.food-entries';
const READ_WARNING = 'Unable to read stored food entries';

export async function getStoredFoodEntries(): Promise<FoodEntry[]> {
  return getStoredArray<FoodEntry>(STORAGE_KEY, READ_WARNING);
}

export async function saveFoodEntries(entries: FoodEntry[]): Promise<void> {
  await saveStoredValue(STORAGE_KEY, entries);
}

export async function addFoodEntry(entry: FoodEntry): Promise<FoodEntry[]> {
  return addStoredArrayItem(STORAGE_KEY, entry, 100, READ_WARNING);
}
