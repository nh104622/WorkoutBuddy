import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { normalizeNutritionProfile } from '../domain/nutrition';
import { createProgramFromRoutine } from '../domain/training-program';

const mocks = vi.hoisted(() => {
  class NetworkError extends Error {}
  class ApiError extends Error {
    constructor(readonly status: number) { super('API error'); }
  }
  return {
    NetworkError,
    ApiError,
    getCachedAccount: vi.fn(),
    uploadFitnessBatch: vi.fn(),
    getFitnessPage: vi.fn(),
    loadFitnessData: vi.fn(),
    saveFitnessData: vi.fn(),
    getSyncPreferenceTimestamps: vi.fn(),
  };
});

vi.mock('react-native', () => ({ AppState: { addEventListener: vi.fn() } }));
vi.mock('./api-client', () => ({
  ...mocks,
  isApiConfigured: true,
}));
vi.mock('./fitness-data', () => ({
  loadFitnessData: mocks.loadFitnessData,
  saveFitnessData: mocks.saveFitnessData,
}));
vi.mock('./storage', () => ({
  initializeStorageScope: vi.fn(),
  activateAccountStorageScope: vi.fn(),
  getActiveAccountId: () => 'user-1',
  getSyncPreferenceTimestamps: mocks.getSyncPreferenceTimestamps,
}));

