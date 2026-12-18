import * as SecureStore from 'expo-secure-store';

import {
  beginAuthenticationMaintenance,
  clearSignedOutDeviceSession,
  endAuthenticationMaintenance,
  getCachedAccount,
} from './api-client';
import { beginStorageMaintenance, endStorageMaintenance, initializeStorageScope, removeAllFitnessStorage } from './storage';
import { pauseSyncForMaintenance, resumeSyncAfterMaintenance } from './sync-service';

const ERASE_KEY = 'workoutbuddy.pending-device-erase';

export type DeviceEraseState = {
  ready: boolean;
  pending: boolean;
  busy: boolean;
  error: string | null;
};

let state: DeviceEraseState = { ready: false, pending: false, busy: false, error: null };
let initialization: Promise<void> | null = null;
const listeners = new Set<(value: DeviceEraseState) => void>();

function update(patch: Partial<DeviceEraseState>): void {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener(state));
}

export const getDeviceEraseState = () => state;

export function subscribeToDeviceEraseState(listener: (value: DeviceEraseState) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function initializeDeviceErase(): Promise<void> {
  if (initialization) return initialization;
  initialization = (async () => {
    let acquired = false;
    let authAcquired = false;
    try {
      const stored = await SecureStore.getItemAsync(ERASE_KEY);
      if (stored !== null && stored !== 'true') throw new Error('Stored device erase state is invalid.');
      if (stored) {
        const storageReady = beginStorageMaintenance();
        acquired = true;
        const authReady = beginAuthenticationMaintenance();
        authAcquired = true;
        await Promise.all([storageReady, authReady, pauseSyncForMaintenance()]);
        await initializeStorageScope();
        update({ pending: true });
      }
      update({ ready: true, error: null });
    } catch (error) {
      if (acquired) endStorageMaintenance();
      if (authAcquired) endAuthenticationMaintenance();
      throw error;
    }
  })().catch((error: unknown) => {
    initialization = null;
    update({ ready: false, error: error instanceof Error ? error.message : 'Unable to load device erase status.' });
    throw error;
  });
  return initialization;
}

async function finishDeviceErase(): Promise<void> {
  await clearSignedOutDeviceSession();
  await removeAllFitnessStorage();
  await SecureStore.deleteItemAsync(ERASE_KEY);
  update({ pending: false, error: null });
  endAuthenticationMaintenance();
  endStorageMaintenance();
  resumeSyncAfterMaintenance();
}

export async function beginDeviceErase(): Promise<void> {
  if (state.busy || state.pending) throw new Error('A device erase is already in progress.');
  update({ busy: true, error: null });
  let saved = false;
  let acquired = false;
  let authAcquired = false;
  try {
    const storageReady = beginStorageMaintenance();
    acquired = true;
    const authReady = beginAuthenticationMaintenance();
    authAcquired = true;
    await Promise.all([storageReady, authReady, pauseSyncForMaintenance()]);
    if (await getCachedAccount()) throw new Error('Sign out before erasing device data.');
    await SecureStore.setItemAsync(ERASE_KEY, 'true');
    update({ pending: true });
    saved = true;
    await finishDeviceErase();
  } catch (error) {
    if (!saved && acquired) {
      if (authAcquired) endAuthenticationMaintenance();
      endStorageMaintenance();
      resumeSyncAfterMaintenance();
    }
    update({ error: error instanceof Error ? error.message : 'Unable to erase device data.' });
    throw error;
  } finally {
    update({ busy: false });
  }
}

export async function retryDeviceErase(): Promise<void> {
  if (state.busy || !state.pending) throw new Error('No device erase is ready to retry.');
  update({ busy: true, error: null });
  try {
    await finishDeviceErase();
  } catch (error) {
    update({ error: error instanceof Error ? error.message : 'Unable to erase device data.' });
    throw error;
  } finally {
    update({ busy: false });
  }
}
