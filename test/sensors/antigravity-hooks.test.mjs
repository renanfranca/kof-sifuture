import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { lastSeen, lastSeenAgent } from '../../scripts/sensor-liveness.mjs';
import { changedThisSession } from '../../scripts/session-ledger.mjs';
import { toAntigravityDecision } from '../../scripts/stop-response.mjs';
import { aProject, fireHook, fireHookText, git, repositoryRoot, writeInto } from './project.mjs';

const BASELINE = 'scripts/worktree-baseline.mjs';
const POST_EDIT = '.agents/hooks/post-edit-sensor.mjs';
const PRE_INVOCATION = '.agents/hooks/pre-invocation-sensor.mjs';
const STOP = '.agents/hooks/stop-sensor.mjs';
const DESIGN_REVIEW = 'scripts/design-review.mjs';

const spanning = (lines) => {
  const operands = lines - 3;
  const body = Array.from({ length: operands }, (_, i) => `        ${i + 1}${i + 1 < operands ? ' +' : ''}\n`).join('');
  return `Int counted(Int a) {\n    return a +\n${body}}\n`;
};

function aSession(files = { 'README.md': '# probe\n' }) {
  const root = aProject(files);
  git(root, 'commit', '-q', '-m', 'base');
  return root;
}

function start(root, conversationId, agent = 'antigravity') {
  return fireHookText(BASELINE, root, JSON.stringify({ hookEventName: 'SessionStart', conversationId }), ['--agent', agent]);
}

function postTool(root, payload, env = {}, agent = 'antigravity') {
  return fireHookText(POST_EDIT, root, JSON.stringify(payload), ['--agent', agent], env);
}

function preInvoke(root, conversationId, env = {}) {
  return fireHookText(PRE_INVOCATION, root, JSON.stringify({ hookEventName: 'PreInvocation', conversationId }), ['--agent', 'antigravity'], env);
}

function stopHook(root, payload, env = {}) {
  return fireHookText(STOP, root, JSON.stringify(payload), ['--agent', 'antigravity'], env);
}

function reviewed(root, files, findings = []) {
  return spawnSync(process.execPath, [path.join(repositoryRoot, DESIGN_REVIEW), '--root', root, '-'], {
    encoding: 'utf8',
    input: JSON.stringify({ files, findings }),
  });
}

test('Antigravity SessionStart emits empty protojson, saves baseline, keeps it on resume, and stamps only antigravity', () => {
  const root = aSession();
  writeInto(root, 'README.md', '# dirty\n');

  const first = start(root, 'conv-1');
  const saved = readFileSync(path.join(root, '.sensors', 'ledger', 'conv-1.worktree.json'), 'utf8');
  writeInto(root, 'src/main/kof/New.kf', spanning(10));
  const resumed = start(root, 'conv-1');

  assert.equal(first.code, 0, first.err);
  assert.deepEqual(JSON.parse(first.out), {});
  assert.ok(Object.hasOwn(JSON.parse(saved), 'README.md'));
  assert.equal(resumed.code, 0, resumed.err);
  assert.deepEqual(JSON.parse(resumed.out), {});
  assert.equal(readFileSync(path.join(root, '.sensors', 'ledger', 'conv-1.worktree.json'), 'utf8'), saved);
  assert.notEqual(lastSeen(root, 'SessionStart'), null);
  assert.notEqual(lastSeenAgent(root, 'antigravity'), null);
  assert.equal(lastSeenAgent(root, 'codex'), null);
  assert.equal(lastSeenAgent(root, 'claude'), null);
});

test('Codex SessionStart keeps empty stdout and stamps only codex', () => {
  const root = aSession();

  const result = fireHookText(BASELINE, root, JSON.stringify({ hook_event_name: 'SessionStart', session_id: 'codex-1' }), ['--agent', 'codex']);

  assert.equal(result.code, 0, result.err);
  assert.equal(result.out, '');
  assert.notEqual(lastSeenAgent(root, 'codex'), null);
  assert.equal(lastSeenAgent(root, 'antigravity'), null);
  assert.equal(lastSeenAgent(root, 'claude'), null);
});

test('Antigravity edit_file without prior SessionStart flags a 26-line function with overwriteResult and records a relative path', () => {
  const root = aSession();
  const target = path.join(root, 'src/main/kof/Probe.kf');
  writeInto(root, 'src/main/kof/Probe.kf', spanning(26));

  const result = postTool(root, { conversationId: 'no-base', toolCall: { name: 'edit_file', args: { Path: target } } });

  assert.equal(result.code, 0, result.err);
  const response = JSON.parse(result.out);
  assert.deepEqual(Object.keys(response), ['overwriteResult']);
  assert.match(response.overwriteResult, /EDIT SENSORS: lint FAIL · dup PASS · gitleaks PASS/);
  assert.match(response.overwriteResult, /src\/main\/kof\/Probe\.kf:1:1 ERROR long-function/);
  assert.match(response.overwriteResult, /LONG-FUNCTION\n/);
  assert.deepEqual(changedThisSession(root, 'no-base'), ['src/main/kof/Probe.kf']);
});

