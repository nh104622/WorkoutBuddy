import { beforeEach, describe, expect, it, vi } from 'vitest';

import { normalizeNutritionProfile } from '../domain/nutrition';
import { createProgramFromRoutine } from '../domain/training-program';
import { saveFitnessData } from './fitness-data';
import { addBodyMeasurementEntry } from './measurement-storage';
import { addFoodEntry } from './nutrition-storage';
import {
  activateAccountStorageScope, addStoredArrayItem, initializeStorageScope,
  mergeStoredArrayItems, savePreferenceValues, beginStorageMaintenance, endStorageMaintenance,
  removeAccountStorage,
  removeAllFitnessStorage,
} from './storage';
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
    getAllKeys: vi.fn(async () => [...values.keys()]),
    multiRemove: vi.fn(async (keys: string[]) => { keys.forEach((key) => values.delete(key)); }),
  };
});

vi.mock('@react-native-async-storage/async-storage', () => ({ default: storage }));

describe('fitness storage', () => {
  beforeEach(async () => {
    storage.values.clear();
    vi.clearAllMocks();
    await initializeStorageScope();
  });

  it('removes only the selected account data and preserves legacy and other account data', async () => {
    await activateAccountStorageScope('user-1');
    storage.values.set('fitflow.weight-entries', 'legacy');
    storage.values.set('fitflow.weight-entries.account.user-1', 'one');
    storage.values.set('fitflow.weight-entries.account.user-2', 'two');
    storage.values.set('other.account.user-1', 'unrelated');
    await beginStorageMaintenance();
    try {
      await expect(addStoredArrayItem('fitflow.weight-entries', {}, 'read failed')).rejects.toThrow('temporarily unavailable');
      await removeAccountStorage('user-1');
      expect(storage.values.has('fitflow.weight-entries.account.user-1')).toBe(false);
      expect(storage.values.get('fitflow.weight-entries')).toBe('legacy');
      expect(storage.values.get('fitflow.weight-entries.account.user-2')).toBe('two');
      expect(storage.values.get('other.account.user-1')).toBe('unrelated');
      expect(storage.values.has('fitflow.active-account')).toBe(false);
    } finally {
      endStorageMaintenance();
    }
  });

  it('waits for already queued writes before removing account data', async () => {
    await activateAccountStorageScope('user-1');
    let release!: () => void;
    const waiting = new Promise<void>((resolve) => { release = resolve; });
    storage.setItem.mockImplementationOnce(async (key, value) => {
      await waiting;
      storage.values.set(key, value);
    });

    const write = addStoredArrayItem('fitflow.weight-entries', { id: 'one' }, 'read failed');
    const maintenance = beginStorageMaintenance();
    release();
    try {
      await Promise.all([write, maintenance]);
      await removeAccountStorage('user-1');
      expect(storage.values.has('fitflow.weight-entries.account.user-1')).toBe(false);
    } finally {
      endStorageMaintenance();
    }
  });

  it('erases all account and legacy fitness data but preserves app preferences', async () => {
    await activateAccountStorageScope('user-1');
    storage.values.set('fitflow.weight-entries', 'legacy');
    storage.values.set('fitflow.weight-entries.account.user-1', 'one');
    storage.values.set('fitflow.weight-entries.account.user-2', 'two');
    storage.values.set('workoutbuddy.app-settings', 'preferences');
    await beginStorageMaintenance();
    try {
      expect(() => beginStorageMaintenance()).toThrow('in progress');
      await removeAllFitnessStorage();
      expect([...storage.values.keys()].some((key) => key.startsWith('fitflow.'))).toBe(false);
      expect(storage.values.get('workoutbuddy.app-settings')).toBe('preferences');
    } finally {
      endStorageMaintenance();
    }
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

  it.each(['profile', 'routine'] as const)('does not replace a newer %s edit with stale sync data', async (preference) => {
    await activateAccountStorageScope('user-1');
    const key = preference === 'profile' ? 'fitflow.nutrition-profile' : 'fitflow.workout-program';
    const local = { value: 'local' };
    const stale = { value: 'stale' };
    await savePreferenceValues(preference, [[key, local]]);
    const written = await savePreferenceValues(preference, [[key, stale]], {
      updatedAt: '2020-01-01T00:00:00.000Z', accountId: 'user-1',
    });
    expect(written).toBe(false);
    expect(JSON.parse(storage.values.get(`${key}.account.user-1`) ?? 'null')).toEqual(local);
  });

  it.each(['sync-first', 'local-first'])('serializes a local edit against a sync write (%s)', async (order) => {
    await activateAccountStorageScope('user-1');
    const key = 'fitflow.nutrition-profile';
    const sync = () => savePreferenceValues('profile', [[key, { value: 'server' }]], {
      updatedAt: '2020-01-01T00:00:00.000Z', accountId: 'user-1',
    });
    const local = () => savePreferenceValues('profile', [[key, { value: 'local' }]]);
    await Promise.all(order === 'sync-first' ? [sync(), local()] : [local(), sync()]);
    expect(JSON.parse(storage.values.get(`${key}.account.user-1`) ?? 'null')).toEqual({ value: 'local' });
  });

    it('keeps local preferences when a sync timestamp matches exactly', async () => {
      await activateAccountStorageScope('user-1');
      const key = 'fitflow.nutrition-profile';
      await savePreferenceValues('profile', [[key, { value: 'local' }]]);
      const timestamp = storage.values.get('fitflow.sync.profile-updated-at.account.user-1');
      expect(timestamp).toBeDefined();
      const written = await savePreferenceValues('profile', [[key, { value: 'server' }]], {
        updatedAt: timestamp!, accountId: 'user-1',
      });
      expect(written).toBe(false);
      expect(JSON.parse(storage.values.get(`${key}.account.user-1`) ?? 'null')).toEqual({ value: 'local' });
    });

    it('keeps routine, program and targets together when a newer edit exists', async () => {
      await activateAccountStorageScope('user-1');
      await savePreferenceValues('routine', [['fitflow.workout-program', { value: 'local' }]]);
      const written = await savePreferenceValues('routine', [
        ['fitflow.routine', ['Back']],
        ['fitflow.workout-program', { value: 'server' }],
        ['fitflow.workout-targets', [{ value: 'server' }]],
      ], { updatedAt: '2020-01-01T00:00:00Z', accountId: 'user-1' });
      expect(written).toBe(false);
      expect(storage.values.has('fitflow.routine.account.user-1')).toBe(false);
      expect(storage.values.has('fitflow.workout-targets.account.user-1')).toBe(false);
      expect(JSON.parse(storage.values.get('fitflow.workout-program.account.user-1') ?? 'null')).toEqual({ value: 'local' });
    });

    it('preserves edits made after the sync snapshot was read', async () => {
      await activateAccountStorageScope('user-1');
      const localProfile = normalizeNutritionProfile({ age: 45 });
      const localProgram = createProgramFromRoutine(['Legs', 'Back']);
      await savePreferenceValues('profile', [['fitflow.nutrition-profile', localProfile]]);
      await savePreferenceValues('routine', [
        ['fitflow.routine', ['Legs', 'Back']],
        ['fitflow.workout-program', localProgram],
        ['fitflow.workout-targets', [{ exerciseName: 'Local' }]],
      ]);
      await saveFitnessData({
        sessions: [], weightEntries: [], measurements: [], foodEntries: [],
        profile: normalizeNutritionProfile({ age: 20 }),
        routine: ['Chest', 'Back'],
        program: createProgramFromRoutine(['Chest', 'Back']),
      }, {
        profileUpdatedAt: '2020-01-01T00:00:00Z',
        routineUpdatedAt: '2020-01-01T00:00:00Z',
      }, 'user-1');
      expect(JSON.parse(storage.values.get('fitflow.nutrition-profile.account.user-1') ?? 'null')).toEqual(localProfile);
      expect(JSON.parse(storage.values.get('fitflow.routine.account.user-1') ?? 'null')).toEqual(['Legs', 'Back']);
      expect(JSON.parse(storage.values.get('fitflow.workout-program.account.user-1') ?? 'null')).toEqual(localProgram);
      expect(JSON.parse(storage.values.get('fitflow.workout-targets.account.user-1') ?? 'null')).toEqual([{ exerciseName: 'Local' }]);
    });
  it('does not write synced preferences into a different account', async () => {
    await activateAccountStorageScope('user-2');
    await expect(savePreferenceValues('profile', [['fitflow.nutrition-profile', {}]], {
      accountId: 'user-1', updatedAt: '2026-01-01T00:00:00.000Z',
    })).rejects.toThrow('The active account changed during sync');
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
