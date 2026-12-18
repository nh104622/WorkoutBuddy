import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const values = new Map<string, string>();
  return {
    values,
    getItemAsync: vi.fn(async (key: string) => values.get(key) ?? null),
    setItemAsync: vi.fn(async (key: string, value: string) => { values.set(key, value); }),
    deleteItemAsync: vi.fn(async (key: string) => { values.delete(key); }),
    getRandomBytesAsync: vi.fn(async () => new Uint8Array(32).fill(42)),
    getCachedAccount: vi.fn(),
    signInForDeletion: vi.fn(),
    beginAuthenticationMaintenance: vi.fn(),
    endAuthenticationMaintenance: vi.fn(),
    isAccountDeletionConfirmed: vi.fn(),
    requestAccountDeletion: vi.fn(),
    clearDeletedAccountSession: vi.fn(),
    beginStorageMaintenance: vi.fn(),
    endStorageMaintenance: vi.fn(),
    initializeStorageScope: vi.fn(),
    removeAccountStorage: vi.fn(),
    pauseSyncForMaintenance: vi.fn(),
    resumeSyncAfterMaintenance: vi.fn(),
  };
});

vi.mock('expo-secure-store', () => mocks);
vi.mock('expo-crypto', () => mocks);
vi.mock('./api-client', () => mocks);
vi.mock('./storage', () => mocks);
vi.mock('./sync-service', () => mocks);

const account = { id: 'user-1', email: 'user@example.test' };
const key = 'workoutbuddy.pending-account-deletion';

