import * as SecureStore from 'expo-secure-store';

import type { FitnessData } from './fitness-data';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL?.replace(/\/+$/, '');
const SESSION_KEY = 'workoutbuddy.api-session';
const ACCOUNT_KEY = 'workoutbuddy.api-account';
let authenticationMaintenance = false;
const pendingAuthentication = new Set<Promise<void>>();

type ApiSession = {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
};

export type ApiAccount = {
  id: string;
  email: string;
};

type TokenResponse = {
  userId: string;
  email: string;
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
};

export type SyncPayload = FitnessData & {
  version: 1;
  ownerId: string;
  profileUpdatedAt: string;
  routineUpdatedAt: string;
};

export type SyncResponse = SyncPayload;

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'ApiError';
  }
}

export class NetworkError extends Error {
  constructor(cause: unknown) {
    super('Unable to reach the WorkoutBuddy server.', { cause });
    this.name = 'NetworkError';
  }
}

async function fetchApi(input: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(input, init);
  } catch (error) {
    throw new NetworkError(error);
  }
}

export const isApiConfigured = Boolean(API_BASE_URL);

function getApiUrl(path: string): string {
  if (!API_BASE_URL) {
    throw new Error('The WorkoutBuddy API URL is not configured.');
  }
  return `${API_BASE_URL}${path}`;
}

async function parseError(response: Response): Promise<ApiError> {
  const responseText = await response.text();
  let message = responseText || `API request failed with status ${response.status}.`;

  if (responseText) {
    try {
      const body: unknown = JSON.parse(responseText);
      if (typeof body === 'object' && body !== null) {
        const record = body as Record<string, unknown>;
        if (typeof record.message === 'string') {
          message = record.message;
        } else if (typeof record.title === 'string') {
          message = record.title;
        } else if (Array.isArray(record.errors)) {
          message = record.errors
            .map((item) => {
              if (typeof item === 'object' && item !== null && 'description' in item) {
                return String(item.description);
              }
              return '';
            })
            .filter(Boolean)
            .join('\n') || message;
        }
      }
    } catch {
      message = responseText;
    }
  }

  return new ApiError(message, response.status);
}

async function saveTokenResponse(response: TokenResponse): Promise<ApiSession> {
  if (
    typeof response.accessToken !== 'string'
    || typeof response.refreshToken !== 'string'
    || typeof response.expiresIn !== 'number'
    || typeof response.userId !== 'string'
    || typeof response.email !== 'string'
  ) {
    throw new Error('The WorkoutBuddy API returned an invalid authentication response.');
  }

  const session: ApiSession = {
    accessToken: response.accessToken,
    refreshToken: response.refreshToken,
    expiresAt: Date.now() + response.expiresIn * 1000,
  };
  await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(session));
  await SecureStore.setItemAsync(
    ACCOUNT_KEY,
    JSON.stringify({ id: response.userId, email: response.email } satisfies ApiAccount),
  );
  return session;
}

async function clearSession(): Promise<void> {
  await Promise.all([
    SecureStore.deleteItemAsync(SESSION_KEY),
    SecureStore.deleteItemAsync(ACCOUNT_KEY),
  ]);
}

async function readSession(): Promise<ApiSession | null> {
  const serialized = await SecureStore.getItemAsync(SESSION_KEY);
  if (!serialized) {
    return null;
  }

  const value: unknown = JSON.parse(serialized);
  if (
    typeof value !== 'object'
    || value === null
    || !('accessToken' in value)
    || typeof value.accessToken !== 'string'
    || !('refreshToken' in value)
    || typeof value.refreshToken !== 'string'
    || !('expiresAt' in value)
    || typeof value.expiresAt !== 'number'
  ) {
    await clearSession();
    throw new Error('Stored API credentials are invalid. Please sign in again.');
  }

  return value as ApiSession;
}

async function fetchToken(path: string, body: unknown): Promise<ApiSession> {
  const response = await fetchApi(getApiUrl(path), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw await parseError(response);
  }

  return saveTokenResponse(await response.json() as TokenResponse);
}

async function refreshSession(session: ApiSession): Promise<ApiSession> {
  try {
    return await fetchToken('/api/auth/refresh', { refreshToken: session.refreshToken });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      await clearSession();
    }
    throw error;
  }
}

async function getValidSession(): Promise<ApiSession> {
  const session = await readSession();
  if (!session) {
    throw new ApiError('Sign in to sync your data.', 401);
  }
  if (session.expiresAt <= Date.now() + 30_000) {
    return refreshSession(session);
  }
  return session;
}

