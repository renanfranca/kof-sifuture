import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';

import { enterOwnCpuGroup } from './cpu-group.ts';
import { BASE, changedAgainstBase, changedKofFiles, comparedWith } from './git-changes.mjs';
import { checkKofVersion } from './kof-version.ts';
import { COMMIT_LIMITS, MOST_FILES, mutate, PRODUCTION } from './mutation-step.mjs';
import { sensorArguments } from './sensor-arguments.mjs';

const command = (name, program, args, env = process.env) => ({ name, run: (root) => spawned(root, program, args, env) });
const outsideTheCommitAndTestRunner = Object.fromEntries(Object.entries(process.env).filter(([name]) => name !== 'NODE_TEST_CONTEXT' && !name.startsWith('GIT_')));
const SENSOR_FILE = /^(?:scripts\/(?!art\/)|test\/sensors\/|\.codex\/|\.claude\/|\.agents\/hooks(?:\.json|\/)|\.husky\/|(?:package|kof-mut)\.json$)/;
const CI_FILE = /^(?:\.github\/workflows\/|scripts\/(?!art\/)|tests\/(?:ci-contract\.sh$|support\/|fixtures\/)|package\.json$)/;
const WORKER = 'ranking-worker';
const WORKER_FILE = /^ranking-worker\//;
const inWorker = (root, program, args) => spawned(path.join(root, WORKER), program, args);
const comparisonArguments = ({ since, mergeHead }) => [...(since ? ['--since', since] : []), ...(mergeHead ? ['--merge-head', mergeHead] : [])];
const scoped = (name, program, args) => ({ name, run: (root, comparison) => spawned(root, program, [...args, ...comparisonArguments(comparison)]) });

export const checkSteps = [
  command('secret:sensor', 'node', ['scripts/gitleaks-sensor.mjs']),
  { name: 'kof:version', run: kofVersionStep },
  command('types:tooling', 'node', ['node_modules/typescript/bin/tsc', '-p', 'tsconfig.json']),
  command('types:jvm', 'node', ['scripts/kof-project.ts', 'check', '--target', 'jvm', '--json']),
  command('types:js', 'node', ['scripts/kof-project.ts', 'check', '--target', 'js', '--json']),
  { name: 'types:fixtures', run: fixturesStep },
  command('tooling tests', 'node', ['--test', 'test/tooling/*.test.ts'], outsideTheCommitAndTestRunner),
  { name: 'worker:types', run: workerTypesStep },
  { name: 'worker:tests', run: (root) => inWorker(root, 'node', ['node_modules/vitest/vitest.mjs', 'run']) },
  command('kof tests:jvm', 'node', ['scripts/kof-tests.mjs', '--target', 'jvm']),
  command('kof tests:js', 'node', ['scripts/kof-tests.mjs', '--target', 'js']),
  scoped('lint:sensor', 'node', ['scripts/lint-sensor.mjs']),
  scoped('dup:sensor', 'node', ['scripts/dup-sensor.mjs']),
  command('docs:sensor', 'node', ['scripts/docs-sensor.mjs']),
  { name: 'ci contract', run: onlyWhenChanged(CI_FILE, 'CI', (root) => spawned(root, 'bash', ['tests/ci-contract.sh'], outsideTheCommitAndTestRunner)) },
  { name: 'sensor tests', run: onlyWhenChanged(SENSOR_FILE, 'sensor', (root) => spawned(root, 'node', ['--test', 'test/sensors/*.test.mjs'], outsideTheCommitAndTestRunner)) },
  { name: 'mutation', run: mutationStep },
  { name: 'worker:mutation', run: onlyWhenChanged(WORKER_FILE, 'Worker', (root) => inWorker(root, 'node', ['node_modules/@stryker-mutator/core/bin/stryker.js', 'run'])) },
];

const SKIPPED = /^SENSOR \S+: SKIP \((.*)\)$/m;

function spawned(root, program, args, env = process.env) {
  process.stdout.write(`\n> ${[program, ...args].join(' ')}\n`);
  const result = spawnSync(program, args, { cwd: root, env, encoding: 'utf8', stdio: ['inherit', 'pipe', 'inherit'], maxBuffer: 64 * 1024 * 1024 });
  process.stdout.write(result.stdout ?? '');
  if (result.status !== 0) return { state: 'FAIL', detail: `exit ${result.status ?? result.error?.code}` };

  const skipped = (result.stdout ?? '').match(SKIPPED);
  return skipped ? { state: 'SKIP', detail: skipped[1] } : { state: 'PASS' };
}

