import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const values = new Map<string, string>();
  return {
    values,
    getItemAsync: vi.fn(async (key: string) => values.get(key) ?? null),
    setItemAsync: vi.fn(async (key: string, value: string) => { values.set(key, value); }),
    deleteItemAsync: vi.fn(async (key: string) => { values.delete(key); }),
    getCachedAccount: vi.fn(),
    beginAuthenticationMaintenance: vi.fn(),
    endAuthenticationMaintenance: vi.fn(),
    clearSignedOutDeviceSession: vi.fn(),
    beginStorageMaintenance: vi.fn(),
    endStorageMaintenance: vi.fn(),
    initializeStorageScope: vi.fn(),
    removeAllFitnessStorage: vi.fn(),
    pauseSyncForMaintenance: vi.fn(),
    resumeSyncAfterMaintenance: vi.fn(),
  };
});

vi.mock('expo-secure-store', () => mocks);
vi.mock('./api-client', () => mocks);
vi.mock('./storage', () => mocks);
vi.mock('./sync-service', () => mocks);

const key = 'workoutbuddy.pending-device-erase';

describe('device data erase', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    mocks.values.clear();
    mocks.getCachedAccount.mockResolvedValue(null);
    mocks.beginAuthenticationMaintenance.mockResolvedValue(undefined);
    mocks.clearSignedOutDeviceSession.mockResolvedValue(undefined);
    mocks.beginStorageMaintenance.mockResolvedValue(undefined);
    mocks.pauseSyncForMaintenance.mockResolvedValue(undefined);
    mocks.removeAllFitnessStorage.mockResolvedValue(undefined);
  });

  it('requires signing out before starting', async () => {
    mocks.getCachedAccount.mockResolvedValue({ id: 'one', email: 'user@example.test' });
    const service = await import('./device-erase');
    await service.initializeDeviceErase();
    await expect(service.beginDeviceErase()).rejects.toThrow('Sign out');
    expect(mocks.values.has(key)).toBe(false);
    expect(mocks.removeAllFitnessStorage).not.toHaveBeenCalled();
  });

  it('resumes interrupted local cleanup after restart', async () => {
    mocks.removeAllFitnessStorage.mockRejectedValueOnce(new Error('storage failed'));
    const service = await import('./device-erase');
    await service.initializeDeviceErase();
    await expect(service.beginDeviceErase()).rejects.toThrow('storage failed');
    expect(mocks.values.get(key)).toBe('true');
    expect(mocks.endStorageMaintenance).not.toHaveBeenCalled();
    vi.resetModules();
    const restarted = await import('./device-erase');
    await restarted.initializeDeviceErase();
    expect(restarted.getDeviceEraseState().pending).toBe(true);
    await restarted.retryDeviceErase();
    expect(mocks.values.has(key)).toBe(false);
    expect(mocks.endStorageMaintenance).toHaveBeenCalled();
  });

  it('does not erase local data if the recovery marker cannot be saved', async () => {
    mocks.setItemAsync.mockRejectedValueOnce(new Error('secure storage unavailable'));
    const service = await import('./device-erase');
    await service.initializeDeviceErase();
    await expect(service.beginDeviceErase()).rejects.toThrow('secure storage unavailable');
    expect(mocks.removeAllFitnessStorage).not.toHaveBeenCalled();
    expect(mocks.endStorageMaintenance).toHaveBeenCalled();
    expect(mocks.endAuthenticationMaintenance).toHaveBeenCalled();
  });
});
