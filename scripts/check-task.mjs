import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';

import { checkSteps, notRun, runSteps, secondsSince, summary } from './check.mjs';
import { enterOwnCpuGroup } from './cpu-group.ts';
import { sensorArguments } from './sensor-arguments.mjs';

function journeyScripts(root) {
  return readdirSync(path.join(root, 'test/journeys'))
    .filter((name) => /^browser.*\.ts$/.test(name))
    .map((name) => name.replace(/\.ts$/, ''))
    .sort()
    .map((journey) => ({ name: `browser:${journey}`, script: `test/journeys/${journey}.ts` }));
}

function runJourney(root, { name, script }) {
  return new Promise((resolve) => {
    const started = performance.now();
    const output = [];
    const journey = spawn('node', [script], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
    journey.stdout.on('data', (chunk) => output.push(chunk));
    journey.stderr.on('data', (chunk) => output.push(chunk));
    journey.on('close', (status, signal) => {
      process.stdout.write(`\n> node ${script}\n${Buffer.concat(output)}`);
      const outcome = status === 0 ? { state: 'PASS' } : { state: 'FAIL', detail: `exit ${status ?? signal}` };
      resolve({ name, ...outcome, seconds: secondsSince(started) });
    });
  });
}

enterOwnCpuGroup();
const { root } = sensorArguments();
const checked = runSteps(root, checkSteps);
const journeys = journeyScripts(root);
const played = checked.some((result) => result.state === 'FAIL') ? journeys.map(notRun) : await Promise.all(journeys.map((journey) => runJourney(root, journey)));
const { text, failed } = summary('CHECK:TASK', [...checked, ...played]);
process.stdout.write(text);
process.exitCode = failed ? 1 : 0;
