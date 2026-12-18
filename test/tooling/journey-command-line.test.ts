import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { repositoryRoot } from './kof-project-harness.ts';

const journeys = readdirSync(path.join(repositoryRoot, 'test/journeys')).filter((name) => /^browser.*\.ts$/.test(name)).sort();

const run = (journey: string, args: string[]) => {
  const result = spawnSync(process.execPath, [path.join(repositoryRoot, 'test/journeys', journey), ...args], { encoding: 'utf8', timeout: 30_000 });
  return { code: result.status, out: result.stdout, err: result.stderr };
};

test('every browser journey refuses an option it does not accept with exit 2 and its usage, before opening a browser', () => {
  assert.notDeepEqual(journeys, []);
  for (const journey of journeys) {
    const refused = run(journey, ['--headed']);

    assert.equal(refused.code, 2, journey);
    assert.match(refused.err, new RegExp(`^usage: ${journey.replace('.', '\\.')} \\[-h\\]`), journey);
    assert.match(refused.err, new RegExp(`^${journey.replace('.', '\\.')}: error: .*--headed`, 'm'), journey);
    assert.equal(refused.out, '', journey);
  }
});

test('every browser journey prints its usage for -h and exits 0', () => {
  for (const journey of journeys) {
    const help = run(journey, ['-h']);

    assert.equal(help.code, 0, journey);
    assert.match(help.out, new RegExp(`^usage: ${journey.replace('.', '\\.')} \\[-h\\]`), journey);
  }
});
