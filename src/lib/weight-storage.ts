import type { WeightEntry } from '../domain/workout';
import { addStoredArrayItem, getStoredArray, saveStoredValue } from './storage';

const STORAGE_KEY = 'fitflow.weight-entries';
const READ_WARNING = 'Unable to read stored weight entries';

export async function getStoredWeightEntries(): Promise<WeightEntry[]> {
  return getStoredArray<WeightEntry>(STORAGE_KEY, READ_WARNING);
}

export async function saveWeightEntries(entries: WeightEntry[]): Promise<void> {
  await saveStoredValue(STORAGE_KEY, entries);
}

export async function addWeightEntry(entry: WeightEntry): Promise<WeightEntry[]> {
  return addStoredArrayItem(STORAGE_KEY, entry, 60, READ_WARNING);
}
