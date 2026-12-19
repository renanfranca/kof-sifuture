import assert from 'node:assert/strict';
import { test } from 'node:test';

import path from 'node:path';

import { stamp } from '../../scripts/sensor-liveness.mjs';
import { aProject, git, runSensor, runSensorWith } from './project.mjs';

const healthy = JSON.stringify({ scripts: { 'docs:sensor': 'node scripts/docs-sensor.mjs' } });

const hook = (script) => ({ hooks: [{ type: 'command', command: `node "$(git rev-parse --show-toplevel)/${script}"` }] });
const manifest = (stopScript) =>
  JSON.stringify({ hooks: { SessionStart: [hook('scripts/worktree-baseline.mjs')], PostToolUse: [hook('.codex/hooks/post-edit-sensor.mjs')], Stop: [hook(stopScript)] } });
const hookScripts = { 'scripts/worktree-baseline.mjs': '', '.codex/hooks/post-edit-sensor.mjs': '', 'scripts/stop-sensor.mjs': '' };
const huskyFiles = { '.husky/pre-commit': 'node scripts/pre-commit.mjs\n', '.husky/_/pre-commit': '' };

function withHuskyInstalled(root) {
  git(root, 'config', 'core.hooksPath', '.husky/_');
  return root;
}

test('sensors doctor lists every tool with its version and path, and says it is not a quality certificate', () => {
  const root = withHuskyInstalled(aProject({ 'package.json': healthy, 'scripts/docs-sensor.mjs': '', '.codex/hooks.json': manifest('scripts/stop-sensor.mjs'), ...hookScripts, ...huskyFiles }));

  const report = runSensor('sensors-doctor.mjs', root);

  assert.equal(report.code, 0, report.out + report.err);
  assert.match(report.out, /^SENSORS DOCTOR\n/);
  const tools = report.out.match(/\n {2}Tools\n((?: {4}.+\n)+)/)[1].trimEnd().split('\n').map((line) => line.trim().split(/ +/)[0]);
  assert.deepEqual(tools, ['kof', 'kof-mut', 'node', 'mvn', 'java', 'gitleaks']);
  for (const tool of tools) {
    assert.match(report.out, new RegExp(`\\n {4}${tool} +\\S.* +/\\S+ +ok\\n`), tool);
  }
  assert.match(report.out, /\n {4}kof +kof \d+\.\d+\.\d+/);
  assert.match(report.out, /\n {4}kof-mut +KofMut \S+ image [0-9a-f]{12}/);
  assert.match(report.out, /\n {4}docs:sensor +scripts\/docs-sensor\.mjs +ok\n/);
  assert.match(report.out, /not a quality certificate/);
});

test('sensors doctor fails and names what is missing when a command file is gone or a tool is not on PATH', () => {
  const root = aProject({ 'package.json': JSON.stringify({ scripts: { 'lint:sensor': 'node scripts/lint-sensor.mjs' } }) });
  const toolsOnlyNode = { ...process.env, PATH: path.dirname(process.execPath) };

  const report = runSensorWith(toolsOnlyNode, 'sensors-doctor.mjs', root);

  assert.equal(report.code, 1, report.err);
  assert.match(report.out, /\n {4}lint:sensor +scripts\/lint-sensor\.mjs +MISSING\n/);
  assert.match(report.out, /\n {4}gitleaks +— +— +MISSING\n/);
  assert.match(report.out, /\n {4}node +v\d+\S* +\S+ +ok\n/);
});

test('sensors doctor lists the Codex hooks, the scripts they name, when each event last fired and the node the app would use', () => {
  const root = withHuskyInstalled(aProject({ 'package.json': healthy, 'scripts/docs-sensor.mjs': '', '.codex/hooks.json': manifest('scripts/stop-sensor.mjs'), ...hookScripts, ...huskyFiles }));
  stamp(root, 'Stop', Date.parse('2026-11-21T12:00:00Z'));

  const report = runSensor('sensors-doctor.mjs', root);

  assert.equal(report.code, 0, report.out + report.err);
  assert.match(report.out, /\n {2}Codex hooks\n {4}manifest +\.codex\/hooks\.json +ok\n/);
  assert.match(report.out, /\n {4}Stop +scripts\/stop-sensor\.mjs +ok\n/);
  assert.match(report.out, /\n {4}last Stop +2026-11-21T12:00:00\.000Z +ok\n/);
  assert.match(report.out, /\n {4}last SessionStart +never fired +UNAVAILABLE\n/);
  assert.match(report.out, /\n {4}hook node +v\d+\S* +\S+\/\.local\/bin\/node +ok\n/);
});

test('sensors doctor fails when the Codex manifest names a hook script that does not exist', () => {
  const root = aProject({ 'package.json': healthy, 'scripts/docs-sensor.mjs': '', '.codex/hooks.json': manifest('scripts/gone.mjs'), ...hookScripts });

  const report = runSensor('sensors-doctor.mjs', root);

  assert.equal(report.code, 1, report.err);
  assert.match(report.out, /\n {4}Stop +scripts\/gone\.mjs +MISSING\n/);
});

test('sensors doctor shows the pre-commit hook as installed only after npm install configured husky', () => {
  const files = { 'package.json': healthy, 'scripts/docs-sensor.mjs': '', '.codex/hooks.json': manifest('scripts/stop-sensor.mjs'), ...hookScripts, '.husky/pre-commit': 'node scripts/pre-commit.mjs\n' };
  const freshClone = aProject(files);
  const installed = withHuskyInstalled(aProject({ ...files, '.husky/_/pre-commit': '' }));

  const missing = runSensor('sensors-doctor.mjs', freshClone);
  const ok = runSensor('sensors-doctor.mjs', installed);

  assert.equal(missing.code, 1, missing.err);
  assert.match(missing.out, /\n {2}Git hooks\n {4}pre-commit +run npm install +MISSING\n/);
  assert.equal(ok.code, 0, ok.out + ok.err);
  assert.match(ok.out, /\n {2}Git hooks\n {4}pre-commit +\.husky\/pre-commit +ok\n/);
});
