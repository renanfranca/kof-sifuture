import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';

import { BASE, changedKofFiles, comparedWith } from './git-changes.mjs';
import { mutate } from './mutation-step.mjs';
import { sensorArguments } from './sensor-arguments.mjs';

const PRODUCTION = 'src/main/kof/';
const MOST_FILES = 25;
const COMMIT_LIMITS = { budgetMs: 85_000, timeoutMs: 90_000 };

const command = (name, program, args) => ({ name, run: (root) => spawned(root, program, args) });
const comparisonArguments = ({ since, mergeHead }) => [...(since ? ['--since', since] : []), ...(mergeHead ? ['--merge-head', mergeHead] : [])];
const scoped = (name, program, args) => ({ name, run: (root, comparison) => spawned(root, program, [...args, ...comparisonArguments(comparison)]) });

export const checkSteps = [
  command('secret:sensor', 'node', ['scripts/gitleaks-sensor.mjs']),
  command('types:jvm', 'python3', ['scripts/kof_project.py', 'check', '--target', 'jvm', '--json']),
  command('types:js', 'python3', ['scripts/kof_project.py', 'check', '--target', 'js', '--json']),
  { name: 'types:fixtures', run: fixturesStep },
  command('python tests', 'python3', ['-m', 'unittest', 'discover', '-s', 'tests', '-p', 'test_*.py']),
  command('kof tests:jvm', 'node', ['scripts/kof-tests.mjs', '--target', 'jvm']),
  command('kof tests:js', 'node', ['scripts/kof-tests.mjs', '--target', 'js']),
  scoped('lint:sensor', 'node', ['scripts/lint-sensor.mjs']),
  scoped('dup:sensor', 'node', ['scripts/dup-sensor.mjs']),
  command('docs:sensor', 'node', ['scripts/docs-sensor.mjs']),
  { name: 'mutation', run: mutationStep },
];

const SKIPPED = /^SENSOR \S+: SKIP \((.*)\)$/m;

function spawned(root, program, args) {
  process.stdout.write(`\n> ${[program, ...args].join(' ')}\n`);
  const result = spawnSync(program, args, { cwd: root, encoding: 'utf8', stdio: ['inherit', 'pipe', 'inherit'], maxBuffer: 64 * 1024 * 1024 });
  process.stdout.write(result.stdout ?? '');
  if (result.status !== 0) return { state: 'FAIL', detail: `exit ${result.status ?? result.error?.code}` };

  const skipped = (result.stdout ?? '').match(SKIPPED);
  return skipped ? { state: 'SKIP', detail: skipped[1] } : { state: 'PASS' };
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
    const result = spawned(root, 'python3', ['scripts/kof_project.py', 'check', '--target', 'js', '--json', '--fixture', fixture]);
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

export function runSteps(root, steps, comparison = {}) {
  const results = [];
  for (const step of steps) {
    if (results.some((result) => result.state === 'FAIL')) {
      results.push({ name: step.name, state: 'NOT RUN', detail: 'an earlier step failed' });
      continue;
    }
    results.push({ name: step.name, ...step.run(root, comparison) });
  }
  return results;
}

export function summary(title, results) {
  const width = Math.max(...results.map((result) => result.name.length));
  const failed = results.find((result) => result.state === 'FAIL');
  const lines = results.map((result) => `  ${result.name.padEnd(width)}  ${result.state}${result.detail ? ` (${result.detail})` : ''}`);
  const verdict = failed ? `${title}: FAIL at ${failed.name}` : `${title}: PASS`;
  return { text: `\n${title} SUMMARY\n${lines.join('\n')}\n${verdict}\n`, failed: Boolean(failed) };
}

if (import.meta.main) {
  const { root, since, mergeHead } = sensorArguments();
  const { text, failed } = summary('CHECK', runSteps(root, checkSteps, { since, mergeHead }));
  process.stdout.write(text);
  process.exitCode = failed ? 1 : 0;
}
