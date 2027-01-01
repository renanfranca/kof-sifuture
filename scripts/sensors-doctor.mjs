import { spawnSync } from 'node:child_process';
import { accessSync, constants, existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

import { checkKofVersion } from './kof-version.ts';
import { sensorArguments } from './sensor-arguments.mjs';
import { HOOK_EVENTS, lastSeen, lastSeenAgent } from './sensor-liveness.mjs';

function executable(file) {
  try {
    accessSync(file, constants.X_OK);
    return statSync(file).isFile();
  } catch {
    return false;
  }
}

function located(command) {
  const directories = (process.env.PATH ?? '').split(path.delimiter).filter(Boolean);
  return directories.map((directory) => path.join(directory, command)).find(executable) ?? null;
}

function probeCommand(command, args, pattern = /./) {
  const run = spawnSync(command, args, { encoding: 'utf8' });
  if (run.error) return { ok: false, line: run.error.message };
  const line = `${run.stdout ?? ''}\n${run.stderr ?? ''}`.split('\n').map((entry) => entry.trim()).find((entry) => entry && pattern.test(entry)) ?? null;
  return { ok: run.status === 0, line };
}

function kofMutState(executable) {
  const probe = probeCommand(executable, ['--version']);
  const image = path.join(path.dirname(realpathSync(executable)), 'image.json');
  const id = existsSync(image) ? JSON.parse(readFileSync(image, 'utf8')).id?.slice(0, 12) : null;
  const suffix = `image ${id ?? 'MISSING'}`;
  if (!probe.ok) return { label: 'kof-mut', detail: `${probe.line ?? 'failed'} ${suffix}`, where: executable, ok: false, state: 'FAIL' };
  return { label: 'kof-mut', detail: probe.line ? `${probe.line} ${suffix}` : '—', where: executable, ok: Boolean(probe.line) };
}

function kofState(executable, root) {
  const probe = probeCommand(executable, ['version']);
  if (!probe.ok) return { label: 'kof', detail: probe.line ?? 'failed', where: executable, ok: false, state: 'FAIL' };
  const checked = checkKofVersion(root, executable);
  if (!checked.ok) {
    const suffix = checked.expected ? `expected ${checked.expected}` : checked.detail;
    return { label: 'kof', detail: `${probe.line ?? '—'} (${suffix})`, where: executable, ok: false, state: 'MISMATCH' };
  }
  return { label: 'kof', detail: probe.line, where: executable, ok: true };
}

function standardToolState(name, executable, args, pattern = /./) {
  const probe = probeCommand(executable, args, pattern);
  if (!probe.ok) return { label: name, detail: probe.line ?? 'failed', where: executable, ok: false, state: 'FAIL' };
  return { label: name, detail: probe.line ?? '—', where: executable, ok: Boolean(probe.line) };
}

const tools = [
  { name: 'kof', examine: kofState },
  { name: 'kof-mut', examine: kofMutState },
  { name: 'node', examine: (bin) => standardToolState('node', bin, ['--version']) },
  { name: 'mvn', examine: (bin) => standardToolState('mvn', bin, ['-v'], /Apache Maven/) },
  { name: 'java', examine: (bin) => standardToolState('java', bin, ['-version'], /version/) },
  { name: 'gitleaks', examine: (bin) => standardToolState('gitleaks', bin, ['version']) },
];

function examineTool(tool, root) {
  const executable = located(tool.name);
  if (!executable) return { label: tool.name, detail: '—', where: '—', ok: false };
  return tool.examine(executable, root);
}

function scriptFile(command) {
  return command.match(/^node (\S+\.mjs)/)?.[1] ?? null;
}

function examineCommands(root) {
  const scripts = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).scripts ?? {};
  return Object.entries(scripts)
    .map(([name, command]) => ({ name, file: scriptFile(command) }))
    .filter((entry) => entry.file)
    .map((entry) => ({ label: entry.name, detail: entry.file, ok: existsSync(path.join(root, entry.file)) }));
}