test('Antigravity write_file at the 25-line limit emits empty JSON and records the file', () => {
  const root = aSession();
  const target = path.join(root, 'src/main/kof/Clean.kf');
  writeInto(root, 'src/main/kof/Clean.kf', spanning(25));

  const result = postTool(root, { conversationId: 'clean', toolCall: { name: 'write_file', args: { Path: target } } });

  assert.equal(result.code, 0, result.err);
  assert.deepEqual(JSON.parse(result.out), {});
  assert.deepEqual(changedThisSession(root, 'clean'), ['src/main/kof/Clean.kf']);
});

test('Antigravity edit_file outside the repository is ignored even when it violates lint', () => {
  const root = aSession();
  const outsideRoot = aSession();
  const outsideFile = path.join(outsideRoot, 'src/main/kof/Outside.kf');
  writeInto(outsideRoot, 'src/main/kof/Outside.kf', spanning(26));

  const result = postTool(root, { conversationId: 'outside', toolCall: { name: 'edit_file', args: { Path: outsideFile } } });

  assert.equal(result.code, 0, result.err);
  assert.deepEqual(JSON.parse(result.out), {});
  assert.deepEqual(changedThisSession(root, 'outside'), []);
});

test('SENSORS=git disables Antigravity PostToolUse without recording anything', () => {
  const root = aSession();
  const target = path.join(root, 'src/main/kof/Off.kf');
  writeInto(root, 'src/main/kof/Off.kf', spanning(26));

  const result = postTool(root, { conversationId: 'off', toolCall: { name: 'edit_file', args: { Path: target } } }, { SENSORS: 'git' });

  assert.equal(result.code, 0, result.err);
  assert.deepEqual(JSON.parse(result.out), {});
  assert.deepEqual(changedThisSession(root, 'off'), []);
});

test('Antigravity run_command defers sensor findings to one PreInvocation delivery and preserves command output', () => {
  const root = aSession();
  start(root, 'conv-cmd');
  writeInto(root, 'src/main/kof/Cmd.kf', spanning(26));

  const afterCommand = postTool(root, {
    conversationId: 'conv-cmd',
    error: 'exit status 1',
    toolCall: { name: 'run_command', args: { CommandLine: 'cat > src/main/kof/Cmd.kf; exit 1' } },
  });
  const pendingPath = path.join(root, '.sensors', 'ledger', 'conv-cmd.pending-sensor.txt');

  assert.equal(afterCommand.code, 0, afterCommand.err);
  assert.deepEqual(JSON.parse(afterCommand.out), {});
  assert.ok(existsSync(pendingPath));
  assert.deepEqual(changedThisSession(root, 'conv-cmd'), ['src/main/kof/Cmd.kf']);

  const firstInvoke = preInvoke(root, 'conv-cmd');
  const firstResponse = JSON.parse(firstInvoke.out);
  assert.deepEqual(Object.keys(firstResponse), ['injectSteps']);
  assert.equal(firstResponse.injectSteps.length, 1);
  assert.deepEqual(Object.keys(firstResponse.injectSteps[0]), ['systemMessage']);
  assert.deepEqual(Object.keys(firstResponse.injectSteps[0].systemMessage), ['systemMessage']);
  assert.match(firstResponse.injectSteps[0].systemMessage.systemMessage, /src\/main\/kof\/Cmd\.kf:1:1 ERROR long-function/);
  assert.ok(!existsSync(pendingPath));

  const secondInvoke = preInvoke(root, 'conv-cmd');
  assert.deepEqual(JSON.parse(secondInvoke.out), {});
});

test('SENSORS=git prevents PreInvocation from injecting deferred findings', () => {
  const root = aSession();
  start(root, 'conv-off');
  writeInto(root, 'src/main/kof/Cmd.kf', spanning(26));
  postTool(root, { conversationId: 'conv-off', toolCall: { name: 'run_command', args: { CommandLine: 'echo write' } } });

  const result = preInvoke(root, 'conv-off', { SENSORS: 'git' });

  assert.equal(result.code, 0, result.err);
  assert.deepEqual(JSON.parse(result.out), {});
});

test('Antigravity Stop skips non-normal endings and non-idle background states even with a failing file', () => {
  const root = aSession();
  writeInto(root, 'src/main/kof/Bad.kf', spanning(26));

  for (const payload of [
    { conversationId: 'canceled', terminationReason: 'USER_CANCELED', fullyIdle: true },
    { conversationId: 'errored', terminationReason: 'ERROR', fullyIdle: true },
    { conversationId: 'busy', terminationReason: 'NO_TOOL_CALL', fullyIdle: false },
  ]) {
    const result = stopHook(root, payload);
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(JSON.parse(result.out), { decision: 'allow' });
    assert.equal(lastSeen(root, 'Stop'), null);
  }

  const disabled = stopHook(root, { conversationId: 'off', terminationReason: 'NO_TOOL_CALL', fullyIdle: true }, { SENSORS: 'git' });
  assert.deepEqual(JSON.parse(disabled.out), { decision: 'allow' });
  assert.match(disabled.err, /SENSORS=git/);

  const normal = stopHook(root, { conversationId: 'normal', terminationReason: 'NO_TOOL_CALL', fullyIdle: true });
  const response = JSON.parse(normal.out);
  assert.deepEqual(Object.keys(response).sort(), ['decision', 'reason']);
  assert.equal(response.decision, 'continue');
  assert.match(response.reason, /src\/main\/kof\/Bad\.kf:1:1 ERROR long-function/);
  assert.notEqual(lastSeen(root, 'Stop'), null);
});

