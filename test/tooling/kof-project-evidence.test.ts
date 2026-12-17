import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { aFakeKof, aKofProject, aSpace, recordOf, runKofProject, twoFileSources } from './kof-project-harness.ts';

const diagnostic = { code: 'SEM011', file: 'sifuture/Answer.kf', line: 2, column: 1, length: 1, severity: 'ERROR', message: 'Undefined variable' };
const coherentRejection = { success: false, filesChecked: 1, errorCount: 1, diagnostics: [diagnostic] };

test('check passes a coherent rejection from Kof through unchanged with exit 1', (t) => {
  const space = aSpace(t);
  const root = aKofProject(space);
  const payload = JSON.stringify(coherentRejection);
  const kof = aFakeKof(space, { payload, code: 1 });

  const run = runKofProject(root, ['check', '--target', 'jvm', '--json', '--kof', kof]);

  assert.equal(run.out, `${payload}\n`, run.err);
  assert.equal(run.code, 1);
});

const validAcceptance = { success: true, filesChecked: 1, errorCount: 0, diagnostics: [] };

function invalidEvidence(): Array<[string, number]> {
  const cases: Array<[string, number]> = [['not json', 0], ['[]', 0]];
  const invalidValues: Array<[string, string[]]> = [
    ['success', ['1', '"true"', 'null']],
    ['filesChecked', ['0', '-1', 'true', '1.0']],
    ['errorCount', ['-1', 'true', '0.0']],
    ['diagnostics', ['null', '{}', '[true]']],
  ];
  for (const [key, values] of invalidValues) {
    for (const value of values) cases.push([JSON.stringify({ ...validAcceptance, [key]: '<value>' }).replace('"<value>"', value), 0]);
  }
  cases.push([JSON.stringify(validAcceptance), 2]);
  cases.push([JSON.stringify({ ...validAcceptance, success: false }), 0]);
  cases.push([JSON.stringify({ ...validAcceptance, errorCount: 1 }), 0]);
  return cases;
}

test('check refuses every report from Kof that is not valid evidence, removes the temporary tree and leaves the sources unchanged', (t) => {
  const space = aSpace(t);
  const root = aKofProject(space);
  const originals = Object.keys(twoFileSources).map((name) => [name, readFileSync(path.join(root, name))] as const);

  for (const [payload, code] of invalidEvidence()) {
    const kof = aFakeKof(space, { payload, code });

    const run = runKofProject(root, ['check', '--json', '--kof', kof]);

    assert.equal(run.code, 1, `${payload} exit ${code}`);
    assert.match(run.err, /^error: /m, `${payload} exit ${code}`);
    const received = JSON.parse(readFileSync(path.join(recordOf(space), 'argv.json'), 'utf8'));
    assert.equal(existsSync(path.dirname(received[1])), false, payload);
    for (const [name, original] of originals) assert.deepEqual(readFileSync(path.join(root, name)), original, name);
  }
});

test('check refuses a rejection whose diagnostics break the schema or whose errorCount contradicts them', (t) => {
  const space = aSpace(t);
  const root = aKofProject(space);
  const broken: Array<[string, unknown]> = [['line', true], ['column', -1], ['length', '1'], ['severity', 'unknown'], ['message', null]];
  const payloads = broken.map(([key, value]) => JSON.stringify({ ...coherentRejection, diagnostics: [{ ...diagnostic, [key]: value }] }));
  payloads.push(JSON.stringify({ ...coherentRejection, errorCount: 2 }));

  for (const payload of payloads) {
    const run = runKofProject(root, ['check', '--kof', aFakeKof(space, { payload, code: 1 })]);

    assert.equal(run.code, 1, payload);
    assert.match(run.err, /^error: /m, payload);
  }
});

