import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { get } from 'node:http';
import { createServer, type AddressInfo } from 'node:net';
import path from 'node:path';
import { test, type TestContext } from 'node:test';

import { aSpace, repositoryRoot, writeInto } from './kof-project-harness.ts';

const PNG_BYTES = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

function aBuild(t: TestContext): string {
  const space = aSpace(t);
  writeInto(space, 'secret', 'outside the build');
  writeInto(space, 'site/index.html', '<!doctype html>');
  writeInto(space, 'site/Default.mjs', 'export {};');
  writeInto(space, 'site/assets/a.png', PNG_BYTES);
  return path.join(space, 'site');
}

function serveBuild(t: TestContext, args: string[]) {
  const child = spawn(process.execPath, ['scripts/serve-build.ts', ...args], { cwd: repositoryRoot, stdio: ['ignore', 'pipe', 'pipe'] });
  t.after(() => child.kill());
  const printed = { out: '', err: '' };
  child.stdout.setEncoding('utf8').on('data', (text) => (printed.out += text));
  child.stderr.setEncoding('utf8').on('data', (text) => (printed.err += text));
  const ended = once(child, 'close').then(([code]) => ({ code, ...printed }));
  const announced = once(child.stdout, 'data').then(() => printed.out);
  return { ended, announced };
}

async function servedAddress(t: TestContext, directory: string): Promise<{ line: string; url: string }> {
  const { announced, ended } = serveBuild(t, [directory, '--port', '0']);
  const line = await Promise.race([announced, ended.then((run) => assert.fail(`serve-build ended before serving: ${JSON.stringify(run)}`))]);
  return { line, url: line.trim().split(' ').at(-1)! };
}

async function refusal(t: TestContext, args: string[]) {
  const { announced, ended } = serveBuild(t, args);
  return Promise.race([ended, announced.then((line) => assert.fail(`serve-build did not refuse: ${line}`))]);
}

function requested(url: string, rawPath: string): Promise<{ status?: number; type?: string; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const { hostname, port } = new URL(url);
    get({ hostname, port, path: rawPath, agent: false }, async (response) => {
      resolve({ status: response.statusCode, type: response.headers['content-type'], body: Buffer.concat(await response.toArray()) });
    }).on('error', reject);
  });
}

test('serve-build announces its address on 127.0.0.1 and serves only the files of the directory, with their types', async (t) => {
  const site = aBuild(t);

  const { line, url } = await servedAddress(t, site);
  const page = await requested(url, '/');
  const module = await requested(url, '/Default.mjs');
  const asset = await requested(url, '/assets/a.png');

  assert.match(url, /^http:\/\/127\.0\.0\.1:[1-9]\d*\/$/);
  assert.equal(line, `serving ${site} at ${url}\n`);
  assert.deepEqual([page.status, page.type, page.body.toString()], [200, 'text/html', '<!doctype html>']);
  assert.deepEqual([module.status, module.type], [200, 'text/javascript']);
  assert.deepEqual([asset.status, asset.type, asset.body], [200, 'image/png', Buffer.from(PNG_BYTES)]);
  for (const outside of ['/missing', '/../secret', '/%2e%2e/secret', '/..%2fsecret']) {
    assert.equal((await requested(url, outside)).status, 404, outside);
  }
});

test('serve-build refuses a missing directory with exit 1 and names its absolute path', async (t) => {
  const missing = path.join(aSpace(t), 'gone');

  const run = await refusal(t, [path.relative(repositoryRoot, missing), '--port', '0']);

  assert.deepEqual(run, { code: 1, out: '', err: `error: ${missing} is not a directory\n` });
});

test('serve-build refuses a port already in use with exit 1 and names the port', async (t) => {
  const site = aBuild(t);
  const holder = createServer().listen(0, '127.0.0.1');
  t.after(() => holder.close());
  await once(holder, 'listening');
  const { port } = holder.address() as AddressInfo;

  const run = await refusal(t, [site, '--port', String(port)]);

  assert.deepEqual(run, { code: 1, out: '', err: `error: port ${port} is in use\n` });
});

test('serve-build refuses a command line without one directory or with an unusable option, with exit 2 and its usage', async (t) => {
  const site = aBuild(t);
  const refused = {
    'no directory': [],
    'two directories': [site, site],
    'an unknown option': [site, '--open'],
    'a port that is not a number': [site, '--port', 'http'],
    'a port out of range': [site, '--port', '65536'],
  };

  for (const [problem, args] of Object.entries(refused)) {
    const run = await refusal(t, args);

    assert.equal(run.code, 2, problem);
    assert.match(run.err, /^usage: serve-build\.ts .*\nserve-build\.ts: error: .+\n$/, problem);
    assert.equal(run.out, '', problem);
  }
});

test('serve-build answers 404 to a malformed address and keeps serving', async (t) => {
  const { url } = await servedAddress(t, aBuild(t));

  const incompleteEscape = await requested(url, '/%');
  const nullCharacter = await requested(url, '/%00');
  const afterwards = await requested(url, '/');

  assert.deepEqual([incompleteEscape.status, nullCharacter.status, afterwards.status], [404, 404, 200]);
});
