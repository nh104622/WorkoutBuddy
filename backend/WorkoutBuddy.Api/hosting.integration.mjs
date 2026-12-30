import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const cwd = fileURLToPath(new URL('.', import.meta.url));

async function unusedPort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address();
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function runApi(proxy, run, extra = {}) {
  const port = await unusedPort();
  const address = `http://127.0.0.1:${port}`;
  const child = spawn('dotnet', [join('bin', 'Release', 'net10.0', 'WorkoutBuddy.Api.dll')], {
    cwd,
    env: {
      ...process.env,
      ASPNETCORE_ENVIRONMENT: 'Production',
      ASPNETCORE_URLS: address,
      ASPNETCORE_HTTPS_PORT: '443',
      ConnectionStrings__DefaultConnection: 'Host=localhost;Database=unused;Username=unused;Password=unused',
      Database__Provider: 'Postgres',
      Jwt__SigningKey: 'test-only-random-key-no-production-value-123456',
      ...(proxy ? { ForwardedHeaders__KnownProxies__0: proxy } : {}),
      ...extra,
    },
    stdio: 'ignore',
  });
  try {
    let ready = false;
    for (let i = 0; i < 50; i++) {
      if (child.exitCode !== null) throw new Error('API exited before becoming ready.');
      try {
        await fetch(`${address}/health`, { redirect: 'manual' });
        ready = true;
        break;
      } catch {
        await delay(200);
      }
    }
    if (!ready) throw new Error('API did not become ready.');
    await run(address);
  } finally {
    if (child.exitCode === null) {
      await new Promise((resolve, reject) => {
        child.once('exit', resolve);
        child.once('error', reject);
        if (!child.kill()) reject(new Error('Could not stop API.'));
      });
    }
  }
}

function request(address, forwardedFor) {
  return fetch(`${address}/api/auth/register`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Forwarded-For': forwardedFor,
      'X-Forwarded-Proto': 'https',
    },
    body: '{}',
    redirect: 'manual',
  });
}

test('only trusted proxies can provide the scheme and rightmost client address', async () => {
  await runApi(null, async (address) => {
    assert.equal((await request(address, '198.51.100.1')).status, 307);
  });

  await runApi('127.0.0.2', async (address) => {
    assert.equal((await request(address, '198.51.100.1')).status, 307);
  });

  await runApi('127.0.0.1', async (address) => {
    for (let i = 0; i < 10; i++) {
      assert.equal((await request(address, `192.0.2.${i + 1}, 198.51.100.1`)).status, 400);
    }
    assert.equal((await request(address, '192.0.2.99, 198.51.100.1')).status, 503);
    assert.equal((await request(address, '192.0.2.99, 198.51.100.2')).status, 400);
  });
});

test('gateway mode rejects missing and forged gateway credentials', async () => {
  await runApi(null, async (address) => {
    for (const headers of [
      {},
      { 'X-WorkoutBuddy-Client-IP': '198.51.100.1' },
      {
        'X-WorkoutBuddy-Client-IP': '198.51.100.1',
        'X-WorkoutBuddy-Gateway-Token': 'not-a-token',
      },
      {
        'X-WorkoutBuddy-Client-IP': '198.51.100.1',
        Authorization: 'Bearer not-a-gateway-token',
      },
    ]) {
      const response = await fetch(`${address}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: '{}',
        redirect: 'manual',
      });
      assert.equal(response.status, 401);
    }
    assert.equal((await fetch(`${address}/health`, { redirect: 'manual' })).status, 307);
  }, {
    Gateway__Enabled: 'true',
    Gateway__TenantId: '00000000-0000-0000-0000-000000000001',
    Gateway__Audience: '00000000-0000-0000-0000-000000000002',
    Gateway__PrincipalId: '00000000-0000-0000-0000-000000000003',
  });
});

test('gateway mode rejects incomplete configuration and simultaneous proxy trust', async () => {
  const gateway = {
    Gateway__Enabled: 'true',
    Gateway__TenantId: '00000000-0000-0000-0000-000000000001',
    Gateway__Audience: '00000000-0000-0000-0000-000000000002',
    Gateway__PrincipalId: '00000000-0000-0000-0000-000000000003',
  };
  for (const [extra, expected] of [
    [{ Gateway__Enabled: 'true' }, /Gateway:TenantId/],
    [{ ...gateway, ForwardedHeaders__KnownProxies__0: '127.0.0.1' }, /cannot be combined/],
  ]) {
    const child = spawn('dotnet', [join('bin', 'Release', 'net10.0', 'WorkoutBuddy.Api.dll')], {
      cwd,
      env: {
        ...process.env,
        ConnectionStrings__DefaultConnection: 'Host=localhost;Database=unused;Username=unused;Password=unused',
        Database__Provider: 'Postgres',
        Jwt__SigningKey: 'test-only-random-key-no-production-value-123456',
        ...extra,
      },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let error = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => { error += chunk; });
    const exitCode = await new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('close', resolve);
    });
    assert.notEqual(exitCode, 0);
    assert.match(error, expected);
  }
});

test('invalid certificate configuration fails at startup', async () => {
  for (const [extra, expected] of [
    [{ DataProtection__CertificateBase64: 'not-base64!' }, /base-64/i],
    [{
      DataProtection__CertificateBase64: 'not-base64!',
      DataProtection__CertificatePath: join(tmpdir(), 'unused.pfx'),
    }, /only one Data Protection certificate source/],
  ]) {
    const child = spawn('dotnet', [join('bin', 'Release', 'net10.0', 'WorkoutBuddy.Api.dll')], {
      cwd,
      env: {
        ...process.env,
        ConnectionStrings__DefaultConnection: 'Host=localhost;Database=unused;Username=unused;Password=unused',
        Database__Provider: 'Postgres',
        Jwt__SigningKey: 'test-only-random-key-no-production-value-123456',
        DataProtection__KeyRingPath: tmpdir(),
        DataProtection__CertificatePassword: 'test-only-password',
        ...extra,
      },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let error = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => { error += chunk; });
    const exitCode = await new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('close', resolve);
    });
    assert.notEqual(exitCode, 0);
    assert.match(error, expected);
  }
});
