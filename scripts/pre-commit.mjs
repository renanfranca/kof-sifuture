import { spawnSync } from 'node:child_process';

import { sensorArguments } from './sensor-arguments.mjs';

class UninspectableTree extends Error {}

function git(root, args, accepted = [0]) {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  if (!accepted.includes(result.status)) {
    const reason = (result.stderr ?? '').trim().split('\n')[0] || result.error?.message || `git ${args[0]} exit ${result.status}`;
    throw new UninspectableTree(reason);
  }
  return result;
}

function listed(root, ...args) {
  return git(root, args).stdout.split('\0').filter(Boolean);
}

function outsideTheCommit(root) {
  return [
    ...listed(root, 'diff', '--name-only', '-z').map((file) => `${file} (changes not staged)`),
    ...listed(root, 'ls-files', '--others', '--exclude-standard', '-z').map((file) => `${file} (new file not added)`),
  ];
}

const NO_SUCH_REF = 1;

function merging(root) {
  const mergeHead = git(root, ['rev-parse', '-q', '--verify', 'MERGE_HEAD'], [0, NO_SUCH_REF]);
  if (mergeHead.status === NO_SUCH_REF && mergeHead.stdout.trim() !== '') throw new UninspectableTree('git rev-parse MERGE_HEAD exit 1 with output');
  return mergeHead.status === 0;
}

function refusal(outside) {
  return [
    'pre-commit: the working tree has changes outside this commit, and check would test them too:',
    ...outside.map((entry) => `  ${entry}`),
    'Add them to the commit, or set them aside with `git stash --include-untracked` and commit again.',
    '',
  ].join('\n');
}

function preCommit(root) {
  const outside = outsideTheCommit(root);
  if (outside.length > 0) {
    process.stderr.write(refusal(outside));
    return 1;
  }

  const comparison = merging(root) ? ['--since', 'HEAD', '--merge-head', 'MERGE_HEAD'] : ['--since', 'HEAD'];
  const check = spawnSync('node', ['scripts/check.mjs', ...comparison], { cwd: root, stdio: 'inherit' });
  return check.status ?? 1;
}

const { root } = sensorArguments();
try {
  process.exitCode = preCommit(root);
} catch (error) {
  if (!(error instanceof UninspectableTree)) throw error;
  process.stderr.write(`pre-commit: cannot inspect the working tree: ${error.message}\n`);
  process.exitCode = 1;
}
