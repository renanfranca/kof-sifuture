import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

const ROOT = path.resolve(import.meta.dirname, '..');
const DEFAULT_BASE_VERSION = '1.0.0';
const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;
const TAG_SEMVER = /^v(\d+)\.(\d+)\.(\d+)$/;
const BREAKING_SUBJECT = /^[a-z]+(\([^)]+\))?!:/;
const BREAKING_BODY = /^BREAKING[ -]CHANGE:/m;
const FEAT_SUBJECT = /^feat(\([^)]+\))?:/;
const PATCH_SUBJECT = /^(fix|perf|revert)(\([^)]+\))?:/;

export type Bump = 'major' | 'minor' | 'patch' | 'none';

const BUMP_RANK: Record<Bump, number> = {
  none: 0,
  patch: 1,
  minor: 2,
  major: 3,
};

export function isSemver(value: string): boolean {
  return SEMVER.test(value);
}

export function commitBump(subject: string, body = ''): Bump {
  if (BREAKING_SUBJECT.test(subject) || BREAKING_BODY.test(body)) {
    return 'major';
  }
  if (FEAT_SUBJECT.test(subject)) {
    return 'minor';
  }
  if (PATCH_SUBJECT.test(subject)) {
    return 'patch';
  }
  return 'none';
}

export function nextVersion(base: string, commits: Array<{ subject: string; body?: string }>): string {
  const match = SEMVER.exec(base);
  if (!match) {
    throw new Error(`invalid base version: '${base}' (expected MAJOR.MINOR.PATCH)`);
  }
  let highest: Bump = 'none';
  for (const commit of commits) {
    const bump = commitBump(commit.subject, commit.body ?? '');
    if (BUMP_RANK[bump] > BUMP_RANK[highest]) {
      highest = bump;
    }
  }
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  if (highest === 'major') return `${major + 1}.0.0`;
  if (highest === 'minor') return `${major}.${minor + 1}.0`;
  if (highest === 'patch') return `${major}.${minor}.${patch + 1}`;
  return base;
}

export function baseVersion(root = ROOT): string {
  const packagePath = path.join(root, 'package.json');
  if (!existsSync(packagePath)) {
    return DEFAULT_BASE_VERSION;
  }
  const pkg = JSON.parse(readFileSync(packagePath, 'utf8')) as { version?: unknown };
  if (typeof pkg.version === 'string') {
    if (!isSemver(pkg.version)) {
      throw new Error(`invalid package.json version: '${pkg.version}' (expected MAJOR.MINOR.PATCH)`);
    }
    return pkg.version;
  }
  return DEFAULT_BASE_VERSION;
}

export function gameVersion(root = ROOT): string {
  const inside = spawnSync('git', ['-C', root, 'rev-parse', '--is-inside-work-tree'], { encoding: 'utf8' });
  if (inside.error || inside.status !== 0) {
    return baseVersion(root);
  }
  const tagsResult = spawnSync(
    'git',
    ['-C', root, 'tag', '--list', 'v[0-9]*.[0-9]*.[0-9]*', '--merged', 'HEAD', '--sort=-v:refname'],
    { encoding: 'utf8' },
  );
  if (tagsResult.error || tagsResult.status !== 0) {
    return baseVersion(root);
  }
  const tag = tagsResult.stdout
    .split('\n')
    .map((line) => line.trim())
    .find((line) => TAG_SEMVER.test(line));
  if (!tag) {
    return baseVersion(root);
  }
  const logResult = spawnSync(
    'git',
    ['-C', root, 'log', `${tag}..HEAD`, '--format=%s%x1f%b%x1e'],
    { encoding: 'utf8' },
  );
  if (logResult.error || logResult.status !== 0) {
    throw new Error(`cannot read git log since ${tag}: ${logResult.stderr || logResult.error?.message || 'unknown error'}`);
  }
  const commits = logResult.stdout
    .split('\x1e')
    .map((record) => record.trim())
    .filter((record) => record.length > 0)
    .map((record) => {
      const separator = record.indexOf('\x1f');
      if (separator === -1) return { subject: record, body: '' };
      return {
        subject: record.slice(0, separator).trim(),
        body: record.slice(separator + 1).trim(),
      };
    });
  return nextVersion(tag.slice(1), commits);
}

function main(argv: string[]): number {
  const { values } = parseArgs({
    args: argv,
    options: { root: { type: 'string' } },
  });
  process.stdout.write(`${gameVersion(values.root ?? ROOT)}\n`);
  return 0;
}

if (import.meta.main) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`error: ${(error as Error).message}\n`);
    process.exitCode = 1;
  }
}