describe('account deletion recovery', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    mocks.values.clear();
    mocks.getCachedAccount.mockResolvedValue(account);
    mocks.signInForDeletion.mockResolvedValue(account);
    mocks.beginAuthenticationMaintenance.mockResolvedValue(undefined);
    mocks.isAccountDeletionConfirmed.mockResolvedValue(false);
    mocks.requestAccountDeletion.mockResolvedValue(undefined);
    mocks.clearDeletedAccountSession.mockResolvedValue(undefined);
    mocks.removeAccountStorage.mockResolvedValue(undefined);
    mocks.beginStorageMaintenance.mockResolvedValue(undefined);
    mocks.pauseSyncForMaintenance.mockResolvedValue(undefined);
  });

  it.each([true, false])('persists confirmation and respects local removal choice: %s', async (removeLocal) => {
    mocks.requestAccountDeletion.mockImplementation(async () => {
      expect(JSON.parse(mocks.values.get(key) ?? 'null')).toMatchObject({
        account, removeLocal, confirmed: false, receipt: '2A'.repeat(32),
      });
    });
    const service = await import('./account-deletion');
    await service.initializeAccountDeletion();
    await service.beginAccountDeletion(account, 'password', removeLocal);
    expect(mocks.removeAccountStorage).toHaveBeenCalledTimes(removeLocal ? 1 : 0);
    expect(mocks.clearDeletedAccountSession).toHaveBeenCalledWith(account.id);
    expect(mocks.values.has(key)).toBe(false);
    expect(mocks.endStorageMaintenance).toHaveBeenCalled();
  });

  it('recovers after a lost response and restart without persisting the password', async () => {
    mocks.requestAccountDeletion.mockRejectedValueOnce(new Error('connection lost'));
    const service = await import('./account-deletion');
    await service.initializeAccountDeletion();
    await expect(service.beginAccountDeletion(account, 'secret-password', true)).rejects.toThrow('connection lost');
    expect(mocks.values.get(key)).not.toContain('secret-password');
    expect(mocks.removeAccountStorage).not.toHaveBeenCalled();
    expect(mocks.clearDeletedAccountSession).not.toHaveBeenCalled();

    vi.resetModules();
    mocks.isAccountDeletionConfirmed.mockResolvedValue(true);
    const restarted = await import('./account-deletion');
    await restarted.initializeAccountDeletion();
    expect(restarted.getDeletionState().pending?.account).toEqual(account);
    await restarted.retryAccountDeletion('');
    expect(mocks.removeAccountStorage).toHaveBeenCalledWith(account.id);
    expect(mocks.values.has(key)).toBe(false);
  });

  it('keeps confirmed deletion pending until failed local cleanup can be retried', async () => {
    mocks.removeAccountStorage.mockRejectedValueOnce(new Error('storage unavailable'));
    const service = await import('./account-deletion');
    await service.initializeAccountDeletion();
    await expect(service.beginAccountDeletion(account, 'password', true)).rejects.toThrow('storage unavailable');
    expect(JSON.parse(mocks.values.get(key) ?? 'null').confirmed).toBe(true);
    expect(mocks.clearDeletedAccountSession).not.toHaveBeenCalled();
    const statusChecks = mocks.isAccountDeletionConfirmed.mock.calls.length;
    await service.retryAccountDeletion('');
    expect(mocks.isAccountDeletionConfirmed).toHaveBeenCalledTimes(statusChecks);
    expect(mocks.values.has(key)).toBe(false);
  });

  it('does not start deletion if password verification fails', async () => {
    mocks.signInForDeletion.mockRejectedValueOnce(new Error('wrong password'));
    const service = await import('./account-deletion');
    await service.initializeAccountDeletion();
    await expect(service.beginAccountDeletion(account, 'wrong', true)).rejects.toThrow('wrong password');
    expect(mocks.values.has(key)).toBe(false);
    expect(mocks.requestAccountDeletion).not.toHaveBeenCalled();
    expect(mocks.endStorageMaintenance).toHaveBeenCalled();
  });

  it('does not delete local data if the server status remains ambiguous', async () => {
    mocks.requestAccountDeletion.mockRejectedValueOnce(new Error('connection lost'));
    mocks.isAccountDeletionConfirmed.mockResolvedValueOnce(false).mockRejectedValueOnce(new Error('offline'));
    const service = await import('./account-deletion');
    await service.initializeAccountDeletion();
    await expect(service.beginAccountDeletion(account, 'password', true)).rejects.toThrow('connection lost');
    expect(mocks.removeAccountStorage).not.toHaveBeenCalled();
    expect(service.getDeletionState().pending).not.toBeNull();
  });

  it('allows the user to keep local data and leave an unconfirmed deletion', async () => {
    mocks.requestAccountDeletion.mockRejectedValueOnce(new Error('connection lost'));
    const service = await import('./account-deletion');
    await service.initializeAccountDeletion();
    await expect(service.beginAccountDeletion(account, 'password', true)).rejects.toThrow();
    await service.leavePendingAccountDeletion();
    expect(mocks.values.has(key)).toBe(false);
    expect(mocks.removeAccountStorage).not.toHaveBeenCalled();
    expect(mocks.endStorageMaintenance).toHaveBeenCalled();
  });

  it('never retries deletion against a different account', async () => {
    const pending = { account, receipt: '2A'.repeat(32), removeLocal: true, confirmed: false };
    mocks.values.set(key, JSON.stringify(pending));
    mocks.getCachedAccount.mockResolvedValue({ id: 'user-2', email: 'other@example.test' });
    const service = await import('./account-deletion');
    await service.initializeAccountDeletion();
    await expect(service.retryAccountDeletion('password')).rejects.toThrow('does not match');
    expect(mocks.requestAccountDeletion).not.toHaveBeenCalled();
    expect(mocks.removeAccountStorage).not.toHaveBeenCalled();
  });

  it('does not contact the deletion endpoint if the recovery marker cannot be saved', async () => {
    mocks.setItemAsync.mockRejectedValueOnce(new Error('secure storage unavailable'));
    const service = await import('./account-deletion');
    await service.initializeAccountDeletion();
    await expect(service.beginAccountDeletion(account, 'password', true)).rejects.toThrow('secure storage unavailable');
    expect(mocks.requestAccountDeletion).not.toHaveBeenCalled();
    expect(mocks.endStorageMaintenance).toHaveBeenCalled();
    expect(mocks.endAuthenticationMaintenance).toHaveBeenCalled();
  });

  it('retries credential cleanup without repeating a confirmed server deletion', async () => {
    mocks.clearDeletedAccountSession.mockRejectedValueOnce(new Error('secure storage unavailable'));
    const service = await import('./account-deletion');
    await service.initializeAccountDeletion();
    await expect(service.beginAccountDeletion(account, 'password', true)).rejects.toThrow('secure storage unavailable');
    expect(JSON.parse(mocks.values.get(key) ?? 'null').confirmed).toBe(true);
    await service.retryAccountDeletion('');
    expect(mocks.requestAccountDeletion).toHaveBeenCalledTimes(1);
    expect(mocks.values.has(key)).toBe(false);
  });
});
