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
  ApiError,
  getCachedAccount,
  getFitnessPage,
  isApiConfigured,
  NetworkError,
  uploadFitnessBatch,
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
let maintenance = false;
let syncTimer: ReturnType<typeof setTimeout> | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let retryDelay = 30_000;

function clearRetry(): void {
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
}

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

const BATCH_SIZE = 100;
const BATCH_BYTE_BUDGET = 500_000;

function createSyncBatches(payload: SyncPayload): SyncPayload[] {
  const empty = (): SyncPayload => ({
    ...payload, sessions: [], weightEntries: [], measurements: [], foodEntries: [],
  });
  const baseSize = JSON.stringify(empty()).length * 3;
  if (baseSize > BATCH_BYTE_BUDGET) {
    throw new Error('The profile or workout program is too large to sync.');
  }
  const batches: SyncPayload[] = [];
  let batch = empty();
  let count = 0;
  let size = baseSize;
  const add = <T,>(records: T[], select: (item: SyncPayload) => T[]) => {
    for (const record of records) {
      const recordSize = JSON.stringify(record).length * 3 + 1;
      if (baseSize + recordSize > BATCH_BYTE_BUDGET) {
        throw new Error('An activity record is too large to sync.');
      }
      if (count === BATCH_SIZE || size + recordSize > BATCH_BYTE_BUDGET) {
        batches.push(batch);
        batch = empty();
        count = 0;
        size = baseSize;
      }
      select(batch).push(record);
      count++;
      size += recordSize;
    }
  };
  add(payload.sessions, (item) => item.sessions);
  add(payload.weightEntries, (item) => item.weightEntries);
  add(payload.measurements, (item) => item.measurements);
  add(payload.foodEntries, (item) => item.foodEntries);
  batches.push(batch);
  return batches;
}

async function syncFitnessData(payload: SyncPayload): Promise<SyncResponse> {
  for (const batch of createSyncBatches(payload)) {
    await uploadFitnessBatch(batch);
  }
  let revision: string | undefined;
  let offset = 0;
  let combined: SyncResponse | undefined;
  do {
    const page = await getFitnessPage(offset, revision);
    if (!isObject(page) || typeof page.revision !== 'string' || !page.revision
      || (page.nextOffset !== null && (typeof page.nextOffset !== 'number'
        || !Number.isSafeInteger(page.nextOffset) || page.nextOffset <= offset))) {
      throw new Error('The server returned an invalid sync page.');
    }
    if (revision !== undefined && page.revision !== revision) {
      throw new Error('The server returned inconsistent sync pages.');
    }
    const data = parseSyncPayload(page.data);
    if (data.ownerId !== payload.ownerId) {
      throw new Error('The server returned data for a different account.');
    }
    const count = data.sessions.length + data.weightEntries.length + data.measurements.length + data.foodEntries.length;
    if (count > BATCH_SIZE || (page.nextOffset !== null && page.nextOffset !== offset + count)) {
      throw new Error('The server returned an invalid sync page cursor.');
    }
    revision = page.revision;
    if (combined) {
      combined.sessions.push(...data.sessions);
      combined.weightEntries.push(...data.weightEntries);
      combined.measurements.push(...data.measurements);
      combined.foodEntries.push(...data.foodEntries);
    } else {
      combined = data;
    }
    if (page.nextOffset === null) return combined;
    if (typeof page.nextOffset !== 'number') throw new Error('The server returned an invalid sync page cursor.');
    offset = page.nextOffset;
  } while (true);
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
    }, account.id);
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
  if (maintenance) return;
  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }

  if (syncInFlight) {
    syncRequestedWhileRunning = true;
    return syncInFlight;
  }

  clearRetry();
  syncInFlight = syncCurrentAccount()
    .then(() => {
      retryDelay = 30_000;
    })
    .catch(async (error: unknown) => {
      const message = error instanceof Error ? error.message : 'Unable to sync data.';
      console.warn('WorkoutBuddy sync failed', error);
      const account = await getCachedAccount();
      setStatus(account
        ? { state: 'error', error: message }
        : { state: isApiConfigured ? 'signed-out' : 'offline-only' });
      if (account && (error instanceof NetworkError
        || (error instanceof ApiError && (error.status >= 500 || error.status === 408 || error.status === 409 || error.status === 429)))) {
        retryTimer = setTimeout(() => {
          retryTimer = null;
          void syncNow().catch(() => undefined);
        }, retryDelay);
        retryDelay = Math.min(retryDelay * 2, 300_000);
      }
      throw error;
    })
    .finally(() => {
      syncInFlight = null;
      if (syncRequestedWhileRunning && !maintenance) {
        syncRequestedWhileRunning = false;
        void syncNow().catch(() => undefined);
      }
    });

  return syncInFlight;
}

function scheduleSync(): void {
  if (maintenance || applyingServerData || !isApiConfigured) {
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

export async function pauseSyncForMaintenance(): Promise<void> {
  maintenance = true;
  syncRequestedWhileRunning = false;
  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  clearRetry();
  if (syncInFlight) {
    try {
      await syncInFlight;
    } catch {
      // The sync service already reports the failure.
    }
  }
  clearRetry();
}

export function resumeSyncAfterMaintenance(): void {
  maintenance = false;
  syncRequestedWhileRunning = false;
  void handleAuthenticationChanged().catch((error: unknown) => {
    console.warn('Unable to resume synchronization', error);
  });
}

export async function handleAuthenticationChanged(): Promise<void> {
  const account = await getCachedAccount();
  if (!account) {
    clearRetry();
    retryDelay = 30_000;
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
  subscribeToLocalDataChanges((source) => {
    if (source === 'local') {
      if (applyingServerData) {
        syncRequestedWhileRunning = true;
      } else {
        scheduleSync();
      }
    }
  });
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
