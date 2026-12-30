import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { startMailbox } from './test-mailbox.mjs';

const cwd = fileURLToPath(new URL('.', import.meta.url));
const connection = process.env.ConnectionStrings__DefaultConnection ?? '';
const server = connection.split(';')
  .map((part) => part.split('=', 2).map((value) => value.trim()))
  .find(([key]) => ['host', 'server', 'data source'].includes(key.toLowerCase()))?.[1];
if (process.env.WORKOUTBUDDY_TEST_DATABASE_DISPOSABLE !== 'true'
    || !server || !/^(localhost|127\.0\.0\.1)(,\d+)?$/i.test(server)) {
  throw new Error('Use an explicitly disposable loopback database for key-ring tests.');
}

async function unusedPort() {
  const listener = createServer();
  await new Promise((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', resolve);
  });
  const { port } = listener.address();
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function startApi(address, keyRing, certificate) {
  const child = spawn('dotnet', [join('bin', 'Release', 'net10.0', 'WorkoutBuddy.Api.dll')], {
    cwd,
    env: {
      ...process.env,
      ASPNETCORE_ENVIRONMENT: 'Development',
      ASPNETCORE_URLS: address,
      Gateway__Enabled: 'false',
      DataProtection__KeyRingPath: keyRing,
      DataProtection__CertificatePath: certificate,
      DataProtection__CertificatePassword: 'local-test-password',
      Email__From: 'test@example.test',
      Email__PublicUrl: address,
      Email__Smtp__Host: '127.0.0.1',
      Email__Smtp__Port: process.env.WORKOUTBUDDY_TEST_SMTP_PORT,
      Email__Smtp__AllowInsecureLocal: 'true',
      Testing__AuthPermitLimit: '500',
    },
    stdio: 'ignore',
  });
  for (let i = 0; i < 50; i++) {
    if (child.exitCode !== null || child.signalCode !== null) throw new Error('Test API exited before becoming ready.');
    try {
      if ((await fetch(`${address}/health`)).ok) return child;
    } catch {
      await delay(200);
    }
  }
  await stopApi(child);
  throw new Error('Test API did not become ready.');
}

async function stopApi(child) {
  if (child && child.exitCode === null && child.signalCode === null) {
    await new Promise((resolve, reject) => {
      child.once('exit', resolve);
      child.once('error', reject);
      if (!child.kill()) reject(new Error('Could not stop the test API.'));
    });
  }
}

async function post(address, path, body, token) {
  const response = await fetch(`${address}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

test('encrypted key ring preserves verification and reset links across API restarts', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'workoutbuddy-keyring-test-'));
  const keyRing = join(temp, 'keys');
  const privateKey = join(temp, 'key.pem');
  const publicCertificate = join(temp, 'cert.pem');
  const certificate = join(temp, 'cert.pfx');
  const openssl = process.env.WORKOUTBUDDY_TEST_OPENSSL ?? 'openssl';
  let child;
  let mailbox;
  try {
    await mkdir(keyRing);
    execFileSync(openssl, ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
      '-subj', '/CN=WorkoutBuddyTest', '-keyout', privateKey, '-out', publicCertificate], { stdio: 'ignore' });
    execFileSync(openssl, ['pkcs12', '-export', '-out', certificate, '-inkey', privateKey,
      '-in', publicCertificate, '-passout', 'pass:local-test-password'], { stdio: 'ignore' });
    mailbox = await startMailbox();
    const address = `http://127.0.0.1:${await unusedPort()}`;
    const email = `keyring-${randomUUID()}@example.test`;
    const password = 'TestPassword123';
    const newPassword = 'NewPassword123';
    child = await startApi(address, keyRing, certificate);
    assert.equal((await post(address, '/api/auth/register', { email, password })).status, 201);
    const verification = mailbox.take();
    const files = await readdir(keyRing);
    assert.ok(files.some((file) => file.endsWith('.xml')));
    const keyXml = await readFile(join(keyRing, files.find((file) => file.endsWith('.xml'))), 'utf8');
    assert.match(keyXml, /encryptedSecret/);
    await stopApi(child);
    child = await startApi(address, keyRing, certificate);
    assert.equal((await post(address, '/api/auth/complete-email-action',
      { ...verification, purpose: verification.action })).status, 204);
    assert.equal((await post(address, '/api/auth/request-email', { email, purpose: 'reset' })).status, 204);
    const reset = mailbox.take();
    await stopApi(child);
    child = await startApi(address, keyRing, certificate);
    assert.equal((await post(address, '/api/auth/complete-email-action',
      { ...reset, purpose: reset.action, password: newPassword })).status, 204);
    const login = await post(address, '/api/auth/login', { email, password: newPassword });
    assert.equal(login.status, 200);
    assert.equal((await post(address, '/api/account/delete',
      { password: newPassword }, login.body.accessToken)).status, 204);
  } finally {
    await stopApi(child);
    if (mailbox) await mailbox.close();
    await rm(temp, { recursive: true, force: true });
  }
});
