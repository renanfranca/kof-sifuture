import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { loadLocalSecrets, runWorkerDev, wranglerDevArgs } from '../../scripts/ranking-worker-dev.ts';
import { rulesVersion } from '../../scripts/rules-version.ts';
import { aSpace, writeInto } from './kof-project-harness.ts';

test('loadLocalSecrets generates and persists random secrets when absent', (t) => {
  const secretsPath = path.join(aSpace(t), 'secrets.json');

  const first = loadLocalSecrets(secretsPath, {});
  const second = loadLocalSecrets(secretsPath, {});

  assert.equal(first.SESSION_SECRET.length, 64);
  assert.equal(first.VERIFIER_TOKEN.length, 64);
  assert.deepEqual(second, first);
});

test('loadLocalSecrets prefers explicit environment variables over file', (t) => {
  const secretsPath = path.join(aSpace(t), 'secrets.json');
  writeInto(path.dirname(secretsPath), 'secrets.json', JSON.stringify({ SESSION_SECRET: 'saved-s', VERIFIER_TOKEN: 'saved-v' }));

  const loaded = loadLocalSecrets(secretsPath, { SESSION_SECRET: 'env-s', VERIFIER_TOKEN: 'env-v' });

  assert.deepEqual(loaded, { SESSION_SECRET: 'env-s', VERIFIER_TOKEN: 'env-v' });
});

test('wranglerDevArgs injects RULES_VERSION and local secrets', () => {
  const args = wranglerDevArgs('/w.js', '/d1', 8787, 'abc123', { SESSION_SECRET: 's1', VERIFIER_TOKEN: 'v1' });

  assert.deepEqual(args, [
    '/w.js', 'dev',
    '--ip', '127.0.0.1',
    '--port', '8787',
    '--persist-to', '/d1',
    '--var', 'RULES_VERSION:abc123',
    '--var', 'SESSION_SECRET:s1',
    '--var', 'VERIFIER_TOKEN:v1',
  ]);
});

test('runWorkerDev applies migrations before launching wrangler dev with computed RULES_VERSION', async (t) => {
  const root = aSpace(t);
  mkdirSync(path.join(root, 'src/main/kof/sifuture/game'), { recursive: true });
  writeInto(root, 'src/main/kof/sifuture/game/Rules.kf', 'class Rules {}\n');
  mkdirSync(path.join(root, 'ranking-worker'), { recursive: true });
  const log = path.join(root, 'calls.jsonl');
  const wrangler = writeInto(root, 'wrangler.mjs', `
import { appendFileSync } from 'node:fs';
appendFileSync(${JSON.stringify(log)}, JSON.stringify(process.argv.slice(2)) + '\\n');
`);
  const secretsPath = path.join(root, 'secrets.json');
  const storage = path.join(root, 'd1');

  const status = await runWorkerDev({
    root,
    workerDir: path.join(root, 'ranking-worker'),
    wrangler,
    storage,
    secretsPath,
    port: 8799,
    env: {},
  });

  const calls = readFileSync(log, 'utf8').trim().split('\n').map((line) => JSON.parse(line) as string[]);
  const secrets = JSON.parse(readFileSync(secretsPath, 'utf8')) as { SESSION_SECRET: string; VERIFIER_TOKEN: string };
  assert.equal(status, 0);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0]!.slice(0, 4), ['d1', 'migrations', 'apply', 'DB']);
  assert.equal(calls[1]![0], 'dev');
  assert.ok(calls[1]!.includes(`RULES_VERSION:${rulesVersion(root)}`));
  assert.ok(calls[1]!.includes(`SESSION_SECRET:${secrets.SESSION_SECRET}`));
  assert.ok(calls[1]!.includes(`VERIFIER_TOKEN:${secrets.VERIFIER_TOKEN}`));
});
