import AsyncStorage from '@react-native-async-storage/async-storage';
import { notifyLocalDataChanged } from './data-change-events';

const ACTIVE_ACCOUNT_KEY = 'fitflow.active-account';
const LEGACY_MIGRATION_KEY = 'fitflow.legacy-data-migrated';
const LEGACY_DATA_KEYS = [
  'fitflow.workout-sessions',
  'fitflow.weight-entries',
  'fitflow.body-measurements',
  'fitflow.food-entries',
  'fitflow.nutrition-profile',
  'fitflow.routine',
  'fitflow.workout-program',
  'fitflow.workout-targets',
] as const;

let activeAccountId: string | null = null;
let maintenance = false;
const pendingArrayWrites = new Map<string, Promise<void>>();
const pendingPreferenceWrites = new Map<string, Promise<void>>();

function getStorageKey(key: string): string {
  return activeAccountId ? `${key}.account.${activeAccountId}` : key;
}

export async function initializeStorageScope(): Promise<void> {
  activeAccountId = await AsyncStorage.getItem(ACTIVE_ACCOUNT_KEY);
}

export function getActiveAccountId(): string | null {
  return activeAccountId;
}

export async function activateAccountStorageScope(userId: string): Promise<void> {
  if (maintenance) throw new Error('Local data is temporarily unavailable during account deletion.');
  if (activeAccountId === userId) {
    return;
  }

  const migrationComplete = await AsyncStorage.getItem(LEGACY_MIGRATION_KEY);
  if (migrationComplete !== 'true') {
    const legacyValues = await AsyncStorage.multiGet([...LEGACY_DATA_KEYS]);
    const accountValues = await AsyncStorage.multiGet(
      LEGACY_DATA_KEYS.map((key) => `${key}.account.${userId}`),
    );
    const accountHasData = accountValues.some(([, value]) => value !== null);

    if (!accountHasData) {
      const valuesToMigrate = legacyValues.flatMap(([key, value]) => {
        return value === null ? [] : [[`${key}.account.${userId}`, value] as [string, string]];
      });
      if (valuesToMigrate.length > 0) {
        await AsyncStorage.multiSet(valuesToMigrate);
      }
    }

    await AsyncStorage.setItem(LEGACY_MIGRATION_KEY, 'true');
  }

  activeAccountId = userId;
  await AsyncStorage.setItem(ACTIVE_ACCOUNT_KEY, userId);
  notifyLocalDataChanged();
}

export type SyncPreference = 'profile' | 'routine';

export function savePreferenceValues(
  preference: SyncPreference,
  values: [string, unknown][],
  sync?: { updatedAt: string; accountId: string },
): Promise<boolean> {
  if (maintenance) return Promise.reject(new Error('Local data is temporarily unavailable during account deletion.'));
  const accountId = activeAccountId;
  if (sync && sync.accountId !== accountId) {
    return Promise.reject(new Error('The active account changed during sync. Try again.'));
  }
  const scopedKey = (key: string) => accountId ? `${key}.account.${accountId}` : key;
  const timestampKey = scopedKey(`fitflow.sync.${preference}-updated-at`);
  const previous = pendingPreferenceWrites.get(timestampKey) ?? Promise.resolve();
  const operation = previous.then(async () => {
    const stored = await AsyncStorage.getItem(timestampKey);
    const existingTime = stored === null ? 0 : Date.parse(stored);
    if (!Number.isFinite(existingTime)) {
      throw new Error(`Stored ${preference} sync timestamp is invalid.`);
    }
    let updatedAt: string;
    if (sync) {
      const incomingTime = Date.parse(sync.updatedAt);
      if (!Number.isFinite(incomingTime)) {
        throw new Error(`Incoming ${preference} sync timestamp is invalid.`);
      }
      if (stored !== null && existingTime >= incomingTime) return false;
      updatedAt = sync.updatedAt;
    } else {
      updatedAt = new Date(Math.max(Date.now(), existingTime + 1)).toISOString();
    }
    const entries: [string, string][] = values.map(([key, value]) => [scopedKey(key), JSON.stringify(value)]);
    entries.push([timestampKey, updatedAt]);
    await AsyncStorage.multiSet(entries);
    notifyLocalDataChanged(sync ? 'sync' : 'local');
    return true;
  });
  const tail = operation.then(() => undefined, () => undefined);
  pendingPreferenceWrites.set(timestampKey, tail);
  void tail.then(() => {
    if (pendingPreferenceWrites.get(timestampKey) === tail) pendingPreferenceWrites.delete(timestampKey);
  });
  return operation;
}

