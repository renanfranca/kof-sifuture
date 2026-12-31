import assert from 'node:assert/strict';
import { chmodSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { changedThisSession, record } from '../../scripts/session-ledger.mjs';
import { fingerprint } from '../../scripts/stop-continuation.mjs';
import { stopAnswer } from '../../scripts/stop-response.mjs';
import { keptOrRun } from '../../scripts/stop-reuse.mjs';
import { requestedScope, stopTiers, verdictFor } from '../../scripts/stop-verdict.mjs';
import { lastSeen } from '../../scripts/sensor-liveness.mjs';
import { aProject, fireHook, fireHookText, git, writeInto } from './project.mjs';

function committed(files) {
  const root = aProject(files);
  git(root, 'commit', '-q', '-m', 'base');
  return root;
}

test('the Stop scope is what the session recorded and is still changed', () => {
  const root = committed({ 'src/main/kof/A.kf': 'Int a() { return 1 }\n', 'src/main/kof/B.kf': 'Int b() { return 2 }\n' });
  record(root, 'mine', ['src/main/kof/A.kf', 'src/main/kof/B.kf']);
  writeInto(root, 'src/main/kof/A.kf', 'Int a() { return 3 }\n');

  assert.deepEqual(requestedScope(root, 'mine'), ['src/main/kof/A.kf']);
});

test('with nothing recorded, the Stop scope falls back to every change in the worktree', () => {
  const root = committed({ 'README.md': '# probe\n' });
  writeInto(root, 'src/main/kof/C.kf', 'Int c() { return 1 }\n');

  assert.deepEqual(requestedScope(root, 'empty'), ['src/main/kof/C.kf']);
});

test("another session's ledger does not change this session's scope", () => {
  const root = committed({ 'src/main/kof/A.kf': 'Int a() { return 1 }\n', 'src/main/kof/B.kf': 'Int b() { return 2 }\n' });
  record(root, 'session-a', ['src/main/kof/A.kf']);
  record(root, 'session-b', ['src/main/kof/B.kf']);
  writeInto(root, 'src/main/kof/A.kf', 'Int a() { return 3 }\n');
  writeInto(root, 'src/main/kof/B.kf', 'Int b() { return 4 }\n');

  assert.deepEqual(requestedScope(root, 'session-b'), ['src/main/kof/B.kf']);
});

function aRecordingStep(root, name, exitCode, seconds = 0) {
  const log = path.join(root, 'calls.log');
  const script = `require('node:fs').appendFileSync(${JSON.stringify(log)}, ${JSON.stringify(`${name}\n`)}); setTimeout(() => process.exit(${exitCode}), ${seconds * 1000});`;
  return { name, targets: (files) => files, program: process.execPath, args: () => ['-e', script] };
}

function calls(root) {
  try {
    return readFileSync(path.join(root, 'calls.log'), 'utf8').split('\n').filter(Boolean);
  } catch {
    return [];
  }
}

function recordingTiers(root, failing = '') {
  const step = (name) => aRecordingStep(root, name, name === failing ? 1 : 0);
  return { cheap: [step('cheap')], types: [step('types:jvm'), step('types:js')], tests: [step('tests:jvm'), step('tests:js')], mutation: [step('mutation')] };
}

function changedKof() {
  const root = committed({ 'src/main/kof/A.kf': 'Int a() { return 1 }\n' });
  writeInto(root, 'src/main/kof/A.kf', 'Int a() { return 2 }\n');
  return root;
}

test('a cheap failure stops the Stop before the types and the tests', () => {
  const root = changedKof();

  const verdict = verdictFor(root, ['src/main/kof/A.kf'], recordingTiers(root, 'cheap'));

  assert.equal(verdict.passed, false);
  assert.deepEqual(calls(root), ['cheap']);
});

test('a type failure stops the Stop before the tests', () => {
  const root = changedKof();

  const verdict = verdictFor(root, ['src/main/kof/A.kf'], recordingTiers(root, 'types:js'));

  assert.equal(verdict.passed, false);
  assert.deepEqual(calls(root), ['cheap', 'types:jvm', 'types:js']);
  assert.match(verdict.report, /STOP SENSORS: cheap PASS · types:jvm PASS · types:js FAIL · tests:jvm NOT RUN · tests:js NOT RUN/);
});

test('when everything passes the Stop runs cheap, types, tests and then mutation, in that order', () => {
  const root = changedKof();

  const verdict = verdictFor(root, ['src/main/kof/A.kf'], recordingTiers(root));

  assert.equal(verdict.passed, true);
  assert.deepEqual(calls(root), ['cheap', 'types:jvm', 'types:js', 'tests:jvm', 'tests:js', 'mutation']);
});

test('red tests keep mutation from running', () => {
  const root = changedKof();

  const verdict = verdictFor(root, ['src/main/kof/A.kf'], recordingTiers(root, 'tests:js'));

  assert.equal(verdict.passed, false);
  assert.ok(!calls(root).includes('mutation'));
  assert.match(verdict.report, /tests:js FAIL · mutation NOT RUN/);
});

const stubKofMut = `#!/usr/bin/env node
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const argument = (name) => process.argv[process.argv.indexOf(name) + 1];
const files = JSON.parse(readFileSync(argument('--files'), 'utf8'));
appendFileSync(path.join(process.cwd(), 'calls.log'), \`kof-mut \${JSON.stringify(files)}\\n\`);
writeFileSync(path.join(process.cwd(), 'received-config.json'), readFileSync(argument('--config'), 'utf8'));
const dir = path.join(argument('--report-dir'), 'stub', argument('--run-id'));
const file = path.join(dir, 'report.json');
const report = {
  runId: argument('--run-id'),
  scope: [...new Set(files)].sort(),
  status: 'complete',
  limitations: [],
  discardedCandidates: [],
  mutants: [],
  ...JSON.parse(process.env.KOF_MUT_REPORT ?? '{}'),
};
if (process.env.KOF_MUT_SCHEMATA) process.stdout.write(\`mutantSchemata=\${process.env.KOF_MUT_SCHEMATA}\\n\`);
process.stdout.write(\`reportPath=\${JSON.stringify(file)}\\n\`);
setTimeout(() => {
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, JSON.stringify(report));
  process.stdout.write('src/main/kof/A.kf: 2 mutants\\n');
  process.exitCode = Number(process.env.KOF_MUT_EXIT ?? 0);
}, Number(process.env.KOF_MUT_SLEEP_MS ?? 0));
`;

function withStubKofMut(root) {
  writeInto(root, 'stub-bin/kof-mut', stubKofMut);
  chmodSync(path.join(root, 'stub-bin', 'kof-mut'), 0o755);
  return `${path.join(root, 'stub-bin')}${path.delimiter}${process.env.PATH}`;
}

function withEnvironment(variables, action) {
  const saved = Object.fromEntries(Object.keys(variables).map((name) => [name, process.env[name]]));
  Object.assign(process.env, variables);
  try {
    return action();
  } finally {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
}

function aMutableProject(files) {
  return committed({ 'kof-mut.json': '{}\n', 'src/test/kof/ATest.kf': 'test "a" {\n    assert(true)\n}\n', ...files });
}

function mutatedVerdict(root, scope, kofMut = {}) {
  const tiers = { ...recordingTiers(root), mutation: stopTiers.mutation };
  return withEnvironment({ PATH: withStubKofMut(root), ...kofMut }, () => verdictFor(root, scope, tiers));
}

const kofMutCalls = (root) => calls(root).filter((call) => call.startsWith('kof-mut ')).map((call) => JSON.parse(call.slice('kof-mut '.length)));

test('only the production Kof files of the scope are mutated', () => {
  const root = aMutableProject({ 'src/main/kof/A.kf': 'Int a() { return 1 }\n' });

  const verdict = mutatedVerdict(root, ['src/main/kof/A.kf', 'src/test/kof/ATest.kf']);

  assert.deepEqual(kofMutCalls(root), [['src/main/kof/A.kf']]);
  assert.match(verdict.report, /mutation PASS/);
  assert.equal(verdict.passed, true);
});

test('a change to tests alone does not mutate the unchanged production', () => {
  const root = aMutableProject({ 'src/main/kof/A.kf': 'Int a() { return 1 }\n' });

  const verdict = mutatedVerdict(root, ['src/test/kof/ATest.kf']);

  assert.deepEqual(kofMutCalls(root), []);
  assert.match(verdict.report, /mutation SKIP/);
});

function productionFiles(count) {
  return Object.fromEntries(Array.from({ length: count }, (_, i) => [`src/main/kof/P${String(i).padStart(2, '0')}.kf`, `Int p${i}() { return ${i} }\n`]));
}

test('more than 25 production files fail mutation as too large without running KofMut', () => {
  const files = productionFiles(26);
  const root = aMutableProject(files);

  const verdict = mutatedVerdict(root, Object.keys(files));

  assert.deepEqual(kofMutCalls(root), []);
  assert.deepEqual(verdict.findings, [{ rule: 'scope-too-large', where: 'mutation' }]);
  assert.equal(verdict.passed, false);
});

test('exactly 25 production files are still mutated', () => {
  const files = productionFiles(25);
  const root = aMutableProject(files);

  const verdict = mutatedVerdict(root, Object.keys(files));

  assert.equal(kofMutCalls(root)[0].length, 25);
  assert.equal(verdict.passed, true, verdict.report);
});

test('the Stop gives KofMut an 85 s budget and a 30 s command timeout in a copy of kof-mut.json', () => {
  const root = aMutableProject({
    'kof-mut.json': JSON.stringify({ commandTimeoutMs: 120000, budgetMs: 0 }),
    'src/main/kof/A.kf': 'Int a() { return 1 }\n',
  });

  mutatedVerdict(root, ['src/main/kof/A.kf']);

  assert.deepEqual(JSON.parse(readFileSync(path.join(root, 'received-config.json'), 'utf8')), { commandTimeoutMs: 30000, budgetMs: 85000 });
});

const aMutant = (status, line, column, original, replacement) => ({ file: 'src/main/kof/A.kf', operator: 'boundary', original, replacement, location: { line, column }, status });

test('a surviving mutant hands the turn back at its location with the replacement that survived', () => {
  const root = aMutableProject({ 'src/main/kof/A.kf': 'Int a() { return 1 }\n' });
  const report = { status: 'complete', mutants: [aMutant('Survived', 12, 9, '<', '<='), aMutant('Killed', 14, 5, '>', '>=')] };

  const verdict = mutatedVerdict(root, ['src/main/kof/A.kf'], { KOF_MUT_EXIT: '1', KOF_MUT_REPORT: JSON.stringify(report) });
  const answer = stopAnswer(root, { session_id: 'survivor', stop_hook_active: false }, verdict);

  assert.deepEqual(verdict.findings, [{ rule: 'mutant-survived', where: 'src/main/kof/A.kf:12:9 < → <=' }]);
  assert.match(verdict.report, /^src\/main\/kof\/A\.kf:12:9 ERROR mutant-survived\n {2}boundary: < → <=$/m);
  assert.match(verdict.report, /mutation FAIL/);
  assert.equal(answer.decision, 'block');
});

test('a different mutant that survives at the same location hands the turn back again', () => {
  const root = aMutableProject({ 'src/main/kof/A.kf': 'Bool belowTwo(Int value) {\n    return value < 2\n}\n' });
  const survivorOf = (original, replacement) => ({ KOF_MUT_EXIT: '1', KOF_MUT_REPORT: JSON.stringify({ status: 'complete', mutants: [aMutant('Survived', 4, 18, original, replacement)] }) });
  stopAnswer(root, { session_id: 'moved', stop_hook_active: false }, mutatedVerdict(root, ['src/main/kof/A.kf'], survivorOf('<', '<=')));
  writeInto(root, 'src/main/kof/A.kf', 'Bool belowTwo(Int value) {\n    return value <= 1\n}\n');

  const answer = stopAnswer(root, { session_id: 'moved', stop_hook_active: true }, mutatedVerdict(root, ['src/main/kof/A.kf'], survivorOf('<=', '<')));

  assert.equal(answer.decision, 'block', answer.systemMessage);
  assert.match(answer.reason, /src\/main\/kof\/A\.kf:4:18 ERROR mutant-survived\n {2}boundary: <= → <$/m);
});

test('a mutation run with no usable result is unavailable and never passes', () => {
  const survivorReport = JSON.stringify({ status: 'complete', mutants: [aMutant('Survived', 12, 9, '<', '<=')] });
  const unusable = {
    failed: { KOF_MUT_EXIT: '2' },
    foreign: { KOF_MUT_EXIT: '1', KOF_MUT_REPORT: JSON.stringify({ ...JSON.parse(survivorReport), runId: '6f1c2a54-0b8e-4c1e-9d3a-2b7e5f4a9c10' }) },
  };

  for (const [name, kofMut] of Object.entries(unusable)) {
    const root = aMutableProject({ 'src/main/kof/A.kf': 'Int a() { return 1 }\n' });

    const verdict = mutatedVerdict(root, ['src/main/kof/A.kf'], kofMut);

    assert.deepEqual(verdict.findings, [{ rule: 'mutation-unavailable', where: 'kof-mut' }], name);
    assert.equal(verdict.passed, false, name);
    assert.match(verdict.report, /KofMut's output is kept in \.agent\/tmp\/kof-mut-runs\//, name);
    assert.equal(existsSync(path.join(root, '.agent', 'tmp', 'kof-mut-runs')), true, name);
  }
});

test('a kof-mut that cannot start is unavailable and does not point at output it never wrote', () => {
  const root = aMutableProject({ 'src/main/kof/A.kf': 'Int a() { return 1 }\n' });
  writeInto(root, 'empty-bin/.keep', '');
  const tiers = { ...recordingTiers(root), mutation: stopTiers.mutation };

  const verdict = withEnvironment({ PATH: path.join(root, 'empty-bin') }, () => verdictFor(root, ['src/main/kof/A.kf'], tiers));

  assert.deepEqual(verdict.findings, [{ rule: 'mutation-unavailable', where: 'kof-mut' }]);
  assert.equal(verdict.passed, false);
  assert.match(verdict.report, /kof-mut did not run: ENOENT/);
  assert.match(verdict.report, /command -v kof-mut/);
  assert.doesNotMatch(verdict.report, /kof-mut-runs/);
});

test('a budget that runs out shows the survivors already known and how many mutants stayed pending', () => {
  const root = aMutableProject({ 'src/main/kof/A.kf': 'Int a() { return 1 }\n' });
  const pending = Array.from({ length: 4 }, (_, i) => aMutant('Pending', 20 + i, 5, '+', '-'));
  const report = { status: 'incomplete', durationMs: 85_000, limitations: ['budget exhausted'], counts: { pending: 4 }, mutants: [aMutant('Survived', 12, 9, '<', '<='), ...pending] };

  const verdict = mutatedVerdict(root, ['src/main/kof/A.kf'], { KOF_MUT_EXIT: '3', KOF_MUT_REPORT: JSON.stringify(report) });

  assert.deepEqual(verdict.findings, [{ rule: 'mutant-survived', where: 'src/main/kof/A.kf:12:9 < → <=' }, { rule: 'scope-too-large', where: 'mutation' }]);
  assert.match(verdict.report, /within the 90 s the Stop gives it/);
  assert.match(verdict.report, /4 mutants were still pending/);
  assert.equal(verdict.passed, false);
});

test('a run stopped by the outer limit says no report was produced and never reads an older one', () => {
  const root = aMutableProject({ 'src/main/kof/A.kf': 'Int a() { return 1 }\n' });
  const older = { runId: 'older-run', scope: ['src/main/kof/A.kf'], status: 'complete', limitations: [], discardedCandidates: [], mutants: [aMutant('Survived', 3, 3, '<', '<=')] };
  writeInto(root, '.agent/tmp/kof-mut-reports/stub/older-run/report.json', JSON.stringify(older));

  const verdict = mutatedVerdict(root, ['src/main/kof/A.kf'], { KOF_MUT_SLEEP_MS: '5000', KOF_MUT_EXIT: '1', SIFUTURE_MUTATION_TIMEOUT_MS: '1000' });

  assert.deepEqual(verdict.findings, [{ rule: 'scope-too-large', where: 'mutation' }]);
  assert.match(verdict.report, /stopped before it published a report for this run/);
  assert.equal(verdict.passed, false);
});

test('an inconclusive mutation hands the turn back once and then only reports', () => {
  const files = productionFiles(26);
  const root = aMutableProject(files);
  const verdict = mutatedVerdict(root, Object.keys(files));

  const first = stopAnswer(root, { session_id: 'too-large', stop_hook_active: false }, verdict);
  const second = stopAnswer(root, { session_id: 'too-large', stop_hook_active: false }, verdict);

  assert.equal(first.decision, 'block');
  assert.equal(second.decision, undefined);
  assert.match(second.systemMessage, /scope-too-large/);
});

test('a scope with no applicable mutant skips mutation and says why', () => {
  const root = aMutableProject({ 'src/main/kof/A.kf': 'Int a() { return 1 }\n' });

  const verdict = mutatedVerdict(root, ['src/main/kof/A.kf'], { KOF_MUT_EXIT: '3', KOF_MUT_REPORT: JSON.stringify({ status: 'no_mutants' }) });

  assert.match(verdict.report, /mutation SKIP/);
  assert.match(verdict.report, /KofMut no_mutants: no applicable mutants/);
  assert.equal(verdict.passed, true);
});

const limitedBySyntax = { status: 'incomplete', limitations: ['src/main/kof/A.kf: Unsupported AST node: dev.kof.compiler.SpawnStmt'], baseline: { status: 'passed' } };

test('syntax KofMut does not traverse lets the turn end and the user sees the limitation', () => {
  const outcomes = { PASS: [aMutant('Killed', 14, 5, '>', '>=')], SKIP: [] };

  for (const [state, mutants] of Object.entries(outcomes)) {
    const root = aMutableProject({ 'src/main/kof/A.kf': 'Int a() { return 1 }\n' });

    const verdict = mutatedVerdict(root, ['src/main/kof/A.kf'], { KOF_MUT_EXIT: '3', KOF_MUT_REPORT: JSON.stringify({ ...limitedBySyntax, mutants }) });
    const answer = stopAnswer(root, { session_id: 'limited', stop_hook_active: false }, verdict);

    assert.equal(verdict.passed, true, state);
    assert.equal(answer.decision, undefined, state);
    assert.match(answer.systemMessage, new RegExp(`mutation ${state}`), state);
    assert.match(answer.systemMessage, /limited: src\/main\/kof\/A\.kf: Unsupported AST node: dev\.kof\.compiler\.SpawnStmt/, state);
  }
});

test('a survivor beside syntax KofMut does not traverse hands the turn back as a survivor', () => {
  const root = aMutableProject({ 'src/main/kof/A.kf': 'Int a() { return 1 }\n' });
  const report = { ...limitedBySyntax, mutants: [aMutant('Killed', 14, 5, '>', '>='), aMutant('Survived', 12, 9, '<', '<=')] };

  const verdict = mutatedVerdict(root, ['src/main/kof/A.kf'], { KOF_MUT_EXIT: '3', KOF_MUT_REPORT: JSON.stringify(report) });

  assert.deepEqual(verdict.findings, [{ rule: 'mutant-survived', where: 'src/main/kof/A.kf:12:9 < → <=' }]);
  assert.match(verdict.report, /^src\/main\/kof\/A\.kf:12:9 ERROR mutant-survived\n {2}boundary: < → <=$/m);
  assert.equal(verdict.passed, false);
});

test('mutant schemata turned off lets the turn end and the user sees the reason', () => {
  const root = aMutableProject({ 'src/main/kof/A.kf': 'Int a() { return 1 }\n' });

  const verdict = mutatedVerdict(root, ['src/main/kof/A.kf'], { KOF_MUT_SCHEMATA: 'disabled: compilation failed' });
  const answer = stopAnswer(root, { session_id: 'schemata', stop_hook_active: false }, verdict);

  assert.match(answer.systemMessage, /mutation PASS/);
  assert.match(answer.systemMessage, /^mutantSchemata=disabled: compilation failed$/m);
  assert.equal(verdict.passed, true);
  assert.equal(answer.decision, undefined);
});

test('files left out of mutant schemata let the turn end and the user sees their names', () => {
  const root = aMutableProject({ 'src/main/kof/A.kf': 'Int a() { return 1 }\n' });

  const verdict = mutatedVerdict(root, ['src/main/kof/A.kf'], { KOF_MUT_SCHEMATA: 'partial (excluded 1 file: src/main/kof/A.kf)' });
  const answer = stopAnswer(root, { session_id: 'partial-schemata', stop_hook_active: false }, verdict);

  assert.match(answer.systemMessage, /mutation PASS/);
  assert.match(answer.systemMessage, /^mutantSchemata=partial \(excluded 1 file: src\/main\/kof\/A\.kf\)$/m);
  assert.equal(verdict.passed, true);
  assert.equal(answer.decision, undefined);
});

test('mutant schemata turned off adds no finding to a survivor and still shows the reason', () => {
  const root = aMutableProject({ 'src/main/kof/A.kf': 'Int a() { return 1 }\n' });
  const report = { status: 'complete', mutants: [aMutant('Survived', 12, 9, '<', '<=')] };

  const verdict = mutatedVerdict(root, ['src/main/kof/A.kf'], { KOF_MUT_EXIT: '1', KOF_MUT_REPORT: JSON.stringify(report), KOF_MUT_SCHEMATA: 'disabled: compilation failed' });

  assert.match(verdict.report, /^mutantSchemata=disabled: compilation failed$/m);
  assert.deepEqual(verdict.findings, [{ rule: 'mutant-survived', where: 'src/main/kof/A.kf:12:9 < → <=' }]);
  assert.equal(verdict.passed, false);
});

function slowTests(root) {
  return { ...recordingTiers(root), tests: [aRecordingStep(root, 'tests:jvm', 0, 2)] };
}

test('tests that outlast the budget fail the Stop with the time they were given', () => {
  const root = changedKof();

  const verdict = verdictFor(root, ['src/main/kof/A.kf'], slowTests(root), { testBudgetMs: 1000 });

  assert.equal(verdict.passed, false);
  assert.match(verdict.report, /tests:jvm FAIL/);
  assert.match(verdict.report, /The Kof tests did not finish within 1s and were stopped\./);
});

test('the same tests within a wider budget pass', () => {
  const root = changedKof();

  const verdict = verdictFor(root, ['src/main/kof/A.kf'], slowTests(root), { testBudgetMs: 5000 });

  assert.equal(verdict.passed, true, verdict.report);
});

function aPrintingStep(name, printed) {
  return { name, targets: (files) => files, program: process.execPath, args: () => ['-e', `console.log(${JSON.stringify(printed)}); process.exit(1)`] };
}

test('a failing verdict names each finding by rule and location', () => {
  const root = changedKof();
  const tiers = { ...recordingTiers(root), cheap: [aPrintingStep('lint', 'SENSOR lint: FAIL (1 finding)\n\nsrc/main/kof/A.kf:1:1 ERROR long-function\n  `a` has 26 lines; the limit is 25.')] };

  const verdict = verdictFor(root, ['src/main/kof/A.kf'], tiers);

  assert.deepEqual(verdict.findings, [{ rule: 'long-function', where: 'src/main/kof/A.kf:1:1' }]);
});

test('a type error from the project check is a finding at its location', () => {
  const root = changedKof();
  const tiers = { ...recordingTiers(root), types: [aPrintingStep('types:jvm', 'src/main/kof/A.kf:2:9: ERROR TYPE001: cannot assign String to Int')] };

  const verdict = verdictFor(root, ['src/main/kof/A.kf'], tiers);

  assert.deepEqual(verdict.findings, [{ rule: 'TYPE001', where: 'src/main/kof/A.kf:2:9' }]);
});

const undefinedInTest = (entry) => [
  `FAIL /home/probe/kof-sifuture/src/test/kof/KofTestsEntry${entry}.kf`,
  "src/test/kof/sifuture/game/LunaProbeJourney.kf:4:25: error: Undefined function: 'isBelowTwo' [SEM015]",
  "src/test/kof/sifuture/game/LunaProbeJourney.kf:5:26: error: Undefined function: 'isBelowTwo' [SEM015]",
  '0 passed, 1 failed',
  `time: 460ms total, slowest /home/probe/kof-sifuture/src/test/kof/KofTestsEntry${entry}.kf (460ms)`,
].join('\n');

test('a compile error inside a Kof test file is a finding at its location', () => {
  const root = changedKof();
  const tiers = { ...recordingTiers(root), tests: [aPrintingStep('tests:jvm', undefinedInTest('cb668cc0f44e'))] };

  const verdict = verdictFor(root, ['src/main/kof/A.kf'], tiers);

  assert.deepEqual(verdict.findings, [
    { rule: 'SEM015', where: 'src/test/kof/sifuture/game/LunaProbeJourney.kf:4:25' },
    { rule: 'SEM015', where: 'src/test/kof/sifuture/game/LunaProbeJourney.kf:5:26' },
  ]);
});

test('the same compile error inside a Kof test on both targets is one finding', () => {
  const root = changedKof();
  const tiers = { ...recordingTiers(root), tests: [aPrintingStep('tests:jvm', undefinedInTest('cb668cc0f44e')), aPrintingStep('tests:js', undefinedInTest('1c8942175668'))] };

  const verdict = verdictFor(root, ['src/main/kof/A.kf'], tiers);

  assert.deepEqual(verdict.findings, [
    { rule: 'SEM015', where: 'src/test/kof/sifuture/game/LunaProbeJourney.kf:4:25' },
    { rule: 'SEM015', where: 'src/test/kof/sifuture/game/LunaProbeJourney.kf:5:26' },
  ]);
});

test('an unrecognized test failure keeps its fingerprint when only the generated entry name changes', () => {
  const crashIn = (entry) => `FAIL /home/probe/kof-sifuture/src/test/kof/KofTestsEntry${entry}.kf\nthe runner crashed before any test ran`;
  const verdictOn = (entry) => {
    const root = changedKof();
    return verdictFor(root, ['src/main/kof/A.kf'], { ...recordingTiers(root), tests: [aPrintingStep('tests:jvm', crashIn(entry))] });
  };

  const first = verdictOn('cb668cc0f44e');
  const second = verdictOn('1c894217566a');

  assert.equal(fingerprint(second.findings), fingerprint(first.findings));
});

const failingOn = (where) => ({ passed: false, outcome: 'fail', report: `STOP SENSORS: lint FAIL\n\n${where} ERROR long-function`, findings: [{ rule: 'long-function', where }] });

test('the Stop pushes back once per set of findings and at most three times per session', () => {
  const root = committed({ 'README.md': '# probe\n' });
  const sequence = ['a.kf:1:1', 'a.kf:1:1', 'b.kf:1:1', 'c.kf:1:1', 'd.kf:1:1'].map(failingOn);

  const answers = sequence.map((verdict) => stopAnswer(root, { session_id: 'loop', stop_hook_active: false }, verdict));

  assert.deepEqual(answers.map((answer) => answer.decision ?? 'reported'), ['block', 'reported', 'block', 'block', 'reported']);
  assert.match(answers[4].systemMessage, /still have findings/);
  assert.match(answers[4].systemMessage, /d\.kf:1:1 ERROR long-function/);
});

const failingWith = (rule, where) => ({ passed: false, outcome: 'fail', report: `STOP SENSORS: tests:jvm FAIL\n\n${where} ERROR ${rule}`, findings: [{ rule, where }] });
const brokenTest = failingWith('SEM015', 'src/test/kof/sifuture/game/LunaProbeJourney.kf:4:25');

test('a new finding right after a push back hands the turn back again', () => {
  const root = committed({ 'README.md': '# probe\n' });
  stopAnswer(root, { session_id: 'active', stop_hook_active: false }, failingWith('mutant-survived', 'src/main/kof/A.kf:3:43'));

  const answer = stopAnswer(root, { session_id: 'active', stop_hook_active: true }, brokenTest);

  assert.equal(answer.decision, 'block', answer.systemMessage);
  assert.match(answer.reason, /src\/test\/kof\/sifuture\/game\/LunaProbeJourney\.kf:4:25 ERROR SEM015/);
});

test('the same finding after a push back that was already continuing is only reported', () => {
  const root = committed({ 'README.md': '# probe\n' });
  stopAnswer(root, { session_id: 'repeated', stop_hook_active: false }, failingWith('mutant-survived', 'src/main/kof/A.kf:3:43'));
  stopAnswer(root, { session_id: 'repeated', stop_hook_active: true }, brokenTest);

  const answer = stopAnswer(root, { session_id: 'repeated', stop_hook_active: true }, brokenTest);

  assert.equal(answer.decision, undefined);
  assert.match(answer.systemMessage, /still have findings/);
  assert.match(answer.systemMessage, /LunaProbeJourney\.kf:4:25 ERROR SEM015/);
});

test('a fourth new finding in a session that continues after push backs is only reported', () => {
  const root = committed({ 'README.md': '# probe\n' });
  ['a.kf:1:1', 'b.kf:1:1', 'c.kf:1:1'].forEach((where, i) => stopAnswer(root, { session_id: 'capped', stop_hook_active: i > 0 }, failingOn(where)));

  const answer = stopAnswer(root, { session_id: 'capped', stop_hook_active: true }, failingOn('d.kf:1:1'));

  assert.equal(answer.decision, undefined);
  assert.match(answer.systemMessage, /still have findings/);
  assert.match(answer.systemMessage, /d\.kf:1:1 ERROR long-function/);
});

test('a passing Stop lets the turn end and says what it checked', () => {
  const root = committed({ 'README.md': '# probe\n' });
  const passing = { passed: true, outcome: 'pass', report: 'STOP SENSORS: lint PASS · types:jvm PASS', findings: [] };

  const answer = stopAnswer(root, { session_id: 'green' }, passing);

  assert.deepEqual(answer, { continue: true, systemMessage: 'STOP SENSORS: lint PASS · types:jvm PASS' });
});

function changedKofWithIgnoredCalls() {
  const root = committed({ '.gitignore': 'calls.log\n', 'src/main/kof/A.kf': 'Int a() { return 1 }\n' });
  writeInto(root, 'src/main/kof/A.kf', 'Int a() { return 2 }\n');
  return root;
}

function stopOnce(root, session, tiers = recordingTiers(root)) {
  const scope = ['src/main/kof/A.kf'];
  return keptOrRun(root, session, scope, () => verdictFor(root, scope, tiers));
}

test('a second Stop with nothing changed reuses the passing verdict without running a sensor', () => {
  const root = changedKofWithIgnoredCalls();
  const first = stopOnce(root, 'unchanged');
  const ran = calls(root);

  const second = stopOnce(root, 'unchanged');

  assert.deepEqual(calls(root), ran);
  assert.equal(second.reused, true);
  assert.equal(second.verdict.passed, true);
  assert.ok(second.verdict.report.startsWith(first.verdict.report.trim()), second.verdict.report);
  assert.match(second.verdict.report, /Reused the passing verdict of \d{4}-\d\d-\d\dT[\d:.]+Z/);
});

function rerunsAfter(change, { session = 'changing', tiers } = {}) {
  const root = changedKofWithIgnoredCalls();
  stopOnce(root, 'changing', tiers?.(root));
  change(root);
  const ran = calls(root).length;

  const again = stopOnce(root, session, tiers?.(root));

  return { root, again, newCalls: calls(root).slice(ran) };
}

const everyTier = ['cheap', 'types:jvm', 'types:js', 'tests:jvm', 'tests:js', 'mutation'];

test('a write under .sensors/, such as a recorded design review, still reuses the verdict', () => {
  const { again, newCalls } = rerunsAfter((root) => writeInto(root, '.sensors/design/changing.md', 'SENSOR design: PASS (0 findings)\n'));

  assert.deepEqual(newCalls, []);
  assert.equal(again.reused, true);
});

test('a change to the content of a scope file runs every tier again', () => {
  const { again, newCalls } = rerunsAfter((root) => writeInto(root, 'src/main/kof/A.kf', 'Int a() { return 3 }\n'));

  assert.deepEqual(newCalls, everyTier);
  assert.equal(again.reused, false);
});

test('a change to a dirty file outside the scope runs again, because types and tests read the whole project', () => {
  const { newCalls } = rerunsAfter((root) => writeInto(root, 'src/main/kof/B.kf', 'Int b() { return 2 }\n'));

  assert.deepEqual(newCalls, everyTier);
});

test('a commit that moves HEAD runs again', () => {
  const { newCalls } = rerunsAfter((root) => git(root, 'commit', '-q', '--allow-empty', '-m', 'moved'));

  assert.deepEqual(newCalls, everyTier);
});

test('a failing verdict is never reused, even when nothing changed', () => {
  const { again, newCalls } = rerunsAfter(() => {}, { tiers: (root) => recordingTiers(root, 'tests:js') });

  assert.deepEqual(newCalls, ['cheap', 'types:jvm', 'types:js', 'tests:jvm', 'tests:js']);
  assert.equal(again.verdict.passed, false);
});

test("another session does not reuse this session's verdict", () => {
  const { again, newCalls } = rerunsAfter(() => {}, { session: 'other' });

  assert.deepEqual(newCalls, everyTier);
  assert.equal(again.reused, false);
});

const STOP = 'scripts/stop-sensor.mjs';

test('the Stop hook lets a session that changed nothing finish, says it skipped, and leaves its liveness mark', () => {
  const root = committed({ 'README.md': '# probe\n' });
  const before = Date.now();

  const answer = fireHook(STOP, root, { hook_event_name: 'Stop', session_id: 'idle', stop_hook_active: false });

  assert.equal(answer.code, 0, answer.err);
  assert.deepEqual(JSON.parse(answer.out), { continue: true, systemMessage: 'STOP SENSORS: SKIP (nothing changed in this session)' });
  assert.ok(lastSeen(root, 'Stop') >= before);
});

test('the Stop hook pushes back on a long function the session wrote, before any type check or test runs', () => {
  const root = committed({ 'README.md': '# probe\n' });
  const operands = Array.from({ length: 23 }, (_, i) => `        ${i + 1}${i < 22 ? ' +' : ''}\n`).join('');
  writeInto(root, 'src/main/kof/Probe.kf', `Int counted(Int a) {\n    return a +\n${operands}}\n`);
  record(root, 'writer', ['src/main/kof/Probe.kf']);

  const answer = fireHook(STOP, root, { hook_event_name: 'Stop', session_id: 'writer', stop_hook_active: false });

  const response = JSON.parse(answer.out);
  assert.equal(response.decision, 'block');
  assert.match(response.reason, /STOP SENSORS: lint FAIL · dup PASS · gitleaks PASS · types:jvm NOT RUN · types:js NOT RUN · tests:jvm NOT RUN · tests:js NOT RUN/);
  assert.match(response.reason, /src\/main\/kof\/Probe\.kf:1:1 ERROR long-function/);
});

test('the Stop hook keeps KofMut output out of its answer and hands a survivor back as one JSON object', () => {
  const root = committed({ 'README.md': '# probe\n', 'kof-mut.json': '{}\n' });
  writeInto(root, 'src/main/kof/Probe.kf', 'Int a() { return 1 }\n');
  record(root, 'mutated', ['src/main/kof/Probe.kf']);
  const report = { status: 'complete', mutants: [{ ...aMutant('Survived', 1, 20, '1', '0'), file: 'src/main/kof/Probe.kf', operator: 'literal' }] };
  const kofMut = { PATH: withStubKofMut(root), KOF_MUT_EXIT: '1', KOF_MUT_REPORT: JSON.stringify(report) };

  const answer = fireHook(STOP, root, { hook_event_name: 'Stop', session_id: 'mutated', stop_hook_active: false }, kofMut);

  assert.doesNotMatch(answer.out, /reportPath=/);
  const response = JSON.parse(answer.out);
  assert.equal(response.decision, 'block', response.systemMessage);
  assert.match(response.reason, /tests:js PASS · mutation FAIL/);
  assert.match(response.reason, /src\/main\/kof\/Probe\.kf:1:20 ERROR mutant-survived/);
});

test('SENSORS=git turns the Stop hook off and says so on stderr', () => {
  const root = committed({ 'README.md': '# probe\n' });
  writeInto(root, 'src/main/kof/Probe.kf', 'Int a() { return 1 }\n');

  const answer = fireHook(STOP, root, { hook_event_name: 'Stop', session_id: 'off' }, { SENSORS: 'git' });

  assert.equal(answer.code, 0);
  assert.equal(answer.out, '');
  assert.match(answer.err, /SENSORS=git/);
});

test('a session id that is not a safe file name stays inside the ledger and is not confused with another', () => {
  const root = committed({ 'README.md': '# probe\n' });

  record(root, '../../escaped', ['a.kf']);
  record(root, '/absolute/other', ['b.kf']);

  assert.equal(readdirSync(path.join(root, '.sensors', 'ledger')).length, 2);
  assert.deepEqual(readdirSync(root).sort(), ['.git', '.sensors', 'README.md']);
  assert.deepEqual(changedThisSession(root, '../../escaped'), ['a.kf']);
  assert.deepEqual(changedThisSession(root, '/absolute/other'), ['b.kf']);
});

test('the type tier runs the normal project check for each target, without an entry of its own', () => {
  const root = committed({ 'src/main/kof/sifuture/probe/Probe.kf': 'package sifuture.probe\n' });
  const changed = ['src/main/kof/sifuture/probe/Probe.kf', 'src/test/kof/sifuture/probe/ProbeJourney.kf'];

  const commands = stopTiers.types.map((step) => [step.name, step.program, ...step.args(changed, root).slice(1)]);

  assert.deepEqual(commands, [
    ['types:jvm', process.execPath, 'check', '--target', 'jvm'],
    ['types:js', process.execPath, 'check', '--target', 'js'],
  ]);
  assert.ok(stopTiers.types.every((step) => step.args(changed, root)[0].endsWith(path.join('scripts', 'kof-project.ts'))));
  assert.equal(existsSync(path.join(root, '.sensors', 'ledger', 'types-entry.kf')), false);
});

test('a type error reported by file name alone is shown at the changed file it belongs to', () => {
  const root = changedKof();
  const tiers = { ...recordingTiers(root), types: [aPrintingStep('types:jvm', "Probe.kf:4:5: ERROR SEM021: type mismatch: cannot assign String to 'x: Int'")] };

  const verdict = verdictFor(root, ['src/main/kof/sifuture/probe/Probe.kf', 'src/main/kof/A.kf'], tiers);

  assert.match(verdict.report, /^src\/main\/kof\/sifuture\/probe\/Probe\.kf:4:5: ERROR SEM021/m);
  assert.deepEqual(verdict.findings, [{ rule: 'SEM021', where: 'src/main/kof/sifuture/probe/Probe.kf:4:5' }]);
});

test('the Stop hook keeps each verdict and answer in the session log, so a run that shows no message can still be read', () => {
  const root = committed({ 'README.md': '# probe\n' });

  fireHook(STOP, root, { hook_event_name: 'Stop', session_id: 'logged', stop_hook_active: false });

  const log = readFileSync(path.join(root, '.sensors', 'ledger', 'logged.stop.log'), 'utf8');
  assert.match(log, /^\d{4}-\d\d-\d\dT[\d:.]+Z stop_hook_active=false answer=continue verdict=ran took=\d+\.\d+s\nSTOP SENSORS: SKIP \(nothing changed in this session\)\n/);
});

const suiteOutput = [
  'SUITE /tmp/x/src/test/kof/KofTestsEntry6df6f38122a1.kf (3 tests)',
  ...Array.from({ length: 300 }, (_, i) => `PASS passing case number ${i}`),
  'FAIL probe total sums the operands: assertion failed',
  '1 failed of 301 tests',
].join('\n');

test('a failing Kof test is named in the report and the passing ones are left out', () => {
  const root = changedKof();
  const tiers = { ...recordingTiers(root), tests: [aPrintingStep('tests:jvm', suiteOutput)] };

  const verdict = verdictFor(root, ['src/main/kof/A.kf'], tiers);

  assert.match(verdict.report, /FAIL probe total sums the operands: assertion failed/);
  assert.match(verdict.report, /300 passing tests left out/);
  assert.doesNotMatch(verdict.report, /PASS passing case/);
  assert.ok(verdict.report.length < 2000, `report is ${verdict.report.length} characters`);
});

test('the same failing test on both targets is one finding named after the test', () => {
  const root = changedKof();
  const tiers = { ...recordingTiers(root), tests: [aPrintingStep('tests:jvm', suiteOutput), aPrintingStep('tests:js', suiteOutput.replace('6df6f38122a1', '5ce038e89fb5'))] };

  const verdict = verdictFor(root, ['src/main/kof/A.kf'], tiers);

  assert.deepEqual(verdict.findings, [{ rule: 'failing-test', where: 'probe total sums the operands' }]);
});

const green = { passed: true, outcome: 'pass', report: 'STOP SENSORS: lint PASS · types:jvm PASS', findings: [] };

function withSource(...names) {
  return committed(Object.fromEntries(['README.md', ...names].map((name) => [name, name.endsWith('.md') ? '# probe\n' : 'Int a() { return 1 }\n'])));
}

function designCommand(script, root, input = '', ...args) {
  return fireHookText(`scripts/${script}`, root, input, args);
}

test('green sensors with source nobody reviewed hand the turn back for a design review', () => {
  const root = withSource('src/main/kof/A.kf');

  const answer = stopAnswer(root, { session_id: 'design', stop_hook_active: false }, green, ['src/main/kof/A.kf']);

  assert.equal(answer.decision, 'block');
  assert.match(answer.reason, /^SENSOR design: DUE/);
  assert.match(answer.reason, /^ {2}src\/main\/kof\/A\.kf$/m);
  assert.match(answer.reason, /npm run design:scope/);
  assert.match(answer.reason, /npm run design:review -- -/);
  assert.match(answer.reason, /\.agents\/skills\/design-sensor\/SKILL\.md/);
  assert.match(answer.reason, /"The shape the recorder takes"/);
  assert.doesNotMatch(answer.reason, /"findings"/);
  assert.match(answer.reason, /\n\nSTOP SENSORS: lint PASS · types:jvm PASS$/);
  const brief = designCommand('design-brief.mjs', root);
  assert.match(brief.out, /DESIGN REVIEW · session design\nAsked for at /);
  assert.match(brief.out, /^ {2}src\/main\/kof\/A\.kf$/m);
});

test('the design review is asked for even in a Stop that continues after a push back', () => {
  const root = withSource('src/main/kof/A.kf');

  const answer = stopAnswer(root, { session_id: 'recursing', stop_hook_active: true }, green, ['src/main/kof/A.kf']);

  assert.equal(answer.decision, 'block');
  assert.match(answer.reason, /^SENSOR design: DUE/);
});

test('a sensor push back stays as it was and does not ask for a design review', () => {
  const root = withSource('src/main/kof/A.kf');

  const answer = stopAnswer(root, { session_id: 'red', stop_hook_active: false }, failingOn('src/main/kof/A.kf:1:1'), ['src/main/kof/A.kf']);

  assert.equal(answer.decision, 'block');
  assert.doesNotMatch(answer.reason, /SENSOR design/);
  assert.match(designCommand('design-brief.mjs', root).out, /Not asked for by a hook/);
});

test('sensor findings the Stop only reports do not turn into a design review', () => {
  const root = withSource('src/main/kof/A.kf');
  const session = { session_id: 'released', stop_hook_active: true };
  stopAnswer(root, session, failingOn('src/main/kof/A.kf:1:1'), ['src/main/kof/A.kf']);

  const answer = stopAnswer(root, session, failingOn('src/main/kof/A.kf:1:1'), ['src/main/kof/A.kf']);

  assert.equal(answer.decision, undefined);
  assert.match(answer.systemMessage, /still have findings/);
  assert.doesNotMatch(answer.systemMessage, /SENSOR design/);
});

function reviewed(root, files, findings = []) {
  return designCommand('design-review.mjs', root, JSON.stringify({ files, findings }), '-');
}

test('a recorded review that covers the source lets the turn end and says it was reviewed', () => {
  const root = withSource('src/main/kof/A.kf');
  const session = { session_id: 'covered', stop_hook_active: true };
  stopAnswer(root, session, green, ['src/main/kof/A.kf']);
  reviewed(root, ['src/main/kof/A.kf']);

  const answer = stopAnswer(root, session, green, ['src/main/kof/A.kf']);

  assert.equal(answer.continue, true);
  assert.match(answer.systemMessage, /^STOP SENSORS: lint PASS · types:jvm PASS\n\ndesign: reviewed at \d{4}-\d\d-\d\dT[\d:.]+Z, no findings\. npm run design:report$/);
});

test('source that no recorded review covered is asked for again, alone', () => {
  const root = withSource('src/main/kof/A.kf', 'src/main/kof/B.kf');
  const session = { session_id: 'grown', stop_hook_active: false };
  stopAnswer(root, session, green, ['src/main/kof/A.kf']);
  reviewed(root, ['src/main/kof/A.kf']);

  const answer = stopAnswer(root, session, green, ['src/main/kof/A.kf', 'src/main/kof/B.kf']);

  assert.equal(answer.decision, 'block');
  assert.match(answer.reason, /^ {2}src\/main\/kof\/B\.kf$/m);
  assert.doesNotMatch(answer.reason, /^ {2}src\/main\/kof\/A\.kf$/m);
});

test('after two unanswered requests the Stop lets the turn end and says the review was not recorded', () => {
  const root = withSource('src/main/kof/A.kf');
  const session = { session_id: 'ignored', stop_hook_active: true };
  const asked = [1, 2].map(() => stopAnswer(root, session, green, ['src/main/kof/A.kf']));

  const answer = stopAnswer(root, session, green, ['src/main/kof/A.kf']);

  assert.deepEqual(asked.map((each) => each.decision), ['block', 'block']);
  assert.equal(answer.continue, true);
  assert.match(answer.systemMessage, /^STOP SENSORS: lint PASS · types:jvm PASS\n\nThe design review was asked for 2 times and not recorded/);
});

test('a recorded review lets the Stop ask again for source that appears after it', () => {
  const root = withSource('src/main/kof/A.kf', 'src/main/kof/C.kf');
  const session = { session_id: 'reset', stop_hook_active: true };
  [1, 2, 3].forEach(() => stopAnswer(root, session, green, ['src/main/kof/A.kf']));
  reviewed(root, ['src/main/kof/A.kf']);

  const answer = stopAnswer(root, session, green, ['src/main/kof/A.kf', 'src/main/kof/C.kf']);

  assert.equal(answer.decision, 'block');
  assert.match(answer.reason, /^ {2}src\/main\/kof\/C\.kf$/m);
});

test('a change to prose alone does not ask for a design review', () => {
  const root = withSource('docs/notes.md');

  const answer = stopAnswer(root, { session_id: 'prose', stop_hook_active: false }, green, ['README.md', 'docs/notes.md']);

  assert.deepEqual(answer, { continue: true, systemMessage: 'STOP SENSORS: lint PASS · types:jvm PASS' });
});

test('a refused review records nothing, so the Stop asks again', () => {
  const root = withSource('src/main/kof/A.kf');
  const session = { session_id: 'refused', stop_hook_active: false };
  stopAnswer(root, session, green, ['src/main/kof/A.kf']);
  reviewed(root, []);

  const answer = stopAnswer(root, session, green, ['src/main/kof/A.kf']);

  assert.equal(answer.decision, 'block');
  assert.match(answer.reason, /^SENSOR design: DUE/);
});

test('a review with findings satisfies the Stop, because design findings never block', () => {
  const root = withSource('src/main/kof/A.kf');
  const session = { session_id: 'found', stop_hook_active: false };
  stopAnswer(root, session, green, ['src/main/kof/A.kf']);
  const finding = { question: 5, where: 'src/main/kof/A.kf:1', what: 'The function a returns a fixed one.', why: 'Its name says nothing about the one it returns.', instead: 'Name it after the value it stands for.' };
  reviewed(root, ['src/main/kof/A.kf'], [finding]);

  const answer = stopAnswer(root, session, green, ['src/main/kof/A.kf']);

  assert.equal(answer.continue, true);
  assert.match(answer.systemMessage, /design: reviewed at [^,]+, 1 finding\. npm run design:report$/);
});

test('the Stop hook asks for the design review as one JSON object and logs the block', () => {
  const root = committed({ 'README.md': '# probe\n' });
  writeInto(root, 'scripts/probe.mjs', 'export const probe = 1;\n');

  const answer = fireHook(STOP, root, { hook_event_name: 'Stop', session_id: 'whole', stop_hook_active: true });

  assert.equal(answer.code, 0, answer.err);
  const response = JSON.parse(answer.out);
  assert.equal(response.decision, 'block', response.systemMessage);
  assert.match(response.reason, /^SENSOR design: DUE/);
  assert.match(response.reason, /^ {2}scripts\/probe\.mjs$/m);
  const log = readFileSync(path.join(root, '.sensors', 'ledger', 'whole.stop.log'), 'utf8');
  assert.match(log, /stop_hook_active=true answer=block verdict=ran took=\d+\.\d+s\n/);
});

test('after a recorded design review the Stop hook answers from the kept verdict and logs that it reused it', () => {
  const root = committed({ 'README.md': '# probe\n' });
  writeInto(root, 'scripts/probe.mjs', 'export const probe = 1;\n');
  const payload = { hook_event_name: 'Stop', session_id: 'kept', stop_hook_active: false };
  fireHook(STOP, root, payload);
  reviewed(root, ['scripts/probe.mjs']);

  const answer = fireHook(STOP, root, payload);

  const response = JSON.parse(answer.out);
  assert.equal(response.continue, true, answer.out);
  assert.match(response.systemMessage, /Reused the passing verdict of /);
  assert.match(response.systemMessage, /design: reviewed at [^,]+, no findings\./);
  const log = readFileSync(path.join(root, '.sensors', 'ledger', 'kept.stop.log'), 'utf8');
  const heads = log.split('\n').filter((line) => /^\d{4}-/.test(line));
  assert.equal(heads.length, 2, log);
  assert.match(heads[0], / stop_hook_active=false answer=block verdict=ran took=\d+\.\d+s$/);
  assert.match(heads[1], / stop_hook_active=false answer=continue verdict=reused took=\d+\.\d+s$/);
});