describe('sync retry and local changes', () => {
  const account = { id: 'user-1', email: 'user@example.test' };
  const timestamp = '2026-01-01T00:00:00.000Z';
  const data = {
    sessions: [], weightEntries: [], measurements: [], foodEntries: [],
    profile: normalizeNutritionProfile(), routine: ['Chest', 'Back'],
    program: createProgramFromRoutine(['Chest', 'Back']),
  };
  const payload = {
    ...data, ownerId: 'user-1', version: 1,
    profileUpdatedAt: timestamp, routineUpdatedAt: timestamp,
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetModules();
    vi.resetAllMocks();
    mocks.getCachedAccount.mockResolvedValue(account);
    mocks.loadFitnessData.mockResolvedValue(data);
    mocks.saveFitnessData.mockResolvedValue(undefined);
    mocks.uploadFitnessBatch.mockResolvedValue(undefined);
    mocks.getFitnessPage.mockResolvedValue({ revision: 'v1', nextOffset: null, data: payload });
    mocks.getSyncPreferenceTimestamps.mockResolvedValue({
      profileUpdatedAt: timestamp, routineUpdatedAt: timestamp,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('retries a transient connection failure after the retry delay', async () => {
    mocks.uploadFitnessBatch.mockRejectedValueOnce(new mocks.NetworkError('offline')).mockResolvedValue(undefined);
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const service = await import('./sync-service');
      await expect(service.syncNow()).rejects.toThrow('offline');
      expect(service.getSyncStatus().state).toBe('error');
      await vi.advanceTimersByTimeAsync(30_000);
      expect(mocks.uploadFitnessBatch).toHaveBeenCalledTimes(2);
      expect(service.getSyncStatus().state).toBe('synced');
    } finally {
      warning.mockRestore();
    }
  });

  it('runs another sync when local data changes while remote data is being applied', async () => {
    const service = await import('./sync-service');
    const { notifyLocalDataChanged } = await import('./data-change-events');
    mocks.getCachedAccount.mockResolvedValueOnce(null);
    await service.initializeSyncService();
    mocks.saveFitnessData.mockImplementationOnce(async () => {
      notifyLocalDataChanged('local');
      notifyLocalDataChanged('sync');
    });
    await service.syncNow();
    await vi.advanceTimersByTimeAsync(0);
    expect(mocks.uploadFitnessBatch).toHaveBeenCalledTimes(2);
    expect(mocks.saveFitnessData).toHaveBeenCalledTimes(2);
  });

  it('does not retry a non-transient server rejection automatically', async () => {
    mocks.uploadFitnessBatch.mockRejectedValue(new mocks.ApiError(400));
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const service = await import('./sync-service');
      await expect(service.syncNow()).rejects.toMatchObject({ status: 400 });
      await vi.advanceTimersByTimeAsync(300_000);
      expect(mocks.uploadFitnessBatch).toHaveBeenCalledTimes(1);
      expect(service.getSyncStatus().state).toBe('error');
    } finally {
      warning.mockRestore();
    }
  });

  it('waits for an in-flight sync and does not start another while maintenance is active', async () => {
    let finish!: () => void;
    mocks.uploadFitnessBatch.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
    const service = await import('./sync-service');
    const running = service.syncNow();
    await vi.waitFor(() => expect(mocks.uploadFitnessBatch).toHaveBeenCalled());
    const paused = service.pauseSyncForMaintenance();
    await service.syncNow();
    finish();
    await Promise.all([running, paused]);
    await vi.advanceTimersByTimeAsync(300_000);
    expect(mocks.uploadFitnessBatch).toHaveBeenCalledTimes(1);
  });

  it('uploads more than 5,000 records in bounded batches and downloads multiple pages', async () => {
    const weights = Array.from({ length: 5_101 }, (_, index) => ({
      id: `weight-${index}`, date: '2026-10-12', weight: 80,
    }));
    mocks.loadFitnessData.mockResolvedValue({ ...data, weightEntries: weights });
    const remoteWeights = [
      { id: 'remote-1', date: '2026-10-11', weight: 75 },
      { id: 'remote-2', date: '2026-10-10', weight: 74 },
    ];
    mocks.getFitnessPage
      .mockResolvedValueOnce({ revision: 'v1', nextOffset: 1, data: { ...payload, weightEntries: [remoteWeights[0]] } })
      .mockResolvedValueOnce({ revision: 'v1', nextOffset: null, data: { ...payload, weightEntries: [remoteWeights[1]] } });
    const service = await import('./sync-service');
    await service.syncNow();
    const batches = mocks.uploadFitnessBatch.mock.calls.map(([batch]) => batch);
    expect(batches).toHaveLength(52);
    expect(batches.flatMap((batch) => batch.weightEntries)).toEqual(weights);
    for (const batch of batches) {
      expect(batch.weightEntries.length).toBeLessThanOrEqual(100);
      expect(new TextEncoder().encode(JSON.stringify(batch)).length).toBeLessThanOrEqual(500_000);
    }
    expect(mocks.getFitnessPage).toHaveBeenNthCalledWith(1, 0, undefined);
    expect(mocks.getFitnessPage).toHaveBeenNthCalledWith(2, 1, 'v1');
    const saved = mocks.saveFitnessData.mock.calls[0][0];
    expect(saved.weightEntries).toHaveLength(5103);
    expect(saved.weightEntries).toEqual(expect.arrayContaining(remoteWeights));
  });

  it('keeps local data untouched after an interrupted batch and retries all batches', async () => {
    const weights = Array.from({ length: 101 }, (_, index) => ({
      id: `weight-${index}`, date: '2026-10-12', weight: 80,
    }));
    mocks.loadFitnessData.mockResolvedValue({ ...data, weightEntries: weights });
    mocks.uploadFitnessBatch
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new mocks.NetworkError('offline'))
      .mockResolvedValue(undefined);
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const service = await import('./sync-service');
      await expect(service.syncNow()).rejects.toThrow('offline');
      expect(mocks.saveFitnessData).not.toHaveBeenCalled();
      expect(mocks.getFitnessPage).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(30_000);
      expect(mocks.uploadFitnessBatch).toHaveBeenCalledTimes(4);
      expect(mocks.saveFitnessData.mock.calls[0][0].weightEntries).toEqual(weights);
    } finally {
      warning.mockRestore();
    }
  });

  it('splits batches by byte budget as well as record count', async () => {
    const weights = Array.from({ length: 90 }, (_, index) => ({
      id: `weight-${index}`, date: '2026-10-12', weight: 80, note: 'é'.repeat(2_000),
    }));
    mocks.loadFitnessData.mockResolvedValue({ ...data, weightEntries: weights });
    const service = await import('./sync-service');
    await service.syncNow();
    const batches = mocks.uploadFitnessBatch.mock.calls.map(([batch]) => batch);
    expect(batches.length).toBeGreaterThan(1);
    expect(batches.flatMap((batch) => batch.weightEntries)).toEqual(weights);
    for (const batch of batches) {
      expect(new TextEncoder().encode(JSON.stringify(batch)).length).toBeLessThanOrEqual(500_000);
    }
  });

  it('reports an oversized record without uploading or replacing local data', async () => {
    const weights = [{ id: 'large', date: '2026-10-12', weight: 80, note: 'x'.repeat(170_000) }];
    mocks.loadFitnessData.mockResolvedValue({ ...data, weightEntries: weights });
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const service = await import('./sync-service');
      await expect(service.syncNow()).rejects.toThrow('An activity record is too large to sync.');
      expect(mocks.uploadFitnessBatch).not.toHaveBeenCalled();
      expect(mocks.saveFitnessData).not.toHaveBeenCalled();
    } finally {
      warning.mockRestore();
    }
  });

  it('retries when the server snapshot changes between pages', async () => {
    const first = { ...payload, weightEntries: [{ id: 'a', date: '2026-10-12', weight: 80 }] };
    mocks.getFitnessPage
      .mockResolvedValueOnce({ revision: 'v1', nextOffset: 1, data: first })
      .mockRejectedValueOnce(new mocks.ApiError(409))
      .mockResolvedValue({ revision: 'v2', nextOffset: null, data: first });
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const service = await import('./sync-service');
      await expect(service.syncNow()).rejects.toMatchObject({ status: 409 });
      expect(mocks.saveFitnessData).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(30_000);
      expect(mocks.getFitnessPage).toHaveBeenLastCalledWith(0, undefined);
      expect(service.getSyncStatus().state).toBe('synced');
    } finally {
      warning.mockRestore();
    }
  });
});
