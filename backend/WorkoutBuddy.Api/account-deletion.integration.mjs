import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import { startMailbox } from './test-mailbox.mjs';

const address = process.env.WORKOUTBUDDY_TEST_API_URL;
if (!address) {
  throw new Error('Set WORKOUTBUDDY_TEST_API_URL to an isolated local test API.');
}
const url = new URL(address);
if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
  throw new Error('The account deletion integration test only permits a loopback API.');
}

async function request(path, method = 'GET', body, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(new URL(path, url), {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

test('deletion removes account data and revokes tokens without affecting other accounts', async () => {
  const mailbox = await startMailbox();
  const password = 'TestPassword123';
  const suffix = randomUUID();
  const receipt = randomBytes(32).toString('hex').toUpperCase();
  const otherReceipt = randomBytes(32).toString('hex').toUpperCase();
  const accounts = [`delete-${suffix}@example.test`, `keep-${suffix}@example.test`];
  const tokens = [];
  try {
    const page = await fetch(new URL('/delete-account.html', url));
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/);
    assert.equal(page.headers.get('cache-control'), 'no-store');
    assert.match(await page.text(), /Workout Buddy/);
    assert.equal((await fetch(new URL('/delete-account.js', url))).status, 200);
    for (const email of accounts) {
      assert.equal((await request('/api/auth/register', 'POST', { email, password })).status, 201);
      const link = mailbox.take();
      assert.equal((await request('/api/auth/complete-email-action', 'POST', {
        user: link.user, token: link.token, purpose: link.action,
      })).status, 204);
      const login = await request('/api/auth/login', 'POST', { email, password });
      assert.equal(login.status, 200);
      tokens.push(login.body);
    }

    const [deleted, other] = tokens;
    const sync = {
      version: 1, ownerId: deleted.userId,
      sessions: [], weightEntries: [{ id: 'one', date: '2026-10-12', weight: 80 }],
      measurements: [], foodEntries: [],
      profile: { age: 30, heightCm: 180, weightKg: 80, goal: 'maintenance', sex: 'male' },
      routine: ['Chest', 'Back'],
      profileUpdatedAt: '2026-10-12T00:00:00Z', routineUpdatedAt: '2026-10-12T00:00:00Z',
    };
    assert.equal((await request('/api/sync/batches', 'POST', sync, deleted.accessToken)).status, 204);
    assert.equal((await request('/api/account/deletion-status', 'POST', { receipt })).status, 404);
    assert.equal((await request('/api/account/deletion-status', 'POST', { receipt: 'invalid' })).status, 400);
    assert.equal((await request('/api/account/delete', 'POST', { password: 'wrong', receipt }, deleted.accessToken)).status, 400);
    assert.equal((await request('/api/account/deletion-status', 'POST', { receipt })).status, 404);
    assert.equal((await request('/api/sync/pages?offset=0', 'GET', undefined, deleted.accessToken)).body.data.weightEntries.length, 1);
    assert.equal((await request('/api/account/delete', 'POST', { password, receipt }, deleted.accessToken)).status, 204);
    tokens[0] = null;
    assert.equal((await request('/api/account/deletion-status', 'POST', { receipt })).status, 204);
    assert.equal((await request('/api/account/deletion-status', 'POST', { receipt: otherReceipt })).status, 404);
    assert.equal((await request('/api/account/me', 'GET', undefined, deleted.accessToken)).status, 401);
    assert.equal((await request('/api/auth/refresh', 'POST', { refreshToken: deleted.refreshToken })).status, 401);
    const duplicateReceipt = await fetch(new URL('/api/account/delete', url), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${other.accessToken}` },
      body: JSON.stringify({ password, receipt }),
    });
    assert.equal(duplicateReceipt.status, 500);
    assert.equal((await request('/api/account/me', 'GET', undefined, other.accessToken)).status, 200);
    assert.equal((await request('/api/auth/login', 'POST', { email: accounts[0], password })).status, 401);
  } finally {
    for (const token of tokens) {
      if (!token) continue;
      const response = await request('/api/account/delete', 'POST', { password }, token.accessToken);
      if (response.status !== 204 && response.status !== 401) {
        throw new Error(`Could not clean up test account: HTTP ${response.status}`);
      }
    }
    await mailbox.close();
  }
});
