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
] as const;

let activeAccountId: string | null = null;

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

export async function setSyncPreferenceTimestamp(preference: SyncPreference): Promise<void> {
  await saveSyncPreferenceTimestamp(preference, new Date().toISOString());
}

export async function saveSyncPreferenceTimestamp(preference: SyncPreference, value: string): Promise<void> {
  await AsyncStorage.setItem(
    getStorageKey(`fitflow.sync.${preference}-updated-at`),
    value,
  );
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

export async function saveStoredValue<T>(key: string, value: T): Promise<void> {
  await AsyncStorage.setItem(getStorageKey(key), JSON.stringify(value));
  notifyLocalDataChanged();
}

export async function addStoredArrayItem<T>(
  key: string,
  item: T,
  maxItems: number,
  warningMessage: string,
): Promise<T[]> {
  const existing = await getStoredArray<T>(key, warningMessage);
  const next = [item, ...existing].slice(0, maxItems);
  await saveStoredValue(key, next);
  return next;
}