async function authorizedRequest(path: string, init: RequestInit = {}): Promise<Response> {
  let session = await getValidSession();
  const send = (token: string) => fetchApi(getApiUrl(path), {
    ...init,
    headers: {
      ...init.headers,
      Authorization: `Bearer ${token}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });

  let response = await send(session.accessToken);
  if (response.status === 401) {
    session = await refreshSession(session);
    response = await send(session.accessToken);
  }
  if (response.status === 401) {
    await clearSession();
  }
  return response;
}

export async function getCachedAccount(): Promise<ApiAccount | null> {
  const serialized = await SecureStore.getItemAsync(ACCOUNT_KEY);
  if (!serialized) {
    return null;
  }
  const value: unknown = JSON.parse(serialized);
  if (
    typeof value !== 'object'
    || value === null
    || !('id' in value)
    || typeof value.id !== 'string'
    || !('email' in value)
    || typeof value.email !== 'string'
  ) {
    await SecureStore.deleteItemAsync(ACCOUNT_KEY);
    throw new Error('Stored account details are invalid. Please sign in again.');
  }
  return value as ApiAccount;
}

function trackAuthentication<T>(operation: () => Promise<T>): Promise<T> {
  if (authenticationMaintenance) return Promise.reject(new Error('Account changes are temporarily unavailable.'));
  const result = operation();
  const tail = result.then(() => undefined, () => undefined);
  pendingAuthentication.add(tail);
  void tail.then(() => pendingAuthentication.delete(tail));
  return result;
}

export function beginAuthenticationMaintenance(): Promise<void> {
  if (authenticationMaintenance) throw new Error('Another account operation is in progress.');
  authenticationMaintenance = true;
  return Promise.all([...pendingAuthentication]).then(() => undefined);
}

export function endAuthenticationMaintenance(): void {
  authenticationMaintenance = false;
}

async function signInCore(email: string, password: string): Promise<ApiAccount> {
  const session = await fetchToken('/api/auth/login', { email, password });
  const response = await fetch(getApiUrl('/api/account/me'), {
    headers: { Authorization: `Bearer ${session.accessToken}` },
  });
  if (!response.ok) {
    await clearSession();
    throw await parseError(response);
  }

  const account = await response.json() as ApiAccount;
  await SecureStore.setItemAsync(ACCOUNT_KEY, JSON.stringify(account));
  return account;
}

export function signIn(email: string, password: string): Promise<ApiAccount> {
  return trackAuthentication(() => signInCore(email, password));
}

export function signInForDeletion(email: string, password: string): Promise<ApiAccount> {
  if (!authenticationMaintenance) return Promise.reject(new Error('Account deletion requires maintenance mode.'));
  return signInCore(email, password);
}

export function signUp(email: string, password: string): Promise<void> {
  return trackAuthentication(async () => {
    const response = await fetchApi(getApiUrl('/api/auth/register'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (!response.ok) {
      throw await parseError(response);
    }
  });
}

export async function requestAccountEmail(email: string, purpose: 'verify' | 'reset'): Promise<void> {
  const response = await fetchApi(getApiUrl('/api/auth/request-email'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, purpose }),
  });
  if (!response.ok) throw await parseError(response);
}

export function signOut(): Promise<boolean> {
  return trackAuthentication(async () => {
    const session = await readSession();
    if (!session) {
      await clearSession();
      return true;
    }

    let revoked = false;
    try {
      const response = await authorizedRequest('/api/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ refreshToken: session.refreshToken }),
      });
      if (!response.ok) {
        throw await parseError(response);
      }
      revoked = true;
    } catch (error) {
      if (!(error instanceof NetworkError || error instanceof ApiError)) {
        throw error;
      }
    } finally {
      await clearSession();
    }
    return revoked;
  });
}

export async function requestAccountDeletion(password: string, receipt: string): Promise<void> {
  const response = await authorizedRequest('/api/account/delete', {
    method: 'POST',
    body: JSON.stringify({ password, receipt }),
  });
  if (!response.ok) throw await parseError(response);
  if (response.status !== 204) throw new Error('The server returned an invalid account deletion response.');
}

export async function isAccountDeletionConfirmed(receipt: string): Promise<boolean> {
  const response = await fetchApi(getApiUrl('/api/account/deletion-status'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ receipt }),
  });
  if (response.status === 404) return false;
  if (!response.ok) throw await parseError(response);
  if (response.status !== 204) throw new Error('The server returned an invalid deletion status.');
  return true;
}

export async function clearDeletedAccountSession(accountId: string): Promise<void> {
  const account = await getCachedAccount();
  if (account && account.id !== accountId) {
    throw new Error('The active account changed during account deletion.');
  }
  await clearSession();
}

export async function clearSignedOutDeviceSession(): Promise<void> {
  if (await getCachedAccount()) throw new Error('Sign out before erasing device data.');
  await clearSession();
}

export async function uploadFitnessBatch(payload: SyncPayload): Promise<void> {
  const response = await authorizedRequest('/api/sync/batches', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw await parseError(response);
  }
}

export async function getFitnessPage(offset: number, revision?: string): Promise<unknown> {
  const query = `offset=${offset}${revision ? `&revision=${encodeURIComponent(revision)}` : ''}`;
  const response = await authorizedRequest(`/api/sync/pages?${query}`);
  if (!response.ok) {
    throw await parseError(response);
  }
  return await response.json() as unknown;
}
