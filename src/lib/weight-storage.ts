import type { WeightEntry } from '../domain/workout';
import { addStoredArrayItem, getStoredArray } from './storage';

const STORAGE_KEY = 'fitflow.weight-entries';
const READ_WARNING = 'Unable to read stored weight entries';

export async function getStoredWeightEntries(): Promise<WeightEntry[]> {
  return getStoredArray<WeightEntry>(STORAGE_KEY, READ_WARNING);
}

export async function addWeightEntry(entry: WeightEntry): Promise<WeightEntry[]> {
  return addStoredArrayItem(STORAGE_KEY, entry, READ_WARNING);
}
