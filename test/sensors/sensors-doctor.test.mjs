import assert from 'node:assert/strict';
import { chmodSync, readFileSync, rmSync } from 'node:fs';
import { test } from 'node:test';

import path from 'node:path';

import { stamp, stampAgent } from '../../scripts/sensor-liveness.mjs';
import { aProject, git, runSensor, runSensorWith, writeInto } from './project.mjs';

const healthy = JSON.stringify({ scripts: { 'docs:sensor': 'node scripts/docs-sensor.mjs' } });

const hook = (script) => ({ hooks: [{ type: 'command', command: `node "$(git rev-parse --show-toplevel)/${script}" --agent codex` }] });
const manifest = (stopScript) =>
  JSON.stringify({ hooks: { SessionStart: [hook('scripts/worktree-baseline.mjs')], PostToolUse: [hook('.codex/hooks/post-edit-sensor.mjs')], Stop: [hook(stopScript)] } });
const claudeHook = (script) => ({ hooks: [{ type: 'command', command: `node "\${CLAUDE_PROJECT_DIR}/${script}" --agent claude` }] });
const claudeManifest = (failureScript) =>
  JSON.stringify({ hooks: { SessionStart: [claudeHook('scripts/worktree-baseline.mjs')], PostToolUseFailure: [claudeHook(failureScript)], Stop: [claudeHook('scripts/stop-sensor.mjs')] } });
const antigravityManifest = (postEdit = './hooks/post-edit-sensor.mjs') =>
  JSON.stringify({
    'edit-sensors': {
      SessionStart: [{ type: 'command', command: 'node ../scripts/worktree-baseline.mjs --agent antigravity' }],
      PostToolUse: [{ matcher: 'edit_file|write_file|run_command', hooks: [{ type: 'command', command: `node ${postEdit} --agent antigravity` }] }],
      PreInvocation: [{ type: 'command', command: 'node ./hooks/pre-invocation-sensor.mjs --agent antigravity' }],
    },
    'stop-sensors': {
      Stop: [{ type: 'command', command: 'node ./hooks/stop-sensor.mjs --agent antigravity' }],
    },
  });
const POST_EDIT = '.codex/hooks/post-edit-sensor.mjs';
const hookScripts = {
  'scripts/worktree-baseline.mjs': '',
  '.codex/hooks/post-edit-sensor.mjs': '',
  '.agents/hooks/post-edit-sensor.mjs': '',
  '.agents/hooks/pre-invocation-sensor.mjs': '',
  '.agents/hooks/stop-sensor.mjs': '',
  'scripts/stop-sensor.mjs': '',
};
const huskyFiles = { '.husky/pre-commit': 'node scripts/pre-commit.mjs\n', '.husky/_/pre-commit': '' };

function withHuskyInstalled(root) {
  git(root, 'config', 'core.hooksPath', '.husky/_');
  return root;
}

const pinnedKofVersion = readFileSync(path.join(import.meta.dirname, '../../.kof-version'), 'utf8');

const healthyFiles = {
  '.kof-version': pinnedKofVersion,
  'package.json': healthy,
  'scripts/docs-sensor.mjs': '',
  '.codex/hooks.json': manifest('scripts/stop-sensor.mjs'),
  '.claude/settings.json': claudeManifest(POST_EDIT),
  '.agents/hooks.json': antigravityManifest(),
  ...hookScripts,
  ...huskyFiles,
};

function aHealthyProject(changes = {}) {
  return withHuskyInstalled(aProject({ ...healthyFiles, ...changes }));
}

test('sensors doctor lists every tool with its version and path, and says it is not a quality certificate', () => {
  const root = aHealthyProject();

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
  const root = aHealthyProject();
  stamp(root, 'Stop', Date.parse('2026-11-21T12:00:00Z'));

  const report = runSensor('sensors-doctor.mjs', root);

  assert.equal(report.code, 0, report.out + report.err);
  assert.match(report.out, /\n {2}Codex hooks\n {4}manifest +\.codex\/hooks\.json +ok\n/);
  assert.match(report.out, /\n {4}Stop +scripts\/stop-sensor\.mjs +ok\n/);
  assert.match(report.out, /\n {2}Last fired, by any agent\n(?: {4}.+\n)* {4}last Stop +2026-11-21T12:00:00\.000Z +ok\n/);
  assert.match(report.out, /\n {4}last SessionStart +never fired +UNAVAILABLE\n/);
  assert.match(report.out, /\n {4}hook node +v\d+\S* +\S+\/\.local\/bin\/node +ok\n/);
});

test('sensors doctor fails when the Codex manifest names a hook script that does not exist', () => {
  const root = aHealthyProject({ '.codex/hooks.json': manifest('scripts/gone.mjs') });

  const report = runSensor('sensors-doctor.mjs', root);

  assert.equal(report.code, 1, report.err);
  assert.match(report.out, /\n {4}Stop +scripts\/gone\.mjs +MISSING\n/);
});

test('sensors doctor lists the Claude Code hooks, including the one for a tool call that failed', () => {
  const root = aHealthyProject();

  const report = runSensor('sensors-doctor.mjs', root);

  const listed = report.out.match(/\n {2}Claude Code hooks\n((?: {4}.+\n)+)/)?.[1];
  assert.match(listed ?? '', /^ {4}manifest +\.claude\/settings\.json +ok\n/);
  assert.match(listed, / {4}PostToolUseFailure +\.codex\/hooks\/post-edit-sensor\.mjs +ok\n/);
  assert.match(listed, / {4}Stop +scripts\/stop-sensor\.mjs +ok\n/);
  assert.equal(report.code, 0, report.out + report.err);
});

