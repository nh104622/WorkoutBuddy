import { getRandomBytesAsync } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

import {
  beginAuthenticationMaintenance,
  clearDeletedAccountSession,
  endAuthenticationMaintenance,
  getCachedAccount,
  isAccountDeletionConfirmed,
  requestAccountDeletion,
  signInForDeletion,
  type ApiAccount,
} from './api-client';
import {
  beginStorageMaintenance,
  endStorageMaintenance,
  initializeStorageScope,
  removeAccountStorage,
} from './storage';
import { pauseSyncForMaintenance, resumeSyncAfterMaintenance } from './sync-service';

const DELETION_KEY = 'workoutbuddy.pending-account-deletion';

type PendingDeletion = {
  account: ApiAccount;
  receipt: string;
  removeLocal: boolean;
  confirmed: boolean;
};

export type DeletionState = {
  ready: boolean;
  pending: PendingDeletion | null;
  busy: boolean;
  error: string | null;
};

let state: DeletionState = { ready: false, pending: null, busy: false, error: null };
let initialization: Promise<void> | null = null;
const listeners = new Set<(value: DeletionState) => void>();

function update(patch: Partial<DeletionState>): void {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener(state));
}

export function getDeletionState(): DeletionState {
  return state;
}

export function subscribeToDeletionState(listener: (value: DeletionState) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function parsePending(value: string): PendingDeletion {
  const parsed: unknown = JSON.parse(value);
  if (typeof parsed !== 'object' || parsed === null || !('account' in parsed)
    || typeof parsed.account !== 'object' || parsed.account === null
    || !('id' in parsed.account) || typeof parsed.account.id !== 'string' || !parsed.account.id
    || !('email' in parsed.account) || typeof parsed.account.email !== 'string' || !parsed.account.email
    || !('receipt' in parsed) || typeof parsed.receipt !== 'string' || !/^[0-9A-F]{64}$/.test(parsed.receipt)
    || !('removeLocal' in parsed) || typeof parsed.removeLocal !== 'boolean'
    || !('confirmed' in parsed) || typeof parsed.confirmed !== 'boolean') {
    throw new Error('Stored account deletion details are invalid. Local data has not been removed.');
  }
  return {
    account: { id: parsed.account.id, email: parsed.account.email },
    receipt: parsed.receipt,
    removeLocal: parsed.removeLocal,
    confirmed: parsed.confirmed,
  };
}

async function savePending(pending: PendingDeletion): Promise<void> {
  await SecureStore.setItemAsync(DELETION_KEY, JSON.stringify(pending));
  update({ pending });
}

export function initializeAccountDeletion(): Promise<void> {
  if (initialization) return initialization;
  initialization = (async () => {
    let acquired = false;
    let authAcquired = false;
    try {
      const stored = await SecureStore.getItemAsync(DELETION_KEY);
      if (stored) {
        const pending = parsePending(stored);
        const storageReady = beginStorageMaintenance();
        acquired = true;
        const authReady = beginAuthenticationMaintenance();
        authAcquired = true;
        await Promise.all([storageReady, authReady, pauseSyncForMaintenance()]);
        await initializeStorageScope();
        update({ pending });
      }
      update({ ready: true, error: null });
    } catch (error) {
      if (acquired) endStorageMaintenance();
      if (authAcquired) endAuthenticationMaintenance();
      throw error;
    }
  })().catch((error: unknown) => {
    initialization = null;
    update({ ready: false, error: error instanceof Error ? error.message : 'Unable to load account deletion status.' });
    throw error;
  });
  return initialization;
}

async function completeDeletion(pending: PendingDeletion, password: string): Promise<void> {
  if (!pending.confirmed) {
    let confirmed = await isAccountDeletionConfirmed(pending.receipt);
    if (!confirmed) {
      if (!password) throw new Error('Enter your password to retry account deletion.');
      let account = await getCachedAccount();
      const needsSignIn = !account;
      if (!account) account = await signInForDeletion(pending.account.email, password);
      if (account.id !== pending.account.id) {
        if (needsSignIn) await clearDeletedAccountSession(account.id);
        throw new Error('The signed-in account does not match the account being deleted.');
      }
      try {
        await requestAccountDeletion(password, pending.receipt);
        confirmed = true;
      } catch (error) {
        try {
          confirmed = await isAccountDeletionConfirmed(pending.receipt);
        } catch {
          throw error;
        }
        if (!confirmed) throw error;
      }
    }
    pending = { ...pending, confirmed: true };
    await savePending(pending);
  }
  if (pending.removeLocal) await removeAccountStorage(pending.account.id);
  await clearDeletedAccountSession(pending.account.id);
  await SecureStore.deleteItemAsync(DELETION_KEY);
  update({ pending: null, error: null });
  endAuthenticationMaintenance();
  endStorageMaintenance();
  resumeSyncAfterMaintenance();
}

export async function beginAccountDeletion(account: ApiAccount, password: string, removeLocal: boolean): Promise<void> {
  if (state.busy || state.pending) throw new Error('An account deletion is already in progress.');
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
    const authenticated = await signInForDeletion(account.email, password);
    if (authenticated.id !== account.id) {
      await clearDeletedAccountSession(authenticated.id);
      throw new Error('The signed-in account changed.');
    }
    const bytes = await getRandomBytesAsync(32);
    const receipt = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
    const pending = { account, receipt, removeLocal, confirmed: false };
    await savePending(pending);
    saved = true;
    await completeDeletion(pending, password);
  } catch (error) {
    if (!saved && acquired) {
      if (authAcquired) endAuthenticationMaintenance();
      endStorageMaintenance();
      resumeSyncAfterMaintenance();
    }
    update({ error: error instanceof Error ? error.message : 'Unable to delete the account.' });
    throw error;
  } finally {
    update({ busy: false });
  }
}

export async function retryAccountDeletion(password: string): Promise<void> {
  if (state.busy || !state.pending) throw new Error('No account deletion is ready to retry.');
  update({ busy: true, error: null });
  try {
    await completeDeletion(state.pending, password);
  } catch (error) {
    update({ error: error instanceof Error ? error.message : 'Unable to complete account deletion.' });
    throw error;
  } finally {
    update({ busy: false });
  }
}

export async function leavePendingAccountDeletion(): Promise<void> {
  if (state.busy || !state.pending || state.pending.confirmed) {
    throw new Error('This account deletion cannot be dismissed.');
  }
  update({ busy: true, error: null });
  try {
    await SecureStore.deleteItemAsync(DELETION_KEY);
    update({ pending: null });
    endAuthenticationMaintenance();
    endStorageMaintenance();
    resumeSyncAfterMaintenance();
  } catch (error) {
    update({ error: error instanceof Error ? error.message : 'Unable to continue.' });
    throw error;
  } finally {
    update({ busy: false });
  }
}
