import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { normalizeNutritionProfile } from '../domain/nutrition';
import { createProgramFromRoutine } from '../domain/training-program';
import type { SyncPayload } from './api-client';

const secureStore = vi.hoisted(() => {
  const values = new Map<string, string>();
  return {
    values,
    getItemAsync: vi.fn(async (key: string) => values.get(key) ?? null),
    setItemAsync: vi.fn(async (key: string, value: string) => { values.set(key, value); }),
    deleteItemAsync: vi.fn(async (key: string) => { values.delete(key); }),
  };
});

vi.mock('expo-secure-store', () => secureStore);

const payload: SyncPayload = {
  version: 1,
  ownerId: 'user-1',
  sessions: [],
  weightEntries: [],
  measurements: [],
  foodEntries: [],
  profile: normalizeNutritionProfile(),
  routine: ['Chest', 'Back'],
  program: createProgramFromRoutine(['Chest', 'Back']),
  profileUpdatedAt: '2026-01-01T00:00:00Z',
  routineUpdatedAt: '2026-01-01T00:00:00Z',
};

describe('offline authentication', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('EXPO_PUBLIC_API_URL', 'https://example.test');
    secureStore.values.clear();
    secureStore.values.set('workoutbuddy.api-session', JSON.stringify({
      accessToken: 'expired', refreshToken: 'refresh', expiresAt: 0,
    }));
    secureStore.values.set('workoutbuddy.api-account', JSON.stringify({ id: 'user-1', email: 'user@example.test' }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('keeps credentials when a refresh fails offline and retries successfully', async () => {
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new TypeError('Network unavailable'))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        userId: 'user-1', email: 'user@example.test', accessToken: 'new',
        refreshToken: 'new-refresh', expiresIn: 3600,
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(payload), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const api = await import('./api-client');
    await expect(api.uploadFitnessBatch(payload)).rejects.toBeInstanceOf(api.NetworkError);
    expect(await api.getCachedAccount()).toEqual({ id: 'user-1', email: 'user@example.test' });
    expect(secureStore.values.has('workoutbuddy.api-session')).toBe(true);
    await expect(api.uploadFitnessBatch(payload)).resolves.toBeUndefined();
  });

  it('clears credentials when the server rejects the refresh token', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 401 })));
    const api = await import('./api-client');
    await expect(api.uploadFitnessBatch(payload)).rejects.toMatchObject({ status: 401 });
    expect(await api.getCachedAccount()).toBeNull();
    expect(secureStore.values.has('workoutbuddy.api-session')).toBe(false);
  });

  it('registers without signing in before email verification', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    const api = await import('./api-client');
    await expect(api.signUp('new@example.test', 'Password123')).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('https://example.test/api/auth/register');
  });

  it('requests recovery emails and surfaces delivery errors', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }));
    vi.stubGlobal('fetch', fetchMock);
    const api = await import('./api-client');
    await api.requestAccountEmail('user@example.test', 'reset');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ email: 'user@example.test', purpose: 'reset' });
    await expect(api.requestAccountEmail('user@example.test', 'verify')).rejects.toMatchObject({ status: 503 });
  });

  it('does not treat an unexpected successful deletion response as confirmation', async () => {
    secureStore.values.set('workoutbuddy.api-session', JSON.stringify({
      accessToken: 'valid', refreshToken: 'refresh', expiresAt: Date.now() + 3600000,
    }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 200 })));
    const api = await import('./api-client');
    await expect(api.requestAccountDeletion('password', 'A'.repeat(64))).rejects.toThrow('invalid account deletion response');
    await expect(api.isAccountDeletionConfirmed('A'.repeat(64))).rejects.toThrow('invalid deletion status');
  });

  it('drains an existing sign-in and blocks new authentication during maintenance', async () => {
    let release!: (response: Response) => void;
    const login = new Promise<Response>((resolve) => { release = resolve; });
    vi.stubGlobal('fetch', vi.fn()
      .mockReturnValueOnce(login)
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'user-1', email: 'user@example.test' }), { status: 200 })));
    const api = await import('./api-client');
    const signingIn = api.signIn('user@example.test', 'password');
    const maintenance = api.beginAuthenticationMaintenance();
    await expect(api.signOut()).rejects.toThrow('temporarily unavailable');
    release(new Response(JSON.stringify({
      userId: 'user-1', email: 'user@example.test', accessToken: 'new',
      refreshToken: 'refresh', expiresIn: 3600,
    }), { status: 200 }));
    await Promise.all([signingIn, maintenance]);
    api.endAuthenticationMaintenance();
    expect(await api.getCachedAccount()).toEqual({ id: 'user-1', email: 'user@example.test' });
  });
});
