import { AppState } from 'react-native';

import { normalizeNutritionProfile, type FoodEntry, type NutritionProfile } from '../domain/nutrition';
import { createProgramFromRoutine, isWorkoutProgram } from '../domain/training-program';
import {
  normalizeSplit,
  type BodyMeasurementEntry,
  type MuscleGroup,
  type WeightEntry,
  type WorkoutSession,
} from '../domain/workout';
import {
  getCachedAccount,
  isApiConfigured,
  syncFitnessData,
  type SyncPayload,
  type SyncResponse,
} from './api-client';
import { loadFitnessData, saveFitnessData } from './fitness-data';
import {
  activateAccountStorageScope,
  getActiveAccountId,
  getSyncPreferenceTimestamps,
  initializeStorageScope,
} from './storage';
import { subscribeToLocalDataChanges } from './data-change-events';

export type SyncStatus = {
  state: 'starting' | 'offline-only' | 'signed-out' | 'syncing' | 'synced' | 'error';
  email?: string;
  lastSyncedAt?: string;
  error?: string;
};

const listeners = new Set<(status: SyncStatus) => void>();
let status: SyncStatus = { state: 'starting' };
let initialized = false;
let applyingServerData = false;
let syncInFlight: Promise<void> | null = null;
let syncRequestedWhileRunning = false;
let syncTimer: ReturnType<typeof setTimeout> | null = null;

function setStatus(next: SyncStatus): void {
  status = next;
  listeners.forEach((listener) => listener(status));
}

export function getSyncStatus(): SyncStatus {
  return status;
}