export async function getSyncPreferenceTimestamps(): Promise<{
  profileUpdatedAt: string;
  routineUpdatedAt: string;
}> {
  const [profileUpdatedAt, routineUpdatedAt] = await Promise.all([
    AsyncStorage.getItem(getStorageKey('fitflow.sync.profile-updated-at')),
    AsyncStorage.getItem(getStorageKey('fitflow.sync.routine-updated-at')),
  ]);

  return {
    profileUpdatedAt: profileUpdatedAt ?? '1970-01-01T00:00:00.000Z',
    routineUpdatedAt: routineUpdatedAt ?? '1970-01-01T00:00:00.000Z',
  };
}

export async function getStoredValue<T>(
  key: string,
  fallback: T,
  warningMessage: string,
): Promise<T> {
  try {
    const serialized = await AsyncStorage.getItem(getStorageKey(key));
    return !serialized ? fallback : (JSON.parse(serialized) as T);
  } catch (error) {
    console.warn(warningMessage, error);
    return fallback;
  }
}

export async function getStoredArray<T>(
  key: string,
  warningMessage: string,
): Promise<T[]> {
  const parsed = await getStoredValue<unknown>(key, [], warningMessage);
  return Array.isArray(parsed) ? parsed as T[] : [];
}

export async function addStoredArrayItem<T>(
  key: string,
  item: T,
  warningMessage: string,
): Promise<T[]> {
  return updateStoredArray(key, warningMessage, (existing: T[]) => [item, ...existing]);
}

export async function mergeStoredArrayItems<T extends { id: string; date: string }>(
  key: string,
  incoming: T[],
  warningMessage: string,
  accountId: string,
): Promise<T[]> {
  if (activeAccountId !== accountId) {
    throw new Error('The active account changed during sync. Try again.');
  }
  return updateStoredArray(key, warningMessage, (existing: T[]) => {
    const records = new Map(incoming.map((item) => [item.id, item]));
    existing.forEach((item) => records.set(item.id, item));
    return [...records.values()].sort((left, right) => right.date.localeCompare(left.date));
  }, 'sync');
}

function updateStoredArray<T>(
  key: string,
  warningMessage: string,
  update: (existing: T[]) => T[],
  source: 'local' | 'sync' = 'local',
): Promise<T[]> {
  if (maintenance) return Promise.reject(new Error('Local data is temporarily unavailable during account deletion.'));
  const scopedKey = getStorageKey(key);
  const previous = pendingArrayWrites.get(scopedKey) ?? Promise.resolve();
  const operation = previous.then(async () => {
    let existing: unknown;
    try {
      const serialized = await AsyncStorage.getItem(scopedKey);
      existing = serialized === null ? [] : JSON.parse(serialized);
      if (!Array.isArray(existing)) {
        throw new Error(`Stored value for ${key} is not an array`);
      }
    } catch (error) {
      console.warn(warningMessage, error);
      throw error;
    }
    const next = update(existing as T[]);
    await AsyncStorage.setItem(scopedKey, JSON.stringify(next));
    notifyLocalDataChanged(source);
    return next;
  });
  const tail = operation.then(() => undefined, () => undefined);
  pendingArrayWrites.set(scopedKey, tail);
  void tail.then(() => {
    if (pendingArrayWrites.get(scopedKey) === tail) {
      pendingArrayWrites.delete(scopedKey);
    }
  });
  return operation;
}

export function beginStorageMaintenance(): Promise<void> {
  if (maintenance) throw new Error('Another local data operation is in progress.');
  maintenance = true;
  return Promise.all([...pendingArrayWrites.values(), ...pendingPreferenceWrites.values()]).then(() => undefined);
}

export async function removeAccountStorage(accountId: string): Promise<void> {
  if (!maintenance) throw new Error('Account storage removal requires maintenance mode.');
  const keys = await AsyncStorage.getAllKeys();
  const suffix = `.account.${accountId}`;
  const accountKeys = keys.filter((key) => key.startsWith('fitflow.') && key.endsWith(suffix));
  if (activeAccountId === accountId) accountKeys.push(ACTIVE_ACCOUNT_KEY);
  if (accountKeys.length) await AsyncStorage.multiRemove(accountKeys);
  if (activeAccountId === accountId) activeAccountId = null;
}

export async function removeAllFitnessStorage(): Promise<void> {
  if (!maintenance) throw new Error('Local data removal requires maintenance mode.');
  const keys = await AsyncStorage.getAllKeys();
  const fitnessKeys = keys.filter((key) => key.startsWith('fitflow.'));
  if (fitnessKeys.length) await AsyncStorage.multiRemove(fitnessKeys);
  activeAccountId = null;
}

export function endStorageMaintenance(): void {
  maintenance = false;
  notifyLocalDataChanged();
}
