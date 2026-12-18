import type { BodyMeasurementEntry } from '../domain/workout';
import { addStoredArrayItem, getStoredArray, saveStoredValue } from './storage';

const STORAGE_KEY = 'fitflow.body-measurements';
const READ_WARNING = 'Unable to read stored body measurements';

export async function getStoredBodyMeasurements(): Promise<BodyMeasurementEntry[]> {
  return getStoredArray<BodyMeasurementEntry>(STORAGE_KEY, READ_WARNING);
}

export async function saveBodyMeasurements(entries: BodyMeasurementEntry[]): Promise<void> {
  await saveStoredValue(STORAGE_KEY, entries);
}

export async function addBodyMeasurementEntry(entry: BodyMeasurementEntry): Promise<BodyMeasurementEntry[]> {
  return addStoredArrayItem(STORAGE_KEY, entry, 60, READ_WARNING);
}
