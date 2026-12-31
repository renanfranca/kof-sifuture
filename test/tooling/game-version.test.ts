import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import { baseVersion, commitBump, gameVersion, isSemver, nextVersion } from '../../scripts/game-version.ts';
import { aFakeKof, aKofProject, aSpace, recordOf, runKofProject, twoFileSources } from './kof-project-harness.ts';

function temporaryProject(t: test.TestContext, files: Record<string, string>): string {
  const root = path.join(tmpdir(), `sifuture-version-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  mkdirSync(root, { recursive: true });
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const [relativePath, content] of Object.entries(files)) {
    const full = path.join(root, relativePath);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
  return root;
}

function git(cwd: string, args: string[]): void {
  execFileSync('git', args, {
    cwd,
    stdio: 'pipe',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    },
  });
}

function commitFile(cwd: string, file: string, content: string, message: string): void {
  const full = path.join(cwd, file);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, content);
  git(cwd, ['add', file]);
  git(cwd, ['commit', '-m', message]);
}

test('isSemver accepts only strict MAJOR.MINOR.PATCH strings', () => {
  assert.equal(isSemver('1.0.0'), true);
  assert.equal(isSemver('0.12.34'), true);
  assert.equal(isSemver('v1.0.0'), false);
  assert.equal(isSemver('1.0'), false);
  assert.equal(isSemver('1.0.0-beta.1'), false);
  assert.equal(isSemver(''), false);
});

test('commitBump classifies conventional commits into major, minor, patch or none', () => {
  assert.equal(commitBump('fix: handle empty score'), 'patch');
  assert.equal(commitBump('fix(ui): align menu button'), 'patch');
  assert.equal(commitBump('perf: cache background'), 'patch');
  assert.equal(commitBump('revert: undo broken speed'), 'patch');
  assert.equal(commitBump('feat: show version on menu'), 'minor');
  assert.equal(commitBump('feat(ranking): add filters'), 'minor');
  assert.equal(commitBump('feat!: redesign scoring rules'), 'major');
  assert.equal(commitBump('fix(api)!: change payload shape'), 'major');
  assert.equal(commitBump('refactor: split helper', 'BREAKING CHANGE: new format'), 'major');
  assert.equal(commitBump('chore: bump dev dependency'), 'none');
  assert.equal(commitBump('docs: update readme'), 'none');
  assert.equal(commitBump('style: tidy spacing'), 'none');
});

test('nextVersion applies the highest bump and rejects invalid base versions', () => {
  assert.equal(nextVersion('1.0.0', []), '1.0.0');
  assert.equal(nextVersion('1.0.0', [{ subject: 'chore: clean up' }, { subject: 'docs: notes' }]), '1.0.0');
  assert.equal(nextVersion('1.0.0', [{ subject: 'chore: notes' }, { subject: 'fix: crash' }]), '1.0.1');
  assert.equal(nextVersion('1.2.3', [{ subject: 'fix: typo' }, { subject: 'feat: laser' }]), '1.3.0');
  assert.equal(nextVersion('1.2.3', [{ subject: 'feat: laser' }, { subject: 'feat!: new campaign' }]), '2.0.0');
  assert.throws(() => nextVersion('v1.0.0', []), /invalid base version/);
});

test('baseVersion reads package.json when present and falls back to 1.0.0', (t) => {
  const withoutPackage = temporaryProject(t, {});
  const withVersion = temporaryProject(t, { 'package.json': JSON.stringify({ name: 'demo', version: '2.3.4' }) });
  const invalidVersion = temporaryProject(t, { 'package.json': JSON.stringify({ name: 'demo', version: 'bad' }) });

  assert.equal(baseVersion(withoutPackage), '1.0.0');
  assert.equal(baseVersion(withVersion), '2.3.4');
  assert.throws(() => baseVersion(invalidVersion), /invalid package\.json version/);
});

test('gameVersion falls back to package.json outside git or without SemVer tags', (t) => {
  const nonGit = temporaryProject(t, { 'package.json': JSON.stringify({ version: '1.0.0' }) });
  assert.equal(gameVersion(nonGit), '1.0.0');

  const noTags = temporaryProject(t, { 'package.json': JSON.stringify({ version: '1.0.0' }) });
  git(noTags, ['init', '-b', 'main']);
  commitFile(noTags, 'README.md', 'init\n', 'feat: initial commit');
  assert.equal(gameVersion(noTags), '1.0.0');
});

test('gameVersion bumps from the highest reachable vX.Y.Z tag using conventional commits', (t) => {
  const repo = temporaryProject(t, { 'package.json': JSON.stringify({ version: '1.0.0' }) });
  git(repo, ['init', '-b', 'main']);
  commitFile(repo, 'a.txt', '1\n', 'chore: init');
  git(repo, ['tag', 'v1.0.0']);
  commitFile(repo, 'a.txt', '2\n', 'chore: tweak docs');
  assert.equal(gameVersion(repo), '1.0.0');

  commitFile(repo, 'a.txt', '3\n', 'fix: fix collision');
  assert.equal(gameVersion(repo), '1.0.1');

  commitFile(repo, 'a.txt', '4\n', 'feat: add shield');
  assert.equal(gameVersion(repo), '1.1.0');

  git(repo, ['tag', 'v1.2.0']);
  commitFile(repo, 'a.txt', '5\n', 'fix: tune shield');
  assert.equal(gameVersion(repo), '1.2.1');

  commitFile(repo, 'a.txt', '6\n', 'feat!: rework campaign');
  assert.equal(gameVersion(repo), '2.0.0');
});

const defaultVersionFile = [
  'package sifuture',
  'class GameVersion {',
  '    static final String NUMBER = "1.0.0"',
  '}',
  'String gameVersionLabel() { return "v" + GameVersion.NUMBER }',
  '',
].join('\n');

test('build injects explicit --version into prepared GameVersion.kf without editing the source file', (t) => {
  const space = aSpace(t);
  const root = aKofProject(space, {
    ...twoFileSources,
    'package.json': JSON.stringify({ version: '1.0.0' }),
    'src/main/kof/sifuture/GameVersion.kf': defaultVersionFile,
  });
  const kof = aFakeKof(space, { artifacts: 'new' });

  const run = runKofProject(root, ['build', '--output', path.join(space, 'web'), '--version', '1.4.2', '--kof', kof]);

  assert.equal(run.code, 0, run.err);
  const prepared = readFileSync(path.join(recordOf(space), 'tree/sifuture/GameVersion.kf'), 'utf8');
  assert.ok(prepared.includes('static final String NUMBER = "1.4.2"'), prepared);
  assert.equal(readFileSync(path.join(root, 'src/main/kof/sifuture/GameVersion.kf'), 'utf8'), defaultVersionFile);
});

test('build rejects an invalid --version before invoking Kof', (t) => {
  const space = aSpace(t);
  const root = aKofProject(space, {
    ...twoFileSources,
    'src/main/kof/sifuture/GameVersion.kf': defaultVersionFile,
  });
  const kof = aFakeKof(space, { artifacts: 'new' });

  const run = runKofProject(root, ['build', '--output', path.join(space, 'web'), '--version', 'v1.2.3', '--kof', kof]);

  assert.equal(run.code, 2);
  assert.match(run.err, /argument --version: invalid version/);
});
