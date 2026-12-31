import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const HEAVY = ['scripts/check.mjs', 'scripts/check-task.mjs', 'scripts/stop-sensor.mjs', '.agents/hooks/stop-sensor.mjs'];
const JOURNEYS = readdirSync(path.join(ROOT, 'test/journeys')).filter((name) => /^browser.*\.ts$/.test(name)).map((name) => `test/journeys/${name}`);
const USAGE_ERROR = 2;

const GRANTED = `#!/bin/sh
echo "$@" >> "$GROUPS_LOG"
while [ "$1" != -- ] && [ $# -gt 0 ]; do shift; done
[ $# -eq 0 ] || { shift; exec "$@"; }
`;
const REFUSED = '#!/bin/sh\nexit 1\n';

type Run = { status: number | null; errors: string; groups: string[] };

function withSystemd(script: string, systemdRun: string, inherited: Record<string, string> = {}): Run {
  const folder = mkdtempSync(path.join(tmpdir(), 'sifuture-group-'));
  try {
    const log = path.join(folder, 'groups.log');
    writeFileSync(path.join(folder, 'systemd-run'), systemdRun);
    chmodSync(path.join(folder, 'systemd-run'), 0o755);
    const { CPU_SHARE_GROUP: _group, SENSORS: _sensors, ...env } = process.env;
    const result = spawnSync(process.execPath, [script, '--root'], {
      cwd: ROOT, encoding: 'utf8', env: { ...env, ...inherited, GROUPS_LOG: log, PATH: `${folder}:${env.PATH}` },
    });
    return { status: result.status, errors: result.stderr, groups: existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : [] };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

for (const script of HEAVY) {
  test(`${script} runs in a CPU group of its own, with the arguments and the exit code it was given`, () => {
    const run = withSystemd(script, GRANTED);

    assert.match(run.groups.at(-1) ?? '', new RegExp(`--user --scope --quiet -p CPUWeight=100 --unit=cpu-share-\\S+ -- .*${script} --root$`));
    assert.equal(run.status, USAGE_ERROR);
    assert.equal(run.errors, '--root needs a value\n');
  });
}

test('every browser journey runs in a CPU group of its own', () => {
  const outside = JOURNEYS.filter((journey) => !withSystemd(journey, GRANTED).groups.at(-1)?.endsWith(`${journey} --root`));

  assert.ok(JOURNEYS.length > 0);
  assert.deepEqual(outside, []);
});

test('a heavy script started by another one stays in its group', () => {
  assert.deepEqual(withSystemd('scripts/check.mjs', GRANTED, { CPU_SHARE_GROUP: '1' }).groups, []);
});

test('a heavy script runs anyway, and says so, where there is no systemd session', () => {
  const run = withSystemd('scripts/check.mjs', REFUSED);

  assert.equal(run.status, USAGE_ERROR);
  assert.equal(run.errors, 'running without its own CPU group\n--root needs a value\n');
});