export function subscribeToSyncStatus(listener: (status: SyncStatus) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isRecordArray<T>(value: unknown): value is T[] {
  return Array.isArray(value)
    && value.every((item) => isObject(item) && typeof item.id === 'string' && typeof item.date === 'string');
}

function mergeRecordsById<T extends { id: string; date: string }>(
  syncedRecords: T[],
  localRecords: T[],
): T[] {
  const recordsById = new Map(syncedRecords.map((record) => [record.id, record]));
  localRecords.forEach((record) => recordsById.set(record.id, record));
  return [...recordsById.values()].sort((first, second) => second.date.localeCompare(first.date));
}

function parseSyncPayload(value: unknown): SyncResponse {
  if (
    !isObject(value)
    || value.version !== 1
    || typeof value.ownerId !== 'string'
    || !isRecordArray<WorkoutSession>(value.sessions)
    || !isRecordArray<WeightEntry>(value.weightEntries)
    || !isRecordArray<BodyMeasurementEntry>(value.measurements)
    || !isRecordArray<FoodEntry>(value.foodEntries)
    || !isObject(value.profile)
    || !Array.isArray(value.routine)
    || typeof value.profileUpdatedAt !== 'string'
    || typeof value.routineUpdatedAt !== 'string'
  ) {
    throw new Error('The server returned an invalid WorkoutBuddy sync record.');
  }

  const validRoutineDays = value.routine.filter((day): day is MuscleGroup =>
    typeof day === 'string'
    && ['Chest', 'Back', 'Legs', 'Arms', 'Shoulders', 'Core', 'Cardio', 'Rest'].includes(day),
  );

  if (validRoutineDays.length !== value.routine.length) {
    throw new Error('The server returned an invalid routine.');
  }
  const routine = normalizeSplit(validRoutineDays);
  const program = value.program === undefined || value.program === null
    ? createProgramFromRoutine(routine)
    : isWorkoutProgram(value.program)
      ? value.program
      : null;
  if (!program) {
    throw new Error('The server returned an invalid workout program.');
  }

  return {
    version: 1,
    ownerId: value.ownerId,
    sessions: value.sessions,
    weightEntries: value.weightEntries,
    measurements: value.measurements,
    foodEntries: value.foodEntries,
    profile: normalizeNutritionProfile(value.profile as Partial<NutritionProfile>),
    routine,
    program,
    profileUpdatedAt: value.profileUpdatedAt,
    routineUpdatedAt: value.routineUpdatedAt,
  };
}

async function syncCurrentAccount(): Promise<void> {
  if (!isApiConfigured) {
    setStatus({ state: 'offline-only' });
    return;
  }

  const account = await getCachedAccount();
  if (!account) {
    setStatus({ state: 'signed-out' });
    return;
  }

  await activateAccountStorageScope(account.id);
  setStatus({ state: 'syncing', email: account.email });
  const [localData, preferenceTimestamps] = await Promise.all([
    loadFitnessData(),
    getSyncPreferenceTimestamps(),
  ]);
  if (getActiveAccountId() !== account.id) {
    throw new Error('The active account changed during sync. Try again.');
  }

  const payload: SyncPayload = {
    ...localData,
    version: 1,
    ownerId: account.id,
    ...preferenceTimestamps,
  };
  const serverPayload = parseSyncPayload(await syncFitnessData(payload));
  const [latestAccount, latestLocalData, latestPreferenceTimestamps] = await Promise.all([
    getCachedAccount(),
    loadFitnessData(),
    getSyncPreferenceTimestamps(),
  ]);
  if (latestAccount?.id !== account.id || getActiveAccountId() !== account.id) {
    throw new Error('The active account changed during sync. Try again.');
  }
  if (serverPayload.ownerId !== account.id) {
    throw new Error('The server returned data for a different account.');
  }

  const profileUpdatedLocally = Date.parse(latestPreferenceTimestamps.profileUpdatedAt)
    > Date.parse(serverPayload.profileUpdatedAt);
  const routineUpdatedLocally = Date.parse(latestPreferenceTimestamps.routineUpdatedAt)
    > Date.parse(serverPayload.routineUpdatedAt);
  const mergedPayload: SyncPayload = {
    ...serverPayload,
    sessions: mergeRecordsById(serverPayload.sessions, latestLocalData.sessions),
    weightEntries: mergeRecordsById(serverPayload.weightEntries, latestLocalData.weightEntries),
    measurements: mergeRecordsById(serverPayload.measurements, latestLocalData.measurements),
    foodEntries: mergeRecordsById(serverPayload.foodEntries, latestLocalData.foodEntries),
    profile: profileUpdatedLocally ? latestLocalData.profile : serverPayload.profile,
    profileUpdatedAt: profileUpdatedLocally
      ? latestPreferenceTimestamps.profileUpdatedAt
      : serverPayload.profileUpdatedAt,
    routine: routineUpdatedLocally ? latestLocalData.routine : serverPayload.routine,
    program: routineUpdatedLocally ? latestLocalData.program : serverPayload.program,
    routineUpdatedAt: routineUpdatedLocally
      ? latestPreferenceTimestamps.routineUpdatedAt
      : serverPayload.routineUpdatedAt,
  };

  applyingServerData = true;
  try {
    await saveFitnessData(mergedPayload, {
      profileUpdatedAt: mergedPayload.profileUpdatedAt,
      routineUpdatedAt: mergedPayload.routineUpdatedAt,
    });
  } finally {
    applyingServerData = false;
  }

  setStatus({
    state: 'synced',
    email: account.email,
    lastSyncedAt: new Date().toISOString(),
  });
}

export async function syncNow(): Promise<void> {
  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }

  if (syncInFlight) {
    syncRequestedWhileRunning = true;
    return syncInFlight;
  }

  syncInFlight = syncCurrentAccount()
    .catch(async (error: unknown) => {
      const message = error instanceof Error ? error.message : 'Unable to sync data.';
      console.warn('WorkoutBuddy sync failed', error);
      const account = await getCachedAccount();
      setStatus(account
        ? { state: 'error', error: message }
        : { state: isApiConfigured ? 'signed-out' : 'offline-only' });
      throw error;
    })
    .finally(() => {
      syncInFlight = null;
      if (syncRequestedWhileRunning) {
        syncRequestedWhileRunning = false;
        void syncNow().catch(() => undefined);
      }
    });

  return syncInFlight;
}

function scheduleSync(): void {
  if (applyingServerData || !isApiConfigured) {
    return;
  }

  if (syncTimer) {
    clearTimeout(syncTimer);
  }
  syncTimer = setTimeout(() => {
    syncTimer = null;
    void syncNow().catch(() => undefined);
  }, 600);
}

export async function handleAuthenticationChanged(): Promise<void> {
  const account = await getCachedAccount();
  if (!account) {
    setStatus({ state: isApiConfigured ? 'signed-out' : 'offline-only' });
    return;
  }
  await activateAccountStorageScope(account.id);
  void syncNow().catch(() => undefined);
}

export async function initializeSyncService(): Promise<void> {
  if (initialized) {
    return;
  }
  initialized = true;

  await initializeStorageScope();
  subscribeToLocalDataChanges(scheduleSync);
  AppState.addEventListener('change', (nextState) => {
    if (nextState === 'active') {
      void syncNow().catch(() => undefined);
    }
  });

  if (!isApiConfigured) {
    setStatus({ state: 'offline-only' });
    return;
  }

  const account = await getCachedAccount();
  if (!account) {
    setStatus({ state: 'signed-out' });
    return;
  }
  await activateAccountStorageScope(account.id);
  void syncNow().catch(() => undefined);
}
