import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

export const BASE = 'main';

function git(root, ...args) {
  return spawnSync('git', args, { cwd: root, encoding: 'utf8' });
}

function paths(result) {
  return (result.stdout ?? '').split('\0').filter(Boolean);
}

function mergeBaseOf(root, base) {
  const mergeBase = git(root, 'merge-base', base, 'HEAD');
  if (mergeBase.status !== 0) return { unavailable: [`cannot compare with \`${base}\`: ${mergeBase.stderr.trim()}`] };
  return { commit: mergeBase.stdout.trim() };
}

export function changedAgainstBase(root, base = BASE) {
  const mergeBase = mergeBaseOf(root, base);
  if (mergeBase.unavailable) return mergeBase;

  const changed = paths(git(root, 'diff', '--name-only', '-z', '--diff-filter=d', mergeBase.commit));
  const untracked = paths(git(root, 'ls-files', '--others', '--exclude-standard', '-z'));

  return { files: [...new Set([...changed, ...untracked])].filter((file) => existsSync(path.join(root, file))).sort() };
}

export function changedKofFiles(root, base = BASE) {
  const changes = changedAgainstBase(root, base);
  if (changes.unavailable) return changes;

  return { files: changes.files.filter((file) => file.endsWith('.kf')) };
}

export function allKofFiles(root) {
  const tracked = paths(git(root, 'ls-files', '-z', '--', '*.kf'));
  const untracked = paths(git(root, 'ls-files', '--others', '--exclude-standard', '-z', '--', '*.kf'));

  return [...new Set([...tracked, ...untracked])].filter((file) => existsSync(path.join(root, file))).sort();
}

const RENAMED_OR_COPIED = /^[RC]/;

export function dirtyPaths(root) {
  const entries = paths(git(root, 'status', '--porcelain=v1', '-z', '--untracked-files=all'));
  const dirty = [];
  for (let at = 0; at < entries.length; at += 1) {
    dirty.push(entries[at].slice(3));
    if (RENAMED_OR_COPIED.test(entries[at])) at += 1;
  }
  return [...new Set(dirty)].sort();
}

export function publishableFiles(root) {
  return paths(git(root, 'ls-files', '-co', '--exclude-standard', '-z'))
    .filter((file) => existsSync(path.join(root, file)))
    .sort();
}

const HUNK = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/;
const NEW_SIDE = '+++ b/';
const QUOTED_BY_GIT = /["\\\x00-\x1f\x7f]/;
const LINE_DIFF = ['-U0', '--inter-hunk-context=0', '-M', '--no-color', '--no-ext-diff', '--src-prefix=a/', '--dst-prefix=b/', '--diff-filter=d'];

function addedRanges(diff) {
  const sections = new Map();
  let section = null;
  let added = false;
  for (const line of diff.split('\n')) {
    if (line.startsWith('diff --git ')) {
      section = null;
      added = false;
    } else if (section === null && (line.startsWith('new file mode') || line === '--- /dev/null')) {
      added = true;
    } else if (section === null && line.startsWith(NEW_SIDE)) {
      section = { whole: added, ranges: [] };
      sections.set(line.slice(NEW_SIDE.length).replace(/\t$/, ''), section);
    } else if (section !== null) {
      const hunk = line.match(HUNK);
      const first = Number(hunk?.[1]);
      const count = Number(hunk?.[2] ?? 1);
      if (hunk && count > 0) section.ranges.push([first, first + count - 1]);
    }
  }
  return sections;
}

export function changedLineScope(root, directory, files, base = BASE) {
  const mergeBase = mergeBaseOf(root, base);
  if (mergeBase.unavailable) return mergeBase;

  const diff = git(root, '-c', 'core.quotePath=false', 'diff', ...LINE_DIFF, mergeBase.commit, '--', directory);
  if (diff.status !== 0) return { unavailable: [`cannot read the changed lines against \`${base}\`: ${diff.stderr.trim()}`] };
  const sections = addedRanges(diff.stdout);
  const untracked = new Set(paths(git(root, 'ls-files', '--others', '--exclude-standard', '-z')));
  const quoted = files.filter((file) => !untracked.has(file) && QUOTED_BY_GIT.test(file));
  if (quoted.length > 0) return { unavailable: quoted.map((file) => `cannot read the changed lines of ${JSON.stringify(file)}: Git quotes its name`) };

  const entries = [];
  const addNoLines = [];
  for (const file of files) {
    const section = sections.get(file) ?? { whole: false, ranges: [] };
    if (untracked.has(file) || section.whole) entries.push(file);
    else if (section.ranges.length > 0) entries.push({ path: file, lines: section.ranges });
    else addNoLines.push(file);
  }
  return { entries, addNoLines };
}
