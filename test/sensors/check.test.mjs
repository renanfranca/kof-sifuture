import assert from 'node:assert/strict';
import { chmodSync, existsSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { aProject, git, runSensorWith as rawRunSensorWith, writeInto } from './project.mjs';

function runSensorWith(env, script, root, ...args) {
  const kof = env.KOF ?? path.join(root, 'stub-kof', 'kof');
  return rawRunSensorWith({ ...env, KOF: kof }, script, root, ...args);
}

const nodeStub = (name) => `import { appendFileSync } from 'node:fs';\nappendFileSync('calls.log', ['${name}', ...process.argv.slice(2)].join(' ') + '\\n');\nprocess.exitCode = Number(process.env['FAIL_${name.replace(/\W/g, '_')}'] ?? 0);\n`;

const kofProjectStub = `import { appendFileSync } from 'node:fs';
import path from 'node:path';
const args = process.argv.slice(2);
appendFileSync('calls.log', ['kof-project', ...args.filter((arg) => !arg.startsWith('--kof'))].join(' ') + '\\n');
const fixture = args.includes('--fixture') ? args[args.indexOf('--fixture') + 1] : undefined;
const key = fixture ? \`FAIL_fixture_\${path.basename(fixture, '.kf')}\` : \`FAIL_\${args[0]}_\${args[2]}\`;
process.exitCode = Number(process.env[key] ?? 0);
`;

const kofTestsStub = `import { appendFileSync } from 'node:fs';
const target = process.argv[process.argv.indexOf('--target') + 1];
appendFileSync('calls.log', \`kof-tests --target \${target}\\n\`);
process.exitCode = Number(process.env[\`FAIL_test_\${target}\`] ?? 0);
`;

const tscStub = `#!/usr/bin/env node
import { appendFileSync } from 'node:fs';
appendFileSync('calls.log', ['tsc', ...process.argv.slice(2)].join(' ') + '\\n');
process.exitCode = Number(process.env.FAIL_tsc ?? 0);
`;

const testRunStub = (name) => `import { appendFileSync } from 'node:fs';
const fromTheCommit = Object.keys(process.env).filter((variable) => variable.startsWith('GIT_'));
appendFileSync('calls.log', ['${name}', ...fromTheCommit].join(' ') + '\\n');
process.exitCode = Number(process.env['FAIL_${name.replace(/\W/g, '_')}'] ?? 0);
`;

const ciContractStub = `printf 'ci contract' >> calls.log
env | sed -n 's/^\\(GIT_[A-Z_]*\\)=.*/ \\1/p' | tr -d '\\n' >> calls.log
printf '\\n' >> calls.log
exit "\${FAIL_ci_contract:-0}"
`;

const workerToolStub = (name) => `import { appendFileSync } from 'node:fs';
import path from 'node:path';
const inWorker = path.basename(process.cwd()) === 'ranking-worker';
appendFileSync(inWorker ? '../calls.log' : 'calls.log', ['worker ${name}', inWorker ? 'in ranking-worker' : 'in root', ...process.argv.slice(2)].join(' ') + '\\n');
process.exitCode = Number(process.env.FAIL_worker_${name} ?? 0);
`;

const kofMutConfig = { schemaVersion: 1, sourceRoots: ['src/main/kof'], commandTimeoutMs: 120000, budgetMs: 0, maxParallelMutants: 4 };

function aCheckedProject() {
  const root = aProject({
    'scripts/gitleaks-sensor.mjs': nodeStub('secret'),
    'scripts/lint-sensor.mjs': nodeStub('lint'),
    'scripts/dup-sensor.mjs': nodeStub('dup'),
    'scripts/docs-sensor.mjs': nodeStub('docs'),
    'scripts/kof-project.ts': kofProjectStub,
    'scripts/kof-tests.mjs': kofTestsStub,
    'node_modules/typescript/bin/tsc': tscStub,
    'test/tooling/stub.test.ts': testRunStub('tooling tests'),
    'test/sensors/stub.test.mjs': testRunStub('sensor tests'),
    'tests/ci-contract.sh': ciContractStub,
    'ranking-worker/package.json': '{"type":"module"}',
    'ranking-worker/src/index.ts': 'export default {};\n',
    'ranking-worker/node_modules/typescript/bin/tsc': workerToolStub('tsc'),
    'ranking-worker/node_modules/vitest/vitest.mjs': workerToolStub('vitest'),
    'ranking-worker/node_modules/@stryker-mutator/core/bin/stryker.js': workerToolStub('stryker'),
    'src/main/kof/Game.kf': 'main() {\n}\n',
    '.kof-version': '0.8.1\n',
    'stub-kof/kof': '#!/bin/sh\nprintf "kof 0.8.1\\n"\n',
    'kof-mut.json': JSON.stringify(kofMutConfig),
    '.gitignore': 'calls.log\nreceived-config.json\n',
  });
  chmodSync(path.join(root, 'stub-kof', 'kof'), 0o755);
  git(root, 'commit', '-q', '-m', 'base');
  return root;
}

function calls(root) {
  return readFileSync(path.join(root, 'calls.log'), 'utf8').trim().split('\n');
}

test('check runs the cheap and expensive steps in order and skips mutation when no production Kof file changed', () => {
  const root = aCheckedProject();

  const report = runSensorWith(process.env, 'check.mjs', root);

  assert.equal(report.code, 0, report.out + report.err);
  assert.deepEqual(calls(root), [
    'secret',
    'tsc -p tsconfig.json',
    'kof-project check --target jvm --json',
    'kof-project check --target js --json',
    'tooling tests',
    'worker tsc in root --noEmit -p ranking-worker/tsconfig.json',
    'worker vitest in ranking-worker run',
    'kof-tests --target jvm',
    'kof-tests --target js',
    'lint',
    'dup',
    'docs',
  ]);
  assert.match(report.out, /\n {2}kof:version +PASS\n/);
  assert.match(report.out, /\n {2}mutation +SKIP \(no production Kof file changed against main\)\n/);
  assert.match(report.out, /\nCHECK: PASS\n$/);
});

test('check stops at kof:version before types and tests when installed kof differs from .kof-version', () => {
  const root = aCheckedProject();
  writeInto(root, 'stub-kof/kof', '#!/bin/sh\nprintf "kof 1.0.0-RC-1\\n"\n');
  chmodSync(path.join(root, 'stub-kof', 'kof'), 0o755);

  const report = runSensorWith(process.env, 'check.mjs', root);

  assert.equal(report.code, 1, report.out + report.err);
  assert.deepEqual(calls(root), ['secret']);
  assert.match(report.out, /\n {2}kof:version +FAIL \(expected kof 0\.8\.1 from \.kof-version, found kof 1\.0\.0-RC-1\)\n/);
  assert.match(report.out, /\n {2}types:tooling +NOT RUN \(an earlier step failed\)\n/);
  assert.match(report.out, /\nCHECK: FAIL at kof:version\n$/);
});

test('check stops at kof:version when .kof-version is missing', () => {
  const root = aCheckedProject();
  rmSync(path.join(root, '.kof-version'));

  const report = runSensorWith(process.env, 'check.mjs', root);

  assert.equal(report.code, 1, report.out + report.err);
  assert.deepEqual(calls(root), ['secret']);
  assert.match(report.out, /\n {2}kof:version +FAIL \(missing \.kof-version\)\n/);
  assert.match(report.out, /\nCHECK: FAIL at kof:version\n$/);
});

const SENSOR_FILES = ['scripts/new-sensor.mjs', 'test/sensors/project.mjs', '.codex/hooks/new.mjs', '.claude/settings.json', '.agents/hooks.json', '.agents/hooks/stop-sensor.mjs', '.husky/pre-commit', 'package.json', 'kof-mut.json'];

for (const file of SENSOR_FILES) {
  test(`check runs the sensor tests when ${file} changed`, () => {
    const root = aCheckedProject();
    writeInto(root, file, file === 'kof-mut.json' ? JSON.stringify({ ...kofMutConfig, budgetMs: 1 }) : '{}\n');

    const report = runSensorWith(process.env, 'check.mjs', root);

    assert.equal(calls(root).at(-1), 'sensor tests');
    assert.match(report.out, /\n {2}sensor tests +PASS\n/);
  });
}

for (const file of ['scripts/art/ship.ts', 'src/main/kof/notes.txt', 'web/page.css']) {
  test(`check leaves the sensor tests out when only ${file} changed`, () => {
    const root = aCheckedProject();
    writeInto(root, file, 'changed\n');

    const report = runSensorWith(process.env, 'check.mjs', root, '--since', 'HEAD');

    assert.ok(!calls(root).includes('sensor tests'));
    assert.match(report.out, /\n {2}sensor tests +SKIP \(no sensor file changed against HEAD\)\n/);
  });
}

const CI_FILES = ['.github/workflows/kof-ci-and-pages.yml', 'scripts/kof_ci.sh', 'scripts/picture-pack.ts', 'tests/support/gh-fixture', 'tests/fixtures/kof-ci/releases-1.json', 'package.json'];

for (const file of CI_FILES) {
  test(`check runs the CI contract when ${file} changed`, () => {
    const root = aCheckedProject();
    writeInto(root, file, '{}\n');

    const report = runSensorWith(process.env, 'check.mjs', root);

    assert.ok(calls(root).includes('ci contract'));
    assert.match(report.out, /\n {2}ci contract +PASS\n/);
  });
}

for (const file of ['scripts/art/ship.ts', 'src/main/kof/notes.txt', 'tests/page.html']) {
  test(`check leaves the CI contract out when only ${file} changed`, () => {
    const root = aCheckedProject();
    writeInto(root, file, 'changed\n');

    const report = runSensorWith(process.env, 'check.mjs', root, '--since', 'HEAD');

    assert.ok(!calls(root).includes('ci contract'));
    assert.match(report.out, /\n {2}ci contract +SKIP \(no CI file changed against HEAD\)\n/);
  });
}

test('a broken CI contract fails check before the sensor tests', () => {
  const root = aCheckedProject();
  writeInto(root, 'scripts/kof_ci.sh', 'changed\n');

  const report = runSensorWith({ ...process.env, FAIL_ci_contract: '1' }, 'check.mjs', root);

  assert.equal(report.code, 1);
  assert.equal(calls(root).at(-1), 'ci contract');
  assert.match(report.out, /\nCHECK: FAIL at ci contract\n$/);
});

test('a red sensor test fails check before mutation', () => {
  const root = aCheckedProject();
  writeInto(root, 'scripts/new-sensor.mjs', '{}\n');

  const report = runSensorWith({ ...process.env, FAIL_sensor_tests: '1' }, 'check.mjs', root);

  assert.equal(report.code, 1);
  assert.match(report.out, /\n {2}mutation +NOT RUN \(an earlier step failed\)\n/);
  assert.match(report.out, /\nCHECK: FAIL at sensor tests\n$/);
});

test('the tooling tests, the CI contract and the sensor tests do not see the repository of the commit that runs them', () => {
  const root = aCheckedProject();
  writeInto(root, 'scripts/new-sensor.mjs', '{}\n');

  runSensorWith({ ...process.env, GIT_EDITOR: ':', GIT_PREFIX: '' }, 'check.mjs', root);

  const testRuns = calls(root).filter((call) => /^(?:tooling tests|ci contract|sensor tests)/.test(call));
  assert.deepEqual(testRuns, ['tooling tests', 'ci contract', 'sensor tests']);
});

test('check without the Worker dependencies stops at the Worker type check and says how to install them', () => {
  const root = aCheckedProject();
  rmSync(path.join(root, 'ranking-worker/node_modules'), { recursive: true });

  const report = runSensorWith(process.env, 'check.mjs', root);

  assert.equal(report.code, 1);
  assert.equal(calls(root).at(-1), 'tooling tests');
  assert.match(report.out, /\n {2}worker:types +FAIL \(ranking-worker dependencies missing: run npm ci --prefix ranking-worker\)\n/);
  assert.match(report.out, /\n {2}worker:tests +NOT RUN \(an earlier step failed\)\n/);
  assert.match(report.out, /\nCHECK: FAIL at worker:types\n$/);
});

test('a red Worker test run stops check before the Kof tests', () => {
  const root = aCheckedProject();

  const report = runSensorWith({ ...process.env, FAIL_worker_vitest: '1' }, 'check.mjs', root);

  assert.equal(report.code, 1);
  assert.equal(calls(root).at(-1), 'worker vitest in ranking-worker run');
  assert.match(report.out, /\n {2}kof tests:jvm +NOT RUN \(an earlier step failed\)\n/);
  assert.match(report.out, /\nCHECK: FAIL at worker:tests\n$/);
});

test('Worker mutation runs when only a Worker test changed', () => {
  const root = aCheckedProject();
  writeInto(root, 'ranking-worker/test/new.test.ts', 'export {};\n');

  const report = runSensorWith(process.env, 'check.mjs', root);

  assert.equal(report.code, 0, report.out + report.err);
  assert.equal(calls(root).at(-1), 'worker stryker in ranking-worker run');
  assert.match(report.out, /\n {2}worker:mutation +PASS\n/);
});

test('Worker mutation runs when only a Worker test was deleted', () => {
  const root = aCheckedProject();
  writeInto(root, 'ranking-worker/test/old.test.ts', 'export {};\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'worker test');
  rmSync(path.join(root, 'ranking-worker/test/old.test.ts'));

  const report = runSensorWith(process.env, 'check.mjs', root);

  assert.equal(report.code, 0, report.out + report.err);
  assert.equal(calls(root).at(-1), 'worker stryker in ranking-worker run');
});

test('Worker mutation runs when only a Worker test was moved out of the Worker', () => {
  const root = aCheckedProject();
  writeInto(root, 'ranking-worker/test/old.test.ts', 'export {};\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'worker test');
  git(root, 'mv', 'ranking-worker/test/old.test.ts', 'old.test.ts');

  const report = runSensorWith(process.env, 'check.mjs', root);

  assert.equal(report.code, 0, report.out + report.err);
  assert.equal(calls(root).at(-1), 'worker stryker in ranking-worker run');
});

test('Worker mutation is skipped when only files outside the Worker changed', () => {
  const root = aCheckedProject();
  writeInto(root, 'notes.md', '# Notes\n');

  const report = runSensorWith(process.env, 'check.mjs', root);

  assert.equal(report.code, 0, report.out + report.err);
  assert.ok(!calls(root).some((call) => call.startsWith('worker stryker')));
  assert.match(report.out, /\n {2}worker:mutation +SKIP \(no Worker file changed against main\)\n/);
});

test('Worker mutation runs when only the shared validation cases changed', () => {
  const root = aCheckedProject();
  writeInto(root, 'ranking-worker/validation-cases.json', '[]\n');

  const report = runSensorWith(process.env, 'check.mjs', root);

  assert.equal(report.code, 0, report.out + report.err);
  assert.equal(calls(root).at(-1), 'worker stryker in ranking-worker run');
});

test('Worker mutation runs last when a Worker file changed, and its verdict decides check', () => {
  const root = aCheckedProject();
  writeInto(root, 'ranking-worker/src/index.ts', 'export default { changed: true };\n');

  const killed = runSensorWith(process.env, 'check.mjs', root);
  const killedCalls = calls(root);
  const survived = runSensorWith({ ...process.env, FAIL_worker_stryker: '1' }, 'check.mjs', root);

  assert.equal(killed.code, 0, killed.out + killed.err);
  assert.deepEqual(killedCalls.slice(-2), ['docs', 'worker stryker in ranking-worker run']);
  assert.match(killed.out, /\n {2}mutation +SKIP [^\n]+\n {2}worker:mutation +PASS\nCHECK: PASS\n$/);
  assert.equal(survived.code, 1);
  assert.match(survived.out, /\n {2}worker:mutation +FAIL \(exit 1\)\nCHECK: FAIL at worker:mutation\n$/);
});

test('check since HEAD mutates the Worker only for a Worker change that is not committed yet', () => {
  const root = aCheckedProject();
  git(root, 'switch', '-q', '-c', 'feature');
  writeInto(root, 'ranking-worker/src/index.ts', 'export default { changed: true };\n');
  git(root, 'commit', '-q', '-am', 'worker change');

  const sinceHead = runSensorWith(process.env, 'check.mjs', root, '--since', 'HEAD');
  const againstMain = runSensorWith(process.env, 'check.mjs', root);

  assert.match(sinceHead.out, /\n {2}worker:mutation +SKIP \(no Worker file changed against HEAD\)\n/);
  assert.match(againstMain.out, /\n {2}worker:mutation +PASS\n/);
});

function withFixtures(root, ...names) {
  names.forEach((name) => writeInto(root, `tests/${name}`, 'main() {\n}\n'));
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'fixtures');
  return root;
}

test('check type-checks every browser fixture in name order after types:js and before the tooling tests', () => {
  const root = withFixtures(aCheckedProject(), 'b.kf', 'a.kf');

  const report = runSensorWith(process.env, 'check.mjs', root);

  assert.equal(report.code, 0, report.out + report.err);
  assert.deepEqual(calls(root).slice(2, 7), [
    'kof-project check --target jvm --json',
    'kof-project check --target js --json',
    'kof-project check --target js --json --fixture tests/a.kf',
    'kof-project check --target js --json --fixture tests/b.kf',
    'tooling tests',
  ]);
  assert.match(report.out, /\n {2}types:fixtures +PASS\n/);
  assert.match(report.out, /\nCHECK: PASS\n$/);
});

test('the first browser fixture that fails type checking stops check and names the fixture', () => {
  const root = withFixtures(aCheckedProject(), 'a.kf', 'b.kf');

  const report = runSensorWith({ ...process.env, FAIL_fixture_a: '1' }, 'check.mjs', root);

  assert.equal(report.code, 1);
  assert.equal(calls(root).at(-1), 'kof-project check --target js --json --fixture tests/a.kf');
  assert.match(report.out, /\n {2}types:fixtures +FAIL \(tests\/a\.kf: exit 1\)\n/);
  for (const step of ['tooling tests', 'kof tests:jvm', 'kof tests:js', 'lint:sensor', 'dup:sensor', 'docs:sensor', 'mutation']) {
    assert.match(report.out, new RegExp(`\\n  ${step} +NOT RUN \\(an earlier step failed\\)\\n`), step);
  }
  assert.match(report.out, /\nCHECK: FAIL at types:fixtures\n$/);
});

test('check without browser fixtures skips the fixture type check and goes on', () => {
  const root = aCheckedProject();

  const report = runSensorWith(process.env, 'check.mjs', root);

  assert.equal(report.code, 0, report.out + report.err);
  assert.ok(!calls(root).some((call) => call.includes('--fixture')));
  assert.match(report.out, /\n {2}types:fixtures +SKIP \(no browser fixture in tests\)\n/);
  assert.match(report.out, /\nCHECK: PASS\n$/);
});

function withKofMutStub(root) {
  const bin = path.join(root, 'stub-bin');
  writeInto(root, 'stub-bin/kof-mut', `#!/bin/sh\necho "kof-mut $*" >> "${path.join(root, 'calls.log')}"\nexit \${KOF_MUT_EXIT:-0}\n`);
  chmodSync(path.join(bin, 'kof-mut'), 0o755);
  return { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` };
}

test('a red Kof test run stops check before lint, dup, docs and mutation, even with production changes', () => {
  const root = aCheckedProject();
  writeInto(root, 'src/main/kof/Game.kf', 'main() {\n    println(1)\n}\n');
  const env = { ...withKofMutStub(root), FAIL_test_jvm: '1' };

  const report = runSensorWith(env, 'check.mjs', root);

  assert.equal(report.code, 1);
  assert.equal(calls(root).at(-1), 'kof-tests --target jvm');
  assert.ok(!calls(root).some((call) => call.startsWith('kof-mut')), 'mutation must not run on a red baseline');
  for (const step of ['kof tests:js', 'lint:sensor', 'dup:sensor', 'docs:sensor', 'mutation']) {
    assert.match(report.out, new RegExp(`\\n  ${step} +NOT RUN \\(an earlier step failed\\)\\n`), step);
  }
  assert.match(report.out, /\nCHECK: FAIL at kof tests:jvm\n$/);
});

function withScopeEchoingKofMut(root) {
  const env = withKofMutStub(root);
  writeInto(
    root,
    'stub-bin/kof-mut',
    `#!/bin/sh\nlog="${path.join(root, 'calls.log')}"\necho "kof-mut $1" >> "$log"\nwhile [ $# -gt 0 ]; do\n  case "$1" in\n    --files) cat "$2" >> "$log"; echo >> "$log";;\n    --config) echo "config $2" >> "$log"; cp "$2" "${path.join(root, 'received-config.json')}";;\n  esac\n  shift\ndone\nexit \${KOF_MUT_EXIT:-0}\n`,
  );
  return env;
}

test('mutation runs on changed production Kof files and its verdict decides check', () => {
  const root = aCheckedProject();
  writeInto(root, 'src/main/kof/Game.kf', 'main() {\n    println(1)\n}\n');
  writeInto(root, 'src/test/kof/GameTest.kf', 'test "t" {\n    assert(true)\n}\n');
  const env = withScopeEchoingKofMut(root);

  const survived = runSensorWith({ ...env, KOF_MUT_EXIT: '1' }, 'check.mjs', root);
  const survivedCalls = calls(root);
  const killed = runSensorWith({ ...env, KOF_MUT_EXIT: '0' }, 'check.mjs', root);

  assert.deepEqual(survivedCalls.slice(-3), ['kof-mut run', '["src/main/kof/Game.kf"]', 'config kof-mut.json']);
  assert.equal(survived.code, 1);
  assert.match(survived.out, /\n {2}mutation +FAIL \(KofMut exit 1: at least one mutant survived\)\n/);
  assert.equal(killed.code, 0, killed.out);
  assert.match(killed.out, /\n {2}mutation +PASS\n/);
});

test('mutation leaves a deleted production Kof file out of the KofMut scope', () => {
  const root = aCheckedProject();
  rmSync(path.join(root, 'src/main/kof/Game.kf'));
  writeInto(root, 'src/main/kof/New.kf', 'main() {\n    println(1)\n}\n');

  const report = runSensorWith(withScopeEchoingKofMut(root), 'check.mjs', root);

  assert.deepEqual(calls(root).slice(-3), ['kof-mut run', '["src/main/kof/New.kf"]', 'config kof-mut.json']);
  assert.equal(report.code, 0, report.out + report.err);
});

const reportingKofMut = `#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const argument = (name) => process.argv[process.argv.indexOf(name) + 1];
const dir = path.join(argument('--report-dir'), 'run');
const file = path.join(dir, 'report.json');
const received = {
  runId: argument('--run-id'),
  scope: [...new Set(JSON.parse(readFileSync(argument('--files'), 'utf8')))].sort(),
  discardedCandidates: [],
};

function reportText(text) {
  try {
    const report = { ...received, ...JSON.parse(text) };
    for (const field of (process.env.KOF_MUT_OMIT ?? '').split(',')) delete report[field];
    return JSON.stringify(report);
  } catch {
    return text;
  }
}

if (process.env.KOF_MUT_SCHEMATA) process.stdout.write(\`mutantSchemata=\${process.env.KOF_MUT_SCHEMATA}\\n\`);
mkdirSync(dir, { recursive: true });
writeFileSync(file, reportText(process.env.KOF_MUT_REPORT ?? '{}'));
const announce = (announced) => process.stdout.write(\`reportPath=\${JSON.stringify(announced)}\\n\`);
const announcements = {
  once: () => announce(file),
  twice: () => { announce(file); announce(file); },
  missing: () => announce(path.join(dir, 'absent.json')),
  relative: () => announce(path.relative(process.env.KOF_MUT_RELATIVE_FROM, file)),
  none: () => {},
};
announcements[process.env.KOF_MUT_ANNOUNCE ?? 'once']();
process.exitCode = Number(process.env.KOF_MUT_EXIT ?? 0);
`;

function withReportingKofMut(root) {
  const env = withKofMutStub(root);
  writeInto(root, 'stub-bin/kof-mut', reportingKofMut);
  return env;
}

function checkWithKofMutReport(report, overrides = {}, production = { 'src/main/kof/Game.kf': 'main() {\n    println(1)\n}\n' }, ...args) {
  const root = aCheckedProject();
  Object.entries(production).forEach(([name, content]) => writeInto(root, name, content));
  const env = { ...withReportingKofMut(root), KOF_MUT_EXIT: '3', KOF_MUT_REPORT: JSON.stringify(report), ...overrides };
  return runSensorWith(env, 'check.mjs', root, ...args);
}

test('KofMut no_mutants without limitations skips mutation without failing check', () => {
  const report = checkWithKofMutReport({ status: 'no_mutants', limitations: [] });

  assert.match(report.out, /\n {2}mutation +SKIP \(KofMut no_mutants: no applicable mutants\)\n/);
  assert.match(report.out, /\nCHECK: PASS\n$/);
  assert.equal(report.code, 0);
});

test('KofMut no_mutants from discarded candidates still skips mutation and shows how many were discarded', () => {
  const discarded = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

  const report = checkWithKofMutReport({ status: 'no_mutants', limitations: [], discardedCandidates: discarded });

  assert.match(report.out, /\n {2}mutation +SKIP \(KofMut no_mutants: no applicable mutants, 3 discarded\)\n/);
  assert.match(report.out, /\nCHECK: PASS\n$/);
  assert.equal(report.code, 0);
});

test('a KofMut report from another run never skips mutation', () => {
  const report = checkWithKofMutReport({ status: 'no_mutants', limitations: [], runId: '6f1c2a54-0b8e-4c1e-9d3a-2b7e5f4a9c10' });

  assert.match(report.out, /\n {2}mutation +FAIL \(KofMut exit 3 report is not from this run: runId [^\n]+; quality not approved\)\n/);
  assert.match(report.out, /\nCHECK: FAIL at mutation\n$/);
  assert.equal(report.code, 1);
});

test('a KofMut report skips mutation only when its scope is the requested sorted scope', () => {
  const twoFiles = { 'src/main/kof/A.kf': 'main() {\n}\n', 'src/main/kof/B.kf': 'main() {\n}\n' };
  const reportWithScope = (scope) => checkWithKofMutReport({ status: 'no_mutants', limitations: [], scope }, {}, twoFiles);

  const sorted = reportWithScope(['src/main/kof/A.kf', 'src/main/kof/B.kf']);
  const missingOne = reportWithScope(['src/main/kof/A.kf']);
  const empty = reportWithScope([]);

  assert.match(sorted.out, /\n {2}mutation +SKIP \(KofMut no_mutants: no applicable mutants\)\n/);
  assert.equal(sorted.code, 0);
  for (const [name, report] of Object.entries({ missingOne, empty })) {
    assert.match(report.out, /\n {2}mutation +FAIL \(KofMut exit 3 report is not from this run: scope [^\n]+; quality not approved\)\n/, name);
    assert.equal(report.code, 1, name);
  }
});

test('a relative reportPath fails mutation as unreadable even when the file exists there', () => {
  const report = checkWithKofMutReport({ status: 'no_mutants', limitations: [] }, { KOF_MUT_ANNOUNCE: 'relative', KOF_MUT_RELATIVE_FROM: process.cwd() });

  const announced = JSON.parse(report.out.match(/^reportPath=(.+)$/m)[1]);
  assert.ok(!path.isAbsolute(announced), announced);
  assert.ok(existsSync(announced), announced);
  assert.match(report.out, /\n {2}mutation +FAIL \(KofMut exit 3 report unreadable: reportPath is not absolute; quality not approved\)\n/);
  assert.equal(report.code, 1);
});

const UNTRAVERSED = 'src/main/kof/Game.kf: Unsupported AST node: dev.kof.compiler.SpawnStmt';
const limitedBySyntax = { status: 'incomplete', limitations: [UNTRAVERSED], baseline: { status: 'passed' }, mutants: [{ status: 'Killed' }] };

test('KofMut incomplete only because of syntax it does not traverse passes check and shows the limitation', () => {
  const report = checkWithKofMutReport(limitedBySyntax);

  assert.match(report.out, /\n {2}mutation +PASS \(limited: src\/main\/kof\/Game\.kf: Unsupported AST node: dev\.kof\.compiler\.SpawnStmt\)\n/);
  assert.match(report.out, /\nCHECK: PASS\n$/);
  assert.equal(report.code, 0);
});

test('KofMut incomplete only because of untraversed syntax skips mutation when no mutant was evaluated', () => {
  const report = checkWithKofMutReport({ ...limitedBySyntax, mutants: [] });

  assert.match(report.out, /\n {2}mutation +SKIP \(limited: src\/main\/kof\/Game\.kf: Unsupported AST node: dev\.kof\.compiler\.SpawnStmt\)\n/);
  assert.match(report.out, /\nCHECK: PASS\n$/);
  assert.equal(report.code, 0);
});

test('a survivor beside untraversed syntax fails check as a survivor', () => {
  const report = checkWithKofMutReport({ ...limitedBySyntax, mutants: [{ status: 'Killed' }, { status: 'Survived' }] });

  assert.match(report.out, /\n {2}mutation +FAIL \(KofMut exit 3: at least one mutant survived\)\n/);
  assert.match(report.out, /\nCHECK: FAIL at mutation\n$/);
  assert.equal(report.code, 1);
});

test('KofMut incomplete for any reason besides untraversed syntax still fails check and shows its limitations', () => {
  const ambiguous = 'src/main/kof/Game.kf: Binary operator cannot be associated with exactly one lexer token';

  const other = checkWithKofMutReport({ ...limitedBySyntax, limitations: [ambiguous] });
  const mixed = checkWithKofMutReport({ ...limitedBySyntax, limitations: [UNTRAVERSED, ambiguous] });

  assert.match(other.out, /\n {2}mutation +FAIL \(KofMut incomplete: src\/main\/kof\/Game\.kf: Binary operator [^\n;]+; quality not approved\)\n/);
  assert.match(other.out, /\nCHECK: FAIL at mutation\n$/);
  assert.equal(other.code, 1);
  assert.match(mixed.out, /\n {2}mutation +FAIL \(KofMut incomplete: [^\n]+SpawnStmt; [^\n]+Binary operator [^\n]+; quality not approved\)\n/);
  assert.equal(mixed.code, 1);
});

test('untraversed syntax does not excuse a mutant without a conclusion, even beside a survivor', () => {
  for (const status of ['Timeout', 'TestError', 'Pending']) {
    const report = checkWithKofMutReport({ ...limitedBySyntax, mutants: [{ status: 'Killed' }, { status: 'Survived' }, { status }] });

    assert.match(report.out, /\n {2}mutation +FAIL \(KofMut incomplete: [^\n]+SpawnStmt; quality not approved\)\n/, status);
    assert.equal(report.code, 1, status);
  }
});

test('untraversed syntax does not excuse a baseline that did not pass or a report without its evidence', () => {
  const cases = {
    'baseline failed': { ...limitedBySyntax, baseline: { status: 'failed' } },
    'baseline missing': { ...limitedBySyntax, baseline: undefined },
    'mutants missing': { ...limitedBySyntax, mutants: undefined },
  };

  for (const [name, limited] of Object.entries(cases)) {
    const report = checkWithKofMutReport(limited);

    assert.match(report.out, /\n {2}mutation +FAIL \(KofMut incomplete: [^\n]+SpawnStmt; quality not approved\)\n/, name);
    assert.equal(report.code, 1, name);
  }
});

test('KofMut no_scope still fails check even without limitations', () => {
  const report = checkWithKofMutReport({ status: 'no_scope', limitations: [] });

  assert.match(report.out, /\n {2}mutation +FAIL \(KofMut no_scope; quality not approved\)\n/);
  assert.equal(report.code, 1);
});

test('a KofMut report that contradicts exit 3 never skips mutation', () => {
  const limited = checkWithKofMutReport({ status: 'no_mutants', limitations: ['src/main/kof/Game.kf: Unsupported AST node: X'] });
  const complete = checkWithKofMutReport({ status: 'complete', limitations: [] });

  assert.match(limited.out, /\n {2}mutation +FAIL \(KofMut exit 3 contradicts report: no_mutants with limitations; quality not approved\)\n/);
  assert.equal(limited.code, 1);
  assert.match(complete.out, /\n {2}mutation +FAIL \(KofMut exit 3 contradicts report: complete; quality not approved\)\n/);
  assert.equal(complete.code, 1);
});

test('an unusable KofMut report on exit 3 fails mutation as unreadable, never as SKIP', () => {
  const noMutants = { status: 'no_mutants', limitations: [] };
  const cases = {
    'no reportPath line': checkWithKofMutReport(noMutants, { KOF_MUT_ANNOUNCE: 'none' }),
    'two reportPath lines': checkWithKofMutReport(noMutants, { KOF_MUT_ANNOUNCE: 'twice' }),
    'announced path missing': checkWithKofMutReport(noMutants, { KOF_MUT_ANNOUNCE: 'missing' }),
    'invalid JSON': checkWithKofMutReport(noMutants, { KOF_MUT_REPORT: '{"status":' }),
    'limitations not an array': checkWithKofMutReport({ status: 'no_mutants' }),
    'discardedCandidates missing': checkWithKofMutReport(noMutants, { KOF_MUT_OMIT: 'discardedCandidates' }),
    'discardedCandidates not an array': checkWithKofMutReport({ ...noMutants, discardedCandidates: 'none' }),
  };

  for (const [name, report] of Object.entries(cases)) {
    assert.match(report.out, /\n {2}mutation +FAIL \(KofMut exit 3 report unreadable: [^\n]+; quality not approved\)\n/, name);
    assert.equal(report.code, 1, name);
  }
});

const browserStub = (name) => `import { appendFileSync } from 'node:fs';\nappendFileSync('calls.log', '${name}\\n');\n`;

function aProjectWithJourneys(journeys) {
  const root = aCheckedProject();
  for (const [name, script] of Object.entries(journeys)) writeInto(root, `test/journeys/${name}.ts`, script);
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'journeys');
  return root;
}

const journeyMeeting = (name, other) => `import { existsSync, writeFileSync } from 'node:fs';
import { setTimeout } from 'node:timers/promises';
console.log('${name} starts');
writeFileSync('calls.log.${name}', '');
const deadline = Date.now() + 10000;
while (!existsSync('calls.log.${other}') && Date.now() < deadline) await setTimeout(20);
await setTimeout(100);
console.error('${name} ends');
process.exitCode = existsSync('calls.log.${other}') ? 0 : 1;
`;

test('check task runs the browser journeys at the same time and shows the output of each one whole', () => {
  const root = aProjectWithJourneys({ browser: journeyMeeting('browser', 'browser-meteor'), 'browser-meteor': journeyMeeting('browser-meteor', 'browser') });

  const report = runSensorWith(process.env, 'check-task.mjs', root);

  assert.equal(report.code, 0, report.out + report.err);
  for (const name of ['browser', 'browser-meteor']) assert.ok(report.out.includes(`\n> node test/journeys/${name}.ts\n${name} starts\n${name} ends\n`), report.out);
});

test('check task lets every browser journey finish and names all that failed', () => {
  const failing = (name) => `${browserStub(name)}process.exitCode = 1;\n`;
  const root = aProjectWithJourneys({ browser: failing('browser'), 'browser-boss': browserStub('browser-boss'), 'browser-meteor': failing('browser-meteor') });

  const report = runSensorWith(process.env, 'check-task.mjs', root);

  assert.equal(report.code, 1);
  assert.match(report.out, /\n {2}browser:browser +FAIL \(exit 1\)\n {2}browser:browser-boss +PASS\n {2}browser:browser-meteor +FAIL \(exit 1\)\n/);
  assert.match(report.out, /\nCHECK:TASK: FAIL at browser:browser, browser:browser-meteor\n$/);
});

test('check task adds every browser journey after check, and skips them when check fails', () => {
  const root = aProjectWithJourneys({ browser: browserStub('browser'), 'browser-meteor': browserStub('browser-meteor') });

  const passing = runSensorWith(process.env, 'check-task.mjs', root);
  const passingCalls = calls(root);
  const failing = runSensorWith({ ...process.env, FAIL_lint: '1' }, 'check-task.mjs', root);

  assert.equal(passing.code, 0, passing.out + passing.err);
  assert.equal(passingCalls.at(-3), 'docs');
  assert.deepEqual(passingCalls.slice(-2).sort(), ['browser', 'browser-meteor']);
  assert.match(passing.out, /\nCHECK:TASK: PASS\n$/);
  assert.equal(failing.code, 1);
  assert.match(failing.out, /\n {2}browser:browser-meteor +NOT RUN \(an earlier step failed\)\n/);
  assert.match(failing.out, /\nCHECK:TASK: FAIL at lint:sensor\n$/);
});

test('check task shows the time of the steps of a second or more, slowest first', () => {
  const taking = (name, milliseconds) => `${nodeStub(name)}await new Promise((resolve) => setTimeout(resolve, ${milliseconds}));\n`;
  const root = aProjectWithJourneys({ browser: taking('browser', 3000) });
  writeInto(root, 'scripts/lint-sensor.mjs', taking('lint', 1500));
  git(root, 'commit', '-q', '-am', 'slow lint');

  const report = runSensorWith(process.env, 'check-task.mjs', root);

  assert.match(report.out, /\nCHECK:TASK TIMES \(1 s or more\)\n +\d+\.\d s {2}browser:browser\n +\d+\.\d s {2}lint:sensor\n/);
  assert.doesNotMatch(report.out, / s {2}docs:sensor\n/);
});

test('check reports a sensor that skipped as SKIP with its reason, not as PASS', () => {
  const root = aCheckedProject();
  writeInto(root, 'scripts/lint-sensor.mjs', `${nodeStub('lint')}process.stdout.write('SENSOR lint: SKIP (no Kof files changed against main)\\n');\n`);

  const report = runSensorWith(process.env, 'check.mjs', root);

  assert.equal(report.code, 0, report.out + report.err);
  assert.match(report.out, /\n {2}lint:sensor +SKIP \(no Kof files changed against main\)\n/);
  assert.match(report.out, /\n {2}dup:sensor +PASS\n/);
});

function withCommittedAndPendingProductionChanges(root) {
  writeInto(root, 'src/main/kof/Committed.kf', 'main() {\n}\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'on main');
  git(root, 'switch', '-q', '-c', 'feature');
  writeInto(root, 'src/main/kof/Committed.kf', 'main() {\n    println(1)\n}\n');
  git(root, 'commit', '-q', '-am', 'committed on the branch');
  writeInto(root, 'src/main/kof/Game.kf', 'main() {\n    println(2)\n}\n');
  return root;
}

test('check since HEAD sends KofMut only what is not committed yet, while check alone still compares with main', () => {
  const root = withCommittedAndPendingProductionChanges(aCheckedProject());
  const env = withScopeEchoingKofMut(root);

  const sinceHead = runSensorWith(env, 'check.mjs', root, '--since', 'HEAD');
  const sinceHeadCalls = calls(root);
  const againstMain = runSensorWith(env, 'check.mjs', root);

  assert.equal(sinceHead.code, 0, sinceHead.out + sinceHead.err);
  assert.deepEqual(sinceHeadCalls.slice(-3, -1), ['kof-mut run', '["src/main/kof/Game.kf"]']);
  assert.equal(againstMain.code, 0, againstMain.out + againstMain.err);
  assert.deepEqual(calls(root).slice(-2), ['["src/main/kof/Committed.kf","src/main/kof/Game.kf"]', 'config kof-mut.json']);
});

test('check since HEAD hands the same base to lint and dup, and skips mutation when nothing changed since HEAD', () => {
  const root = withCommittedAndPendingProductionChanges(aCheckedProject());
  git(root, 'commit', '-q', '-am', 'everything committed');
  const env = withScopeEchoingKofMut(root);

  const report = runSensorWith(env, 'check.mjs', root, '--since', 'HEAD');

  assert.equal(report.code, 0, report.out + report.err);
  assert.deepEqual(calls(root).slice(-3), ['lint --since HEAD', 'dup --since HEAD', 'docs']);
  assert.match(report.out, /\n {2}mutation +SKIP \(no production Kof file changed against HEAD\)\n/);
});

function withPendingProductionFiles(root, count) {
  for (let index = 1; index <= count; index += 1) writeInto(root, `src/main/kof/F${index}.kf`, 'main() {\n}\n');
  return root;
}

test('check since HEAD refuses more than 25 production Kof files without running KofMut, while check alone has no ceiling', () => {
  const root = withPendingProductionFiles(aCheckedProject(), 26);
  const env = withScopeEchoingKofMut(root);

  const sinceHead = runSensorWith(env, 'check.mjs', root, '--since', 'HEAD');
  const sinceHeadCalls = calls(root);
  const againstMain = runSensorWith(env, 'check.mjs', root);

  assert.equal(sinceHead.code, 1);
  assert.doesNotMatch(sinceHead.out, /\n> kof-mut /);
  assert.ok(!sinceHeadCalls.some((call) => call.startsWith('kof-mut')));
  assert.match(sinceHead.out, /\n {2}mutation +FAIL \(scope-too-large: 26 production Kof files changed since HEAD, more than 25; split this commit\)\n/);
  assert.equal(againstMain.code, 0, againstMain.out + againstMain.err);
  assert.equal(JSON.parse(calls(root).at(-2)).length, 26);
});

test('check since HEAD still runs KofMut on exactly 25 production Kof files', () => {
  const root = withPendingProductionFiles(aCheckedProject(), 25);
  const env = withScopeEchoingKofMut(root);

  const report = runSensorWith(env, 'check.mjs', root, '--since', 'HEAD');

  assert.equal(report.code, 0, report.out + report.err);
  assert.equal(JSON.parse(calls(root).at(-2)).length, 25);
});

function receivedConfig(root) {
  return JSON.parse(readFileSync(path.join(root, 'received-config.json'), 'utf8'));
}

test('check since HEAD gives KofMut a 595 s budget in a copy of kof-mut.json, while check alone keeps the project file', () => {
  const root = aCheckedProject();
  writeInto(root, 'src/main/kof/Game.kf', 'main() {\n    println(1)\n}\n');
  const env = withScopeEchoingKofMut(root);

  const sinceHead = runSensorWith(env, 'check.mjs', root, '--since', 'HEAD');
  const sinceHeadConfig = calls(root).at(-1).slice('config '.length);
  const sinceHeadReceived = receivedConfig(root);
  const againstMain = runSensorWith(env, 'check.mjs', root);

  assert.equal(sinceHead.code, 0, sinceHead.out + sinceHead.err);
  assert.ok(path.isAbsolute(sinceHeadConfig), sinceHeadConfig);
  assert.deepEqual(sinceHeadReceived, { ...kofMutConfig, budgetMs: 595000 });
  assert.equal(againstMain.code, 0, againstMain.out + againstMain.err);
  assert.equal(calls(root).at(-1), 'config kof-mut.json');
  assert.deepEqual(receivedConfig(root), kofMutConfig);
});

test('check shows why KofMut turned mutant schemata off without failing mutation', () => {
  const report = checkWithKofMutReport({ status: 'complete', limitations: [] }, { KOF_MUT_EXIT: '0', KOF_MUT_SCHEMATA: 'disabled: hooks (setup) declared' });

  assert.match(report.out, /\n {2}mutation +PASS \(mutantSchemata=disabled: hooks \(setup\) declared\)\n/);
  assert.match(report.out, /\nCHECK: PASS\n$/);
  assert.equal(report.code, 0);
});

test('check says nothing about mutant schemata when KofMut used them', () => {
  const report = checkWithKofMutReport({ status: 'complete', limitations: [] }, { KOF_MUT_EXIT: '0', KOF_MUT_SCHEMATA: 'ready' });

  assert.match(report.out, /^mutantSchemata=ready$/m);
  assert.match(report.out, /\n {2}mutation +PASS\n/);
  assert.equal(report.code, 0);
});

test('check names the files that KofMut left out of mutant schemata without failing mutation', () => {
  const report = checkWithKofMutReport({ status: 'complete', limitations: [] }, { KOF_MUT_EXIT: '0', KOF_MUT_SCHEMATA: 'partial (excluded 1 file: src/main/kof/Game.kf)' });

  assert.match(report.out, /\n {2}mutation +PASS \(mutantSchemata=partial \(excluded 1 file: src\/main\/kof\/Game\.kf\)\)\n/);
  assert.match(report.out, /\nCHECK: PASS\n$/);
  assert.equal(report.code, 0);
});

test('check leaves the disabled schemata notice out when mutation is skipped for lack of mutants', () => {
  const report = checkWithKofMutReport({ status: 'no_mutants', limitations: [] }, { KOF_MUT_SCHEMATA: 'disabled: no candidates to evaluate' });

  assert.match(report.out, /^mutantSchemata=disabled: no candidates to evaluate$/m);
  assert.match(report.out, /\n {2}mutation +SKIP \(KofMut no_mutants: no applicable mutants\)\n/);
  assert.equal(report.code, 0);
});

test('check shows the disabled schemata notice after the limitation that mutation already reports', () => {
  const report = checkWithKofMutReport(limitedBySyntax, { KOF_MUT_SCHEMATA: 'disabled: compilation failed' });

  assert.match(report.out, /\n {2}mutation +PASS \(limited: src\/main\/kof\/Game\.kf: Unsupported AST node: dev\.kof\.compiler\.SpawnStmt; mutantSchemata=disabled: compilation failed\)\n/);
  assert.match(report.out, /\nCHECK: PASS\n$/);
  assert.equal(report.code, 0);
});

test('a survivor still decides the failure of check when mutant schemata was off', () => {
  const report = checkWithKofMutReport({ status: 'complete', limitations: [] }, { KOF_MUT_EXIT: '1', KOF_MUT_SCHEMATA: 'disabled: compilation failed' });

  assert.match(report.out, /\n {2}mutation +FAIL \(KofMut exit 1: at least one mutant survived; mutantSchemata=disabled: compilation failed\)\n/);
  assert.match(report.out, /\nCHECK: FAIL at mutation\n$/);
  assert.equal(report.code, 1);
});

const timedOut = { id: 'src/main/kof/Game.kf:20:-', status: 'Timeout', phase: 'test', durationMs: 120000, evidence: 'test interrupted at its deadline' };

test('check since HEAD tells to split the commit when KofMut ran out of its 595 s budget, and only then', () => {
  const pending = { ...timedOut, status: 'Pending', durationMs: 0 };
  const sinceHead = (report) => checkWithKofMutReport(report, {}, undefined, '--since', 'HEAD');

  const outOfBudget = sinceHead({ status: 'incomplete', limitations: [], mutants: [timedOut, pending], durationMs: 595012 });
  const pastTheStopBudget = sinceHead({ status: 'incomplete', limitations: [], mutants: [timedOut, pending], durationMs: 95000 });
  const commandTimeout = sinceHead({ status: 'incomplete', limitations: [], mutants: [timedOut], durationMs: 121000 });
  const againstMain = checkWithKofMutReport({ status: 'incomplete', limitations: [], mutants: [timedOut], durationMs: 121000 });

  assert.match(outOfBudget.out, /\n {2}mutation +FAIL \(scope-too-large: mutation did not finish within 600 s; split this commit\)\n/);
  assert.equal(outOfBudget.code, 1);
  assert.match(pastTheStopBudget.out, /\n {2}mutation +FAIL \(KofMut incomplete; quality not approved\)\n/);
  assert.equal(pastTheStopBudget.code, 1);
  assert.match(commandTimeout.out, /\n {2}mutation +FAIL \(KofMut incomplete; quality not approved\)\n/);
  assert.equal(commandTimeout.code, 1);
  assert.match(againstMain.out, /\n {2}mutation +FAIL \(KofMut incomplete; quality not approved\)\n/);
});

test('check since HEAD stops a KofMut that outlives the outer time limit and tells to split the commit; check alone waits for it', () => {
  const root = aCheckedProject();
  writeInto(root, 'src/main/kof/Game.kf', 'main() {\n    println(1)\n}\n');
  const env = { ...withKofMutStub(root), SIFUTURE_MUTATION_TIMEOUT_MS: '300' };
  writeInto(root, 'stub-bin/kof-mut', '#!/bin/sh\nexec sleep 1\n');

  const sinceHead = runSensorWith(env, 'check.mjs', root, '--since', 'HEAD');
  const againstMain = runSensorWith(env, 'check.mjs', root);

  assert.equal(sinceHead.code, 1);
  assert.match(sinceHead.out, /\n {2}mutation +FAIL \(scope-too-large: mutation did not finish within 600 s; split this commit\)\n/);
  assert.equal(againstMain.code, 0, againstMain.out + againstMain.err);
  assert.match(againstMain.out, /\n {2}mutation +PASS\n/);
});

test('check since HEAD shows the disabled schemata notice that KofMut printed before the outer time limit stopped it', () => {
  const root = aCheckedProject();
  writeInto(root, 'src/main/kof/Game.kf', 'main() {\n    println(1)\n}\n');
  const env = { ...withKofMutStub(root), SIFUTURE_MUTATION_TIMEOUT_MS: '1000' };
  writeInto(root, 'stub-bin/kof-mut', '#!/bin/sh\necho "mutantSchemata=disabled: compilation failed"\nexec sleep 5\n');

  const report = runSensorWith(env, 'check.mjs', root, '--since', 'HEAD');

  assert.match(report.out, /\n {2}mutation +FAIL \(scope-too-large: mutation did not finish within 600 s; split this commit; mutantSchemata=disabled: compilation failed\)\n/);
  assert.equal(report.code, 1);
});

function inAMergeWithAConflictResolved(root, resolution = 'main() {\n    println(3)\n}\n') {
  git(root, 'branch', 'feature');
  writeInto(root, 'src/main/kof/Game.kf', 'main() {\n    println(1)\n}\n');
  writeInto(root, 'src/main/kof/Incoming.kf', 'main() {\n}\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'on main');
  git(root, 'switch', '-q', 'feature');
  writeInto(root, 'src/main/kof/Game.kf', 'main() {\n    println(2)\n}\n');
  git(root, 'commit', '-q', '-am', 'on the branch');
  git(root, 'merge', '-q', 'main');
  writeInto(root, 'src/main/kof/Game.kf', resolution);
  git(root, 'add', '-A');
  return root;
}

test('during a merge, check with the merge head sends KofMut only what differs from both parents, while since HEAD alone also sends what came from main', () => {
  const root = inAMergeWithAConflictResolved(aCheckedProject());
  const env = withScopeEchoingKofMut(root);

  const merging = runSensorWith(env, 'check.mjs', root, '--since', 'HEAD', '--merge-head', 'MERGE_HEAD');
  const mergingCalls = calls(root);
  const sinceHead = runSensorWith(env, 'check.mjs', root, '--since', 'HEAD');

  assert.equal(merging.code, 0, merging.out + merging.err);
  assert.deepEqual(mergingCalls.slice(-6), [
    'lint --since HEAD --merge-head MERGE_HEAD',
    'dup --since HEAD --merge-head MERGE_HEAD',
    'docs',
    'kof-mut run',
    '["src/main/kof/Game.kf"]',
    'config ' + mergingCalls.at(-1).slice('config '.length),
  ]);
  assert.equal(sinceHead.code, 0, sinceHead.out + sinceHead.err);
  assert.equal(calls(root).at(-2), '["src/main/kof/Game.kf","src/main/kof/Incoming.kf"]');
});

test('during a merge resolved as main had it, with nothing changed on both sides, check with the merge head skips mutation', () => {
  const root = inAMergeWithAConflictResolved(aCheckedProject(), 'main() {\n    println(1)\n}\n');
  const env = withScopeEchoingKofMut(root);

  const report = runSensorWith(env, 'check.mjs', root, '--since', 'HEAD', '--merge-head', 'MERGE_HEAD');

  assert.equal(report.code, 0, report.out + report.err);
  assert.ok(!calls(root).some((call) => call.startsWith('kof-mut')));
  assert.match(report.out, /\n {2}mutation +SKIP \(no production Kof file changed against HEAD and MERGE_HEAD\)\n/);
});

test('an option without its value is a usage error that stops check before any step', () => {
  const cases = {
    'since at the end': [['--since'], '--since'],
    'since followed by another option': [['--since', '--merge-head', 'MERGE_HEAD'], '--since'],
    'merge head at the end': [['--since', 'HEAD', '--merge-head'], '--merge-head'],
  };

  for (const [name, [args, option]] of Object.entries(cases)) {
    const root = aCheckedProject();

    const report = runSensorWith(process.env, 'check.mjs', root, ...args);

    assert.equal(report.err, `${option} needs a value\n`, name);
    assert.equal(report.code, 2, name);
    assert.equal(existsSync(path.join(root, 'calls.log')), false, name);
  }
});