test('sensors doctor fails when the Claude Code manifest names a hook script that does not exist', () => {
  const root = aHealthyProject({ '.claude/settings.json': claudeManifest('scripts/gone.mjs') });

  const report = runSensor('sensors-doctor.mjs', root);

  assert.match(report.out, /\n {4}PostToolUseFailure +scripts\/gone\.mjs +MISSING\n/);
  assert.equal(report.code, 1, report.err);
});

test('sensors doctor fails when the project has no Claude Code manifest', () => {
  const root = aHealthyProject();
  rmSync(path.join(root, '.claude/settings.json'));

  const report = runSensor('sensors-doctor.mjs', root);

  assert.match(report.out, /\n {4}manifest +\.claude\/settings\.json +MISSING\n/);
  assert.equal(report.code, 1, report.err);
});

test('sensors doctor shows the pre-commit hook as installed only after npm install configured husky', () => {
  const freshClone = aProject(healthyFiles);
  rmSync(path.join(freshClone, '.husky/_'), { recursive: true });
  const installed = aHealthyProject();

  const missing = runSensor('sensors-doctor.mjs', freshClone);
  const ok = runSensor('sensors-doctor.mjs', installed);

  assert.equal(missing.code, 1, missing.err);
  assert.match(missing.out, /\n {2}Git hooks\n {4}pre-commit +run npm install +MISSING\n/);
  assert.equal(ok.code, 0, ok.out + ok.err);
  assert.match(ok.out, /\n {2}Git hooks\n {4}pre-commit +\.husky\/pre-commit +ok\n/);
});

test('sensors doctor lists the Antigravity hooks with resolved repository-relative paths and isolates last fired per agent', () => {
  const root = aHealthyProject();
  stampAgent(root, 'antigravity', Date.parse('2026-12-30T15:00:00Z'));

  const report = runSensor('sensors-doctor.mjs', root);

  const antigravity = report.out.match(/\n {2}Antigravity hooks\n((?: {4}.+\n)+)/)?.[1] ?? '';
  const codex = report.out.match(/\n {2}Codex hooks\n((?: {4}.+\n)+)/)?.[1] ?? '';
  const claude = report.out.match(/\n {2}Claude Code hooks\n((?: {4}.+\n)+)/)?.[1] ?? '';
  assert.equal(report.code, 0, report.out + report.err);
  assert.match(antigravity, /^ {4}manifest +\.agents\/hooks\.json +ok\n/);
  assert.match(antigravity, / {4}SessionStart +scripts\/worktree-baseline\.mjs +ok\n/);
  assert.match(antigravity, / {4}PostToolUse +\.agents\/hooks\/post-edit-sensor\.mjs +ok\n/);
  assert.match(antigravity, / {4}PreInvocation +\.agents\/hooks\/pre-invocation-sensor\.mjs +ok\n/);
  assert.match(antigravity, / {4}Stop +\.agents\/hooks\/stop-sensor\.mjs +ok\n/);
  assert.match(antigravity, / {4}last fired +2026-12-30T15:00:00\.000Z +ok\n/);
  assert.match(codex, / {4}last fired +never fired +UNAVAILABLE\n/);
  assert.match(claude, / {4}last fired +never fired +UNAVAILABLE\n/);
});

test('sensors doctor fails when the Antigravity manifest names a missing relative hook script', () => {
  const root = aHealthyProject({ '.agents/hooks.json': antigravityManifest('./hooks/gone.mjs') });

  const report = runSensor('sensors-doctor.mjs', root);

  assert.equal(report.code, 1, report.err);
  assert.match(report.out, /\n {4}PostToolUse +\.agents\/hooks\/gone\.mjs +MISSING\n/);
});

test('sensors doctor fails when the project has no Antigravity manifest', () => {
  const root = aHealthyProject();
  rmSync(path.join(root, '.agents/hooks.json'));

  const report = runSensor('sensors-doctor.mjs', root);

  assert.equal(report.code, 1, report.err);
  assert.match(report.out, /\n {4}manifest +\.agents\/hooks\.json +MISSING\n/);
});

function withStubTool(root, name, script) {
  writeInto(root, `stub-bin/${name}`, `#!/usr/bin/env bash\n${script}\n`);
  chmodSync(path.join(root, 'stub-bin', name), 0o755);
  return path.join(root, 'stub-bin');
}

test('sensors doctor reports MISMATCH when kof version differs from .kof-version', () => {
  const root = aHealthyProject({ '.kof-version': '0.8.1\n' });
  const bin = withStubTool(root, 'kof', "printf 'kof 9.9.9\\n'");
  const env = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` };

  const report = runSensorWith(env, 'sensors-doctor.mjs', root);

  assert.equal(report.code, 1, report.out + report.err);
  assert.match(report.out, /\n {4}kof +kof 9\.9\.9 \(expected 0\.8\.1\) +.+ +MISMATCH\n/);
});

test('sensors doctor reports FAIL when kof-mut exits non-zero even after printing a diagnostic line', () => {
  const root = aHealthyProject();
  const bin = withStubTool(root, 'kof-mut', "printf 'kof-mut: incoherent versions\\n' >&2\nexit 2");
  writeInto(root, 'stub-bin/image.json', JSON.stringify({ id: '00d83340b5d4abcdef' }));
  const env = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` };

  const report = runSensorWith(env, 'sensors-doctor.mjs', root);

  assert.equal(report.code, 1, report.out + report.err);
  assert.match(report.out, /\n {4}kof-mut +kof-mut: incoherent versions image 00d83340b5d4 +.+ +FAIL\n/);
});
