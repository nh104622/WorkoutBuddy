import { beforeEach, describe, expect, it, vi } from 'vitest';

import { addBodyMeasurementEntry } from './measurement-storage';
import { addFoodEntry } from './nutrition-storage';
import { activateAccountStorageScope, addStoredArrayItem, initializeStorageScope, mergeStoredArrayItems } from './storage';
import { subscribeToLocalDataChanges } from './data-change-events';
import { addWeightEntry } from './weight-storage';
import { addWorkoutSession } from './workout-storage';

const storage = vi.hoisted(() => {
  const values = new Map<string, string>();
  return {
    values,
    getItem: vi.fn(async (key: string) => values.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => { values.set(key, value); }),
    multiGet: vi.fn(async (keys: string[]) => keys.map((key) => [key, values.get(key) ?? null])),
    multiSet: vi.fn(async (entries: [string, string][]) => {
      entries.forEach(([key, value]) => values.set(key, value));
    }),
  };
});

vi.mock('@react-native-async-storage/async-storage', () => ({ default: storage }));

describe('fitness storage', () => {
  beforeEach(async () => {
    storage.values.clear();
    vi.clearAllMocks();
    await initializeStorageScope();
  });

  it('retains existing history when adding beyond former limits', async () => {
    const existing = Array.from({ length: 150 }, (_, id) => ({ id }));
    storage.values.set('history', JSON.stringify(existing));

    await addStoredArrayItem('history', { id: 150 }, 'read failed');

    expect(JSON.parse(storage.values.get('history') ?? 'null')).toEqual([{ id: 150 }, ...existing]);
  });

  it('retains all entries through each former activity limit', async () => {
    const workout = { id: 'new', date: '2026-10-12', day: 'Chest' as const, durationMinutes: 10, exercises: [] };
    const weight = { id: 'new', date: '2026-10-12', weight: 80 };
    const measurement = { id: 'new', date: '2026-10-12', type: 'Waist' as const, value: 80 };
    const meal = { id: 'new', date: '2026-10-12', mealType: 'Lunch' as const, calories: 100, protein: 0, carbs: 0, fats: 0 };
    const cases = [
      { key: 'fitflow.workout-sessions', count: 50, add: () => addWorkoutSession(workout) },
      { key: 'fitflow.weight-entries', count: 60, add: () => addWeightEntry(weight) },
      { key: 'fitflow.body-measurements', count: 60, add: () => addBodyMeasurementEntry(measurement) },
      { key: 'fitflow.food-entries', count: 100, add: () => addFoodEntry(meal) },
    ];
    for (const { key, count, add } of cases) {
      const old = Array.from({ length: count }, (_, id) => ({ id }));
      storage.values.set(key, JSON.stringify(old));
      const result = await add();
      expect(result).toHaveLength(count + 1);
      expect(result.slice(1)).toEqual(old);
    }
  });

  it('retains concurrent additions to the same history', async () => {
    await Promise.all([
      addStoredArrayItem('history', { id: 1 }, 'read failed'),
      addStoredArrayItem('history', { id: 2 }, 'read failed'),
    ]);
    expect(JSON.parse(storage.values.get('history') ?? 'null')).toEqual([{ id: 2 }, { id: 1 }]);
  });

  it.each(['sync-first', 'local-first'])('retains local activity during a sync write (%s)', async (order) => {
    await activateAccountStorageScope('user-1');
    const key = 'fitflow.weight-entries';
    const local = { id: 'local', date: '2026-10-12' };
    const remote = { id: 'remote', date: '2026-10-11' };
    const changes: string[] = [];
    const unsubscribe = subscribeToLocalDataChanges((source) => changes.push(source));
    try {
      const sync = () => mergeStoredArrayItems(key, [remote], 'read failed', 'user-1');
      const add = () => addStoredArrayItem(key, local, 'read failed');
      await Promise.all(order === 'sync-first' ? [sync(), add()] : [add(), sync()]);
      expect(JSON.parse(storage.values.get(`${key}.account.user-1`) ?? 'null')).toEqual([local, remote]);
      expect(changes).toContain('local');
      expect(changes).toContain('sync');
    } finally {
      unsubscribe();
    }
  });

  it('refuses to merge sync data into another account', async () => {
    await activateAccountStorageScope('user-2');
    await expect(mergeStoredArrayItems('history', [], 'read failed', 'user-1')).rejects.toThrow(
      'The active account changed during sync',
    );
    expect(storage.values.has('history.account.user-2')).toBe(false);
  });

  it('does not overwrite history when the existing value cannot be read', async () => {
    storage.values.set('history', 'invalid json');
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      await expect(addStoredArrayItem('history', { id: 1 }, 'read failed')).rejects.toThrow();
      expect(storage.values.get('history')).toBe('invalid json');
      expect(warning).toHaveBeenCalled();
    } finally {
      warning.mockRestore();
    }
  });

  it('migrates the local workout program and targets to the first account', async () => {
    storage.values.set('fitflow.workout-program', '{"type":"custom"}');
    storage.values.set('fitflow.workout-targets', '[{"exerciseName":"Squat"}]');

    await activateAccountStorageScope('user-1');

    expect(storage.values.get('fitflow.workout-program.account.user-1')).toBe('{"type":"custom"}');
    expect(storage.values.get('fitflow.workout-targets.account.user-1')).toBe('[{"exerciseName":"Squat"}]');
  });

  it('does not overwrite existing account data with local data', async () => {
    storage.values.set('fitflow.workout-program', '{"type":"local"}');
    storage.values.set('fitflow.workout-program.account.user-1', '{"type":"account"}');

    await activateAccountStorageScope('user-1');

    expect(storage.values.get('fitflow.workout-program.account.user-1')).toBe('{"type":"account"}');
  });
});
