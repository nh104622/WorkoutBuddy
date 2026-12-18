import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { startMailbox } from './test-mailbox.mjs';

const address = process.env.WORKOUTBUDDY_TEST_API_URL;
if (!address || !['localhost', '127.0.0.1', '[::1]'].includes(new URL(address).hostname)) {
  throw new Error('Set WORKOUTBUDDY_TEST_API_URL to an isolated loopback API.');
}

async function post(path, body, token) {
  const response = await fetch(new URL(path, address), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

test('verification and password recovery require valid links and revoke existing sessions', async () => {
  const mailbox = await startMailbox();
  const email = `email-${randomUUID()}@example.test`;
  const password = 'TestPassword123';
  const newPassword = 'NewPassword123';
  let token;
  try {
    assert.equal((await post('/api/auth/register', { email, password })).status, 201);
    const verify = mailbox.take();
    assert.equal((await post('/api/auth/login', { email, password })).status, 401);
    assert.equal((await post('/api/auth/complete-email-action', { ...verify, purpose: verify.action, token: 'bad' })).status, 400);
    assert.equal((await post('/api/auth/complete-email-action', { ...verify, purpose: verify.action })).status, 204);
    assert.equal((await post('/api/auth/complete-email-action', { ...verify, purpose: verify.action })).status, 400);
    const login = await post('/api/auth/login', { email, password });
    assert.equal(login.status, 200);
    token = login.body;
    assert.equal((await post('/api/auth/request-email', { email, purpose: 'reset' })).status, 204);
    const reset = mailbox.take();
    assert.equal((await post('/api/auth/complete-email-action', { ...reset, purpose: reset.action, password: 'short' })).status, 400);
    assert.equal((await post('/api/auth/complete-email-action', { ...reset, purpose: reset.action, password: newPassword })).status, 204);
    assert.equal((await post('/api/auth/complete-email-action', { ...reset, purpose: reset.action, password: newPassword })).status, 400);
    assert.equal((await post('/api/auth/refresh', { refreshToken: token.refreshToken })).status, 401);
    assert.equal((await fetch(new URL('/api/account/me', address), { headers: { Authorization: `Bearer ${token.accessToken}` } })).status, 401);
    assert.equal((await post('/api/auth/login', { email, password })).status, 401);
    const newLogin = await post('/api/auth/login', { email, password: newPassword });
    assert.equal(newLogin.status, 200);
    token = newLogin.body;
    assert.equal((await post('/api/auth/request-email', { email: `missing-${randomUUID()}@example.test`, purpose: 'reset' })).status, 204);
  } finally {
    if (token) await post('/api/account/delete', { password: newPassword }, token.accessToken);
    await mailbox.close();
  }
});
