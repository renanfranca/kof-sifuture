import assert from 'node:assert/strict';
import { chmodSync } from 'node:fs';
import { test } from 'node:test';

import path from 'node:path';

import { stamp } from '../../scripts/sensor-liveness.mjs';
import { aProject, runSensor, runSensorWith, writeInto } from './project.mjs';

const healthy = JSON.stringify({ scripts: { 'docs:sensor': 'node scripts/docs-sensor.mjs' } });

const hook = (script) => ({ hooks: [{ type: 'command', command: `node "$(git rev-parse --show-toplevel)/${script}"` }] });
const manifest = (stopScript) =>
  JSON.stringify({ hooks: { SessionStart: [hook('scripts/worktree-baseline.mjs')], PostToolUse: [hook('.codex/hooks/post-edit-sensor.mjs')], Stop: [hook(stopScript)] } });
const hookScripts = { 'scripts/worktree-baseline.mjs': '', '.codex/hooks/post-edit-sensor.mjs': '', 'scripts/stop-sensor.mjs': '' };

test('sensors doctor lists every tool with its version and path, and says it is not a quality certificate', () => {
  const root = aProject({ 'package.json': healthy, 'scripts/docs-sensor.mjs': '', '.codex/hooks.json': manifest('scripts/stop-sensor.mjs'), ...hookScripts });

  const report = runSensor('sensors-doctor.mjs', root);

  assert.equal(report.code, 0, report.out + report.err);
  assert.match(report.out, /^SENSORS DOCTOR\n/);
  for (const tool of ['kof', 'kof-mut', 'node', 'mvn', 'java', 'gitleaks', 'python3']) {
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
  const root = aProject({ 'package.json': healthy, 'scripts/docs-sensor.mjs': '', '.codex/hooks.json': manifest('scripts/stop-sensor.mjs'), ...hookScripts });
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

function withKofMutReporting(root, version) {
  writeInto(root, 'stub-bin/kof-mut', `#!/bin/sh\necho "${version}"\n`);
  writeInto(root, 'stub-bin/image.json', JSON.stringify({ id: '0123456789abcdef0123' }));
  chmodSync(path.join(root, 'stub-bin', 'kof-mut'), 0o755);
  return { ...process.env, PATH: `${path.join(root, 'stub-bin')}${path.delimiter}${process.env.PATH}` };
}

const healthyProject = () => aProject({ 'package.json': healthy, 'scripts/docs-sensor.mjs': '', '.codex/hooks.json': manifest('scripts/stop-sensor.mjs'), ...hookScripts });

test('sensors doctor fails on a KofMut older than 0.2.0 or of unreadable version and says how to reinstall it', () => {
  for (const version of ['KofMut 0.1.0', 'KofMut 0.1.9', 'KofMut dev']) {
    const root = healthyProject();

    const report = runSensorWith(withKofMutReporting(root, version), 'sensors-doctor.mjs', root);

    assert.equal(report.code, 1, version);
    assert.ok(
      report.out.includes(`\n    kof-mut   ${version} image 0123456789ab; needs KofMut 0.2.0 or newer; reinstall with cd ~/projects/kof-mut && ./install.sh  ${root}/stub-bin/kof-mut  OUTDATED\n`),
      report.out,
    );
  }
});

test('sensors doctor accepts KofMut 0.2.0 and newer, comparing versions as numbers', () => {
  for (const version of ['KofMut 0.2.0', 'KofMut 0.10.0', 'KofMut 1.0.0']) {
    const root = healthyProject();

    const report = runSensorWith(withKofMutReporting(root, version), 'sensors-doctor.mjs', root);

    assert.equal(report.code, 0, report.out + report.err);
    assert.ok(report.out.includes(`\n    kof-mut   ${version} image 0123456789ab  ${root}/stub-bin/kof-mut  ok\n`), report.out);
  }
});
