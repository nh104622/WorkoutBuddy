import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { createServer as createSocketServer } from 'node:net';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const cwd = fileURLToPath(new URL('.', import.meta.url));

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return `http://127.0.0.1:${server.address().port}`;
}

async function unusedPort() {
  const server = createSocketServer();
  await listen(server);
  const port = server.address().port;
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return port;
}

test('gateway preserves user requests and replaces untrusted gateway headers', async () => {
  const identity = createServer((request, response) => {
    assert.equal(request.headers['x-identity-header'], 'local-test-header');
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({
      access_token: 'local-managed-identity-token',
      expires_on: String(Math.floor(Date.now() / 1000) + 3600),
      resource: 'api://local-test',
      token_type: 'Bearer',
    }));
  });
  const origin = createServer(async (request, response) => {
    const body = [];
    for await (const chunk of request) body.push(chunk);
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({
      method: request.method,
      url: request.url,
      authorization: request.headers.authorization,
      token: request.headers['x-workoutbuddy-gateway-token'],
      clientIp: request.headers['x-workoutbuddy-client-ip'],
      forwarded: request.headers['x-forwarded-for'],
      body: Buffer.concat(body).toString(),
    }));
  });
  const identityUrl = await listen(identity);
  const originUrl = await listen(origin);
  const port = await unusedPort();
  const address = `http://127.0.0.1:${port}`;
  const child = spawn('dotnet', [join('bin', 'Release', 'net10.0', 'WorkoutBuddy.Gateway.dll')], {
    cwd,
    env: {
      ...process.env,
      ASPNETCORE_ENVIRONMENT: 'Development',
      ASPNETCORE_URLS: address,
      Gateway__Origin: originUrl,
      Gateway__Resource: 'api://local-test',
      IDENTITY_ENDPOINT: `${identityUrl}/identity`,
      IDENTITY_HEADER: 'local-test-header',
    },
    stdio: 'ignore',
  });
  try {
    let response;
    for (let attempt = 0; attempt < 50; attempt++) {
      if (child.exitCode !== null) throw new Error('Gateway exited before becoming ready.');
      try {
        response = await fetch(`${address}/`, { redirect: 'manual' });
        break;
      } catch {
        await delay(200);
      }
    }
    assert.ok(response, 'Gateway did not become ready.');
    assert.equal(response.status, 400);
    assert.equal((await fetch(`${address}/healthz`)).status, 200);
    assert.equal((await fetch(`${address}/api/sync`, {
      headers: { 'X-Forwarded-For': 'not-an-ip', 'X-Forwarded-Proto': 'https' },
    })).status, 400);
    assert.equal((await fetch(`${address}/api/sync`, {
      headers: { 'X-Forwarded-For': '198.51.100.2', 'X-Forwarded-Proto': 'http' },
    })).status, 400);
    response = await fetch(`${address}/api/sync?test=1`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer user-token',
        'X-Forwarded-For': '203.0.113.1, 198.51.100.2',
        'X-Forwarded-Proto': 'https',
        'X-WorkoutBuddy-Gateway-Token': 'forged-token',
        'X-WorkoutBuddy-Client-IP': '192.0.2.1',
      },
      body: '{"example":true}',
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      method: 'POST',
      url: '/api/sync?test=1',
      authorization: 'Bearer user-token',
      token: 'local-managed-identity-token',
      clientIp: '198.51.100.2',
      body: '{"example":true}',
    });
  } finally {
    if (child.exitCode === null) {
      await new Promise((resolve, reject) => {
        child.once('exit', resolve);
        child.once('error', reject);
        if (!child.kill()) reject(new Error('Could not stop gateway.'));
      });
    }
    await Promise.all([identity, origin].map(server => new Promise((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
      server.closeAllConnections();
    })));
  }
});

test('gateway refuses an insecure production origin', async () => {
  const child = spawn('dotnet', [join('bin', 'Release', 'net10.0', 'WorkoutBuddy.Gateway.dll')], {
    cwd,
    env: {
      ...process.env,
      ASPNETCORE_ENVIRONMENT: 'Production',
      Gateway__Origin: 'http://127.0.0.1:12345',
      Gateway__Resource: 'api://local-test',
    },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let error = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', chunk => { error += chunk; });
  const exitCode = await new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', resolve);
  });
  assert.notEqual(exitCode, 0);
  assert.match(error, /Gateway:Origin as an HTTPS origin/);
});