function kofVersionStep(root) {
  const result = checkKofVersion(root);
  if (!result.ok) {
    process.stdout.write(`\n> kof version\n${result.detail}\n`);
    return { state: 'FAIL', detail: result.detail };
  }
  process.stdout.write(`\n> kof version (expecting ${result.expected})\nkof ${result.actual}\n`);
  return { state: 'PASS' };
}

function workerTypesStep(root) {
  if (!existsSync(path.join(root, WORKER, 'node_modules'))) return { state: 'FAIL', detail: `${WORKER} dependencies missing: run npm ci --prefix ${WORKER}` };

  return spawned(root, 'node', [`${WORKER}/node_modules/typescript/bin/tsc`, '--noEmit', '-p', `${WORKER}/tsconfig.json`]);
}

function browserFixtures(root) {
  const tests = path.join(root, 'tests');
  if (!existsSync(tests)) return [];
  return readdirSync(tests).filter((name) => name.endsWith('.kf')).sort().map((name) => `tests/${name}`);
}

function fixturesStep(root) {
  const fixtures = browserFixtures(root);
  if (fixtures.length === 0) return { state: 'SKIP', detail: 'no browser fixture in tests' };

  for (const fixture of fixtures) {
    const result = spawned(root, 'node', ['scripts/kof-project.ts', 'check', '--target', 'js', '--json', '--fixture', fixture]);
    if (result.state === 'FAIL') return { state: 'FAIL', detail: `${fixture}: ${result.detail}` };
  }
  return { state: 'PASS' };
}

function mutationStep(root, { since = BASE, mergeHead } = {}) {
  const changes = changedKofFiles(root, since, mergeHead);
  if (changes.unavailable) return { state: 'FAIL', detail: changes.unavailable.join(' ') };

  const scope = changes.files.filter((file) => file.startsWith(PRODUCTION));
  if (scope.length === 0) return { state: 'SKIP', detail: `no production Kof file changed against ${comparedWith(since, mergeHead)}` };
  if (since === BASE) return mutate(root, scope);

  if (scope.length > MOST_FILES) {
    return { state: 'FAIL', detail: `scope-too-large: ${scope.length} production Kof files changed since ${since}, more than ${MOST_FILES}; split this commit` };
  }
  return mutate(root, scope, COMMIT_LIMITS);
}

function onlyWhenChanged(touched, kind, run) {
  return (root, { since = BASE, mergeHead } = {}) => {
    const changes = changedAgainstBase(root, since, mergeHead);
    if (changes.unavailable) return { state: 'FAIL', detail: changes.unavailable.join(' ') };
    if (!changes.files.some((file) => touched.test(file))) return { state: 'SKIP', detail: `no ${kind} file changed against ${comparedWith(since, mergeHead)}` };

    return run(root);
  };
}

export const secondsSince = (started) => (performance.now() - started) / 1000;

export const notRun = ({ name }) => ({ name, state: 'NOT RUN', detail: 'an earlier step failed' });

export function runSteps(root, steps, comparison = {}) {
  const results = [];
  for (const step of steps) {
    if (results.some((result) => result.state === 'FAIL')) {
      results.push(notRun(step));
      continue;
    }
    const started = performance.now();
    results.push({ name: step.name, ...step.run(root, comparison), seconds: secondsSince(started) });
  }
  return results;
}

function stateLine({ state, detail, notice }) {
  const explanation = [detail, notice].filter(Boolean).join('; ');
  return explanation ? `${state} (${explanation})` : state;
}

function times(title, results) {
  const slow = results.filter(({ seconds }) => seconds >= 1).sort((first, second) => second.seconds - first.seconds);
  if (slow.length === 0) return '';
  const lines = slow.map(({ name, seconds }) => `${seconds.toFixed(1).padStart(7)} s  ${name}`);
  return `\n${title} TIMES (1 s or more)\n${lines.join('\n')}\n`;
}

export function summary(title, results) {
  const width = Math.max(...results.map((result) => result.name.length));
  const failures = results.filter((result) => result.state === 'FAIL').map((result) => result.name);
  const failed = failures.length > 0;
  const lines = results.map((result) => `  ${result.name.padEnd(width)}  ${stateLine(result)}`);
  const verdict = failed ? `${title}: FAIL at ${failures.join(', ')}` : `${title}: PASS`;
  return { text: `${times(title, results)}\n${title} SUMMARY\n${lines.join('\n')}\n${verdict}\n`, failed };
}

if (import.meta.main) {
  enterOwnCpuGroup();
  const { root, since, mergeHead } = sensorArguments();
  const { text, failed } = summary('CHECK', runSteps(root, checkSteps, { since, mergeHead }));
  process.stdout.write(text);
  process.exitCode = failed ? 1 : 0;
}