test('check accepts counters up to the signed 32-bit limit and refuses one more in either counter', (t) => {
  const space = aSpace(t);
  const root = aKofProject(space);
  const largest = JSON.stringify({ ...validAcceptance, filesChecked: 2147483647 });

  const accepted = runKofProject(root, ['check', '--json', '--kof', aFakeKof(space, { payload: largest })]);
  const refused = ['filesChecked', 'errorCount'].map((key) =>
    [key, runKofProject(root, ['check', '--json', '--kof', aFakeKof(space, { payload: JSON.stringify({ ...validAcceptance, [key]: 2147483648 }) })])] as const);

  assert.equal(accepted.out, `${largest}\n`, accepted.err);
  assert.equal(accepted.code, 0);
  for (const [key, run] of refused) {
    assert.match(run.err, new RegExp(`^error: Kof check has invalid ${key}$`, 'm'), key);
    assert.equal(run.code, 1, key);
  }
});

test('check refuses a rejection without ERROR diagnostics and passes a coherent one through', (t) => {
  const space = aSpace(t);
  const root = aKofProject(space);
  const withoutErrors = JSON.stringify({ success: false, filesChecked: 1, errorCount: 0, diagnostics: [] });
  const coherent = JSON.stringify({ ...coherentRejection, diagnostics: [{ ...diagnostic, file: 'Answer.kf', line: 1 }] });

  const refused = runKofProject(root, ['check', '--target', 'jvm', '--json', '--kof', aFakeKof(space, { payload: withoutErrors, code: 1 })]);
  const passed = runKofProject(root, ['check', '--target', 'jvm', '--json', '--kof', aFakeKof(space, { payload: coherent, code: 1 })]);

  assert.match(refused.err, /^error: Kof check rejection requires exit 1 and positive ERROR diagnostics$/m);
  assert.equal(refused.code, 1);
  assert.equal(passed.out, `${coherent}\n`, passed.err);
  assert.equal(passed.code, 1);
});

test('check passes every official non-error severity through unchanged with exit 0', (t) => {
  const space = aSpace(t);
  const root = aKofProject(space);

  for (const severity of ['WARNING', 'NOTE', 'INFO']) {
    const payload = JSON.stringify({ ...validAcceptance, diagnostics: [{ code: 'probe', file: 'Answer.kf', line: 0, column: 0, length: 0, severity, message: 'original diagnostic' }] });

    const run = runKofProject(root, ['check', '--json', '--kof', aFakeKof(space, { payload })]);

    assert.equal(run.out, `${payload}\n`, `${severity}: ${run.err}`);
    assert.equal(run.code, 0, severity);
  }
});

test('check without --json prints one line per diagnostic and, on success, how many entry files Kof checked', (t) => {
  const space = aSpace(t);
  const root = aKofProject(space);
  const warning = { code: 'W001', file: 'sifuture/Main.kf', line: 3, column: 7, length: 2, severity: 'WARNING', message: 'unused value' };
  const acceptance = JSON.stringify({ ...validAcceptance, filesChecked: 4, diagnostics: [warning] });

  const passed = runKofProject(root, ['check', '--kof', aFakeKof(space, { payload: acceptance })]);
  const rejected = runKofProject(root, ['check', '--kof', aFakeKof(space, { payload: JSON.stringify(coherentRejection), code: 1 })]);

  assert.equal(passed.out, 'sifuture/Main.kf:3:7: WARNING W001: unused value\nchecked 4 entry file(s), including resolved imports\n', passed.err);
  assert.equal(passed.code, 0);
  assert.equal(rejected.out, 'sifuture/Answer.kf:2:1: ERROR SEM011: Undefined variable\n', rejected.err);
  assert.equal(rejected.code, 1);
});

test('check shows what Kof wrote to standard error, also when its report is refused', (t) => {
  const space = aSpace(t);
  const root = aKofProject(space);

  const accepted = runKofProject(root, ['check', '--kof', aFakeKof(space, { payload: JSON.stringify(validAcceptance), stderr: 'kof: note one\n' })]);
  const refused = runKofProject(root, ['check', '--kof', aFakeKof(space, { payload: 'not json', stderr: 'kof: crashed\n' })]);

  assert.equal(accepted.err, 'kof: note one\n');
  assert.equal(accepted.code, 0);
  assert.equal(refused.err, 'kof: crashed\nerror: Kof check returned invalid JSON\n');
  assert.equal(refused.code, 1);
});
