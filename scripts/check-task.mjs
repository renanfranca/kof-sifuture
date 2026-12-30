import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';

import { checkSteps, runSteps, summary } from './check.mjs';
import { enterOwnCpuGroup } from './cpu-group.ts';
import { sensorArguments } from './sensor-arguments.mjs';

function journeys(root) {
  return readdirSync(path.join(root, 'test/journeys'))
    .filter((name) => /^browser.*\.ts$/.test(name))
    .map((name) => name.replace(/\.ts$/, ''))
    .sort()
    .map((journey) => ({
      name: `browser:${journey}`,
      run: () => {
        process.stdout.write(`\n> node test/journeys/${journey}.ts\n`);
        const result = spawnSync('node', [`test/journeys/${journey}.ts`], { cwd: root, stdio: 'inherit' });
        return result.status === 0 ? { state: 'PASS' } : { state: 'FAIL', detail: `exit ${result.status}` };
      },
    }));
}

enterOwnCpuGroup();
const { root } = sensorArguments();
const { text, failed } = summary('CHECK:TASK', runSteps(root, [...checkSteps, ...journeys(root)]));
process.stdout.write(text);
process.exitCode = failed ? 1 : 0;
