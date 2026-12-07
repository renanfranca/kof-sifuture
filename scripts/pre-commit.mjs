import { spawnSync } from 'node:child_process';

import { sensorArguments } from './sensor-arguments.mjs';

function listed(root, ...args) {
  return (spawnSync('git', args, { cwd: root, encoding: 'utf8' }).stdout ?? '').split('\0').filter(Boolean);
}

function outsideTheCommit(root) {
  return [
    ...listed(root, 'diff', '--name-only', '-z').map((file) => `${file} (changes not staged)`),
    ...listed(root, 'ls-files', '--others', '--exclude-standard', '-z').map((file) => `${file} (new file not added)`),
  ];
}

function refusal(outside) {
  return [
    'pre-commit: the working tree has changes outside this commit, and check would test them too:',
    ...outside.map((entry) => `  ${entry}`),
    'Add them to the commit, or set them aside with `git stash --include-untracked` and commit again.',
    '',
  ].join('\n');
}

const { root } = sensorArguments();
const outside = outsideTheCommit(root);
if (outside.length > 0) {
  process.stderr.write(refusal(outside));
  process.exitCode = 1;
} else {
  const check = spawnSync('node', ['scripts/check.mjs', '--since', 'HEAD'], { cwd: root, stdio: 'inherit' });
  process.exitCode = check.status ?? 1;
}
