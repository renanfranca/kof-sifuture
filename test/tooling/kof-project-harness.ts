import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { TestContext } from 'node:test';

export const repositoryRoot = path.resolve(import.meta.dirname, '..', '..');

export type Run = { code: number | null; out: string; err: string };

export type FakeKof = { payload?: string; code?: number; artifacts?: string; stderr?: string };

export function aSpace(t: TestContext): string {
  const space = mkdtempSync(path.join(tmpdir(), 'sifuture-kof-project-test-'));
  t.after(() => rmSync(space, { recursive: true, force: true }));
  return space;
}

export function writeInto(root: string, name: string, content: string | Uint8Array): string {
  const file = path.join(root, name);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content);
  return file;
}

export const twoFileSources = {
  'src/main/kof/sifuture/Main.kf': 'package sifuture\nmain() { println(answer()) }\n',
  'src/main/kof/sifuture/Answer.kf': 'package sifuture\nInt answer() { return 42 }\n',
};

export function aKofProject(space: string, files: Record<string, string | Uint8Array> = twoFileSources): string {
  const root = path.join(space, 'project');
  Object.entries(files).forEach(([name, content]) => writeInto(root, name, content));
  mkdirSync(path.join(root, 'scripts'), { recursive: true });
  copyFileSync(path.join(repositoryRoot, 'scripts', 'kof-project.ts'), path.join(root, 'scripts', 'kof-project.ts'));
  copyFileSync(path.join(repositoryRoot, 'scripts', 'game-version.ts'), path.join(root, 'scripts', 'game-version.ts'));
  copyFileSync(path.join(repositoryRoot, 'scripts', 'picture-pack.ts'), path.join(root, 'scripts', 'picture-pack.ts'));
  copyFileSync(path.join(repositoryRoot, 'scripts', 'rules-version.ts'), path.join(root, 'scripts', 'rules-version.ts'));
  return root;
}

export function aFakeKof(space: string, behavior: FakeKof = {}, name = 'fake-kof'): string {
  const record = path.join(space, `${name}-record`);
  const file = writeInto(space, name, `#!/usr/bin/env node
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
const behavior = ${JSON.stringify({ ...behavior, record })};
const [command, received] = process.argv.slice(2);
mkdirSync(behavior.record, { recursive: true });
writeFileSync(path.join(behavior.record, 'argv.json'), JSON.stringify(process.argv.slice(2)));
cpSync(command === 'check' ? path.dirname(received) : received, path.join(behavior.record, 'tree'), { recursive: true });
if (behavior.artifacts !== undefined && command === 'build') {
  const output = process.argv[process.argv.indexOf('--output') + 1];
  mkdirSync(output, { recursive: true });
  writeFileSync(path.join(output, 'index.html'), behavior.artifacts);
  writeFileSync(path.join(output, 'Default.mjs'), behavior.artifacts);
}
if (behavior.payload !== undefined) process.stdout.write(behavior.payload + '\\n');
if (behavior.stderr !== undefined) process.stderr.write(behavior.stderr);
process.exitCode = behavior.code ?? 0;
`);
  chmodSync(file, 0o755);
  return file;
}

export function recordOf(space: string, name = 'fake-kof'): string {
  return path.join(space, `${name}-record`);
}

export function runKofProject(root: string, args: string[], env: NodeJS.ProcessEnv = process.env): Run {
  const result = spawnSync(process.execPath, [path.join(root, 'scripts', 'kof-project.ts'), ...args], { encoding: 'utf8', env });
  return { code: result.status, out: result.stdout, err: result.stderr };
}