test('Antigravity Stop preserves pushback limits, asks for design review even when continuationActive is true, and reuses green verdicts', () => {
  const root = aSession();
  writeInto(root, 'scripts/probe.mjs', 'export const probe = 1;\n');
  writeInto(root, 'src/main/kof/Bad.kf', spanning(26));

  const first = stopHook(root, { conversationId: 'cycle', terminationReason: 'NO_TOOL_CALL', fullyIdle: true, continuationActive: false });
  const firstResponse = JSON.parse(first.out);
  assert.deepEqual(Object.keys(firstResponse).sort(), ['decision', 'reason']);
  assert.equal(firstResponse.decision, 'continue');
  assert.match(firstResponse.reason, /src\/main\/kof\/Bad\.kf:1:1 ERROR long-function/);

  const repeated = stopHook(root, { conversationId: 'cycle', terminationReason: 'NO_TOOL_CALL', fullyIdle: true, continuationActive: true });
  assert.deepEqual(JSON.parse(repeated.out), { decision: 'allow' });
  assert.match(repeated.err, /still have findings/);

  rmSync(path.join(root, 'src/main/kof/Bad.kf'));
  const designDue = stopHook(root, { conversationId: 'cycle', terminationReason: 'NO_TOOL_CALL', fullyIdle: true, continuationActive: true });
  const designResponse = JSON.parse(designDue.out);
  assert.deepEqual(Object.keys(designResponse).sort(), ['decision', 'reason']);
  assert.equal(designResponse.decision, 'continue');
  assert.match(designResponse.reason, /^SENSOR design: DUE/);
  assert.match(designResponse.reason, /^ {2}scripts\/probe\.mjs$/m);

  const recorded = reviewed(root, ['scripts/probe.mjs']);
  assert.equal(recorded.status, 0, recorded.stderr);

  const done = stopHook(root, { conversationId: 'cycle', terminationReason: 'NO_TOOL_CALL', fullyIdle: true, continuationActive: true });
  assert.deepEqual(JSON.parse(done.out), { decision: 'allow' });
  assert.match(done.err, /Reused the passing verdict of /);
  assert.match(done.err, /design: reviewed at /);

  const log = readFileSync(path.join(root, '.sensors', 'ledger', 'cycle.stop.log'), 'utf8');
  const heads = log.split('\n').filter((line) => /^\d{4}-/.test(line));
  assert.match(heads[0], /terminationReason=NO_TOOL_CALL fullyIdle=true continuationActive=false answer=continue verdict=ran took=\d+\.\d+s$/);
  assert.match(heads[3], /terminationReason=NO_TOOL_CALL fullyIdle=true continuationActive=true answer=allow verdict=reused took=\d+\.\d+s$/);
});

test('toAntigravityDecision translates block to continue and everything else to allow', () => {
  assert.deepEqual(toAntigravityDecision({ decision: 'block', reason: 'fix it' }), { decision: 'continue', reason: 'fix it' });
  assert.deepEqual(toAntigravityDecision({ continue: true, systemMessage: 'ok' }), { decision: 'allow' });
});

test('every command in the real .agents/hooks.json resolves and runs from .agents/', () => {
  const root = aSession();
  const manifest = JSON.parse(readFileSync(path.join(repositoryRoot, '.agents', 'hooks.json'), 'utf8'));
  const commands = Object.values(manifest).flatMap((spec) =>
    Object.values(spec).flatMap((entries) => entries.flatMap((entry) => (Array.isArray(entry.hooks) ? entry.hooks : [entry])).map((handler) => handler.command)),
  );
  const agentsDir = path.join(repositoryRoot, '.agents');

  assert.equal(commands.length, 4);
  for (const command of commands) {
    const [, ...args] = command.split(/\s+/);
    const result = spawnSync(process.execPath, [...args, '--root', root], {
      cwd: agentsDir,
      encoding: 'utf8',
      input: JSON.stringify({ conversationId: 'manifest-smoke', terminationReason: 'NO_TOOL_CALL', fullyIdle: true }),
    });
    assert.equal(result.status, 0, `${command}\n${result.stderr}`);
    assert.doesNotThrow(() => JSON.parse(result.stdout), `${command}: ${result.stdout}`);
  }
  assert.equal(lastSeenAgent(root, 'antigravity') !== null, true);
  assert.equal(fireHook(BASELINE, root, { hook_event_name: 'SessionStart', session_id: 'compat' }).out, '');
});
