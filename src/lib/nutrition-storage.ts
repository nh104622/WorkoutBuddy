import type { FoodEntry } from '../domain/nutrition';
import { addStoredArrayItem, getStoredArray } from './storage';

const STORAGE_KEY = 'fitflow.food-entries';
const READ_WARNING = 'Unable to read stored food entries';

export async function getStoredFoodEntries(): Promise<FoodEntry[]> {
  return getStoredArray<FoodEntry>(STORAGE_KEY, READ_WARNING);
}

export async function addFoodEntry(entry: FoodEntry): Promise<FoodEntry[]> {
  return addStoredArrayItem(STORAGE_KEY, entry, READ_WARNING);
}
