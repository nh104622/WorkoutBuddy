import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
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

async function runApi(proxy, run) {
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