const CODEX_MANIFEST = '.codex/hooks.json';
const CLAUDE_CODE_MANIFEST = '.claude/settings.json';
const ANTIGRAVITY_MANIFEST = '.agents/hooks.json';
const ANTIGRAVITY_EVENTS = ['SessionStart', 'PreToolUse', 'PostToolUse', 'PreInvocation', 'PostInvocation', 'Stop'];
const ROOTED = /(?:\$\(git rev-parse --show-toplevel\)|\$\{CLAUDE_PROJECT_DIR\})\/([^"'\s]+)/;
const RELATIVE = /(?:^|\s)["']?(\.\.?\/[^"'\s]+)["']?/;

function readManifest(root, file) {
  try {
    return JSON.parse(readFileSync(path.join(root, file), 'utf8'));
  } catch {
    return null;
  }
}

function scriptsOf(groups = []) {
  return groups.flatMap((group) => group.hooks ?? []).map((hook) => hook.command?.match(ROOTED)?.[1]).filter(Boolean);
}

function lastFiredEntry(label, at) {
  if (at === null) return { label, detail: 'never fired', ok: true, state: 'UNAVAILABLE' };
  return { label, detail: new Date(at).toISOString(), ok: true };
}

function lastFired(root, event) {
  return lastFiredEntry(`last ${event}`, lastSeen(root, event));
}

function lastFiredAgent(root, agent) {
  return lastFiredEntry('last fired', lastSeenAgent(root, agent));
}

function hookNode() {
  const appNode = path.join(homedir(), '.local', 'bin', 'node');
  if (!executable(appNode)) return { label: 'hook node', detail: '—', where: appNode, ok: false };
  const probe = probeCommand(appNode, ['--version']);
  if (!probe.ok) return { label: 'hook node', detail: probe.line ?? 'failed', where: appNode, ok: false, state: 'FAIL' };
  return { label: 'hook node', detail: probe.line ?? '—', where: appNode, ok: Boolean(probe.line) };
}

function examineHooks(root, file) {
  const manifest = readManifest(root, file);
  if (manifest === null) return [{ label: 'manifest', detail: file, ok: false }];

  const scripts = Object.entries(manifest.hooks ?? {}).flatMap(([event, groups]) =>
    scriptsOf(groups).map((script) => ({ label: event, detail: script, ok: existsSync(path.join(root, script)) })),
  );
  return [{ label: 'manifest', detail: file, ok: true }, ...scripts];
}

function relativeScript(root, manifestFile, command) {
  const match = command?.match(RELATIVE)?.[1];
  if (!match) return null;
  const resolved = path.resolve(path.dirname(path.join(root, manifestFile)), match);
  return path.relative(root, resolved).split(path.sep).join('/');
}

function handlersOf(entries = []) {
  return entries.flatMap((entry) => (Array.isArray(entry?.hooks) ? entry.hooks : [entry]));
}

function examineAntigravityHooks(root, file) {
  const manifest = readManifest(root, file);
  if (manifest === null) return [{ label: 'manifest', detail: file, ok: false }];

  const specs = Object.values(manifest).filter((value) => value !== null && typeof value === 'object');
  const scripts = specs.flatMap((spec) =>
    ANTIGRAVITY_EVENTS.flatMap((event) =>
      handlersOf(spec[event] ?? [])
        .map((handler) => relativeScript(root, file, handler?.command))
        .filter(Boolean)
        .map((script) => ({ label: event, detail: script, ok: existsSync(path.join(root, script)) })),
    ),
  );
  return [{ label: 'manifest', detail: file, ok: true }, ...scripts];
}

const HUSKY_HOOKS = '.husky/_';
const PRE_COMMIT = '.husky/pre-commit';

function examineGitHooks(root) {
  const hooksPath = spawnSync('git', ['config', 'core.hooksPath'], { cwd: root, encoding: 'utf8' }).stdout?.trim();
  const installed = hooksPath === HUSKY_HOOKS && existsSync(path.join(root, HUSKY_HOOKS, 'pre-commit')) && existsSync(path.join(root, PRE_COMMIT));
  return [installed ? { label: 'pre-commit', detail: PRE_COMMIT, ok: true } : { label: 'pre-commit', detail: 'run npm install', ok: false }];
}

function row(entry, width) {
  const where = entry.where ? `  ${entry.where}` : '';
  return `    ${entry.label.padEnd(width)}  ${entry.detail}${where}  ${entry.state ?? (entry.ok ? 'ok' : 'MISSING')}`;
}

function section(title, entries) {
  const width = Math.max(...entries.map((entry) => entry.label.length), 0);
  return [`  ${title}`, ...entries.map((entry) => row(entry, width))].join('\n');
}

const { root } = sensorArguments();
const toolStates = tools.map((tool) => examineTool(tool, root));
const commandStates = examineCommands(root);
const codexStates = [...examineHooks(root, CODEX_MANIFEST), hookNode(), lastFiredAgent(root, 'codex')];
const claudeCodeStates = [...examineHooks(root, CLAUDE_CODE_MANIFEST), lastFiredAgent(root, 'claude')];
const antigravityStates = [...examineAntigravityHooks(root, ANTIGRAVITY_MANIFEST), lastFiredAgent(root, 'antigravity')];
const firedStates = HOOK_EVENTS.map((event) => lastFired(root, event));
const gitHookStates = examineGitHooks(root);
const broken = [...toolStates, ...commandStates, ...codexStates, ...claudeCodeStates, ...antigravityStates, ...gitHookStates].filter((entry) => !entry.ok);

process.stdout.write(
  [
    'SENSORS DOCTOR',
    '',
    section('Tools', toolStates),
    '',
    section('Commands', commandStates),
    '',
    section('Codex hooks', codexStates),
    '',
    section('Claude Code hooks', claudeCodeStates),
    '',
    section('Antigravity hooks', antigravityStates),
    '',
    section('Last fired, by any agent', firedStates),
    '',
    section('Git hooks', gitHookStates),
    '',
    '  This report checks configuration and liveness; it is not a quality certificate.',
    '',
  ].join('\n'),
);
process.exitCode = broken.length === 0 ? 0 : 1;
