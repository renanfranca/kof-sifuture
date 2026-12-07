import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { aProject, git, runSensorWith, writeInto } from './project.mjs';

const checkStub = `import { appendFileSync } from 'node:fs';
appendFileSync('check.log', process.argv.slice(2).join(' ') + '\\n');
process.exitCode = Number(process.env.CHECK_EXIT ?? 0);
`;

function aCommittingProject() {
  const root = aProject({
    'scripts/check.mjs': checkStub,
    'src/main/kof/sifuture/game/Meteor.kf': 'main() {\n}\n',
    'src/main/kof/sifuture/game/Background.kf': 'main() {\n}\n',
    '.gitignore': 'check.log\nbuild/\n',
  });
  git(root, 'commit', '-q', '-m', 'base');
  return root;
}

function checkCalls(root) {
  const log = path.join(root, 'check.log');
  return existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : [];
}

function stageMeteorChange(root) {
  writeInto(root, 'src/main/kof/sifuture/game/Meteor.kf', 'main() {\n    println(1)\n}\n');
  git(root, 'add', '-A');
  return root;
}

test('with everything staged, pre-commit runs check since HEAD and answers with its exit', () => {
  const root = stageMeteorChange(aCommittingProject());

  const green = runSensorWith({ ...process.env, CHECK_EXIT: '0' }, 'pre-commit.mjs', root);
  const red = runSensorWith({ ...process.env, CHECK_EXIT: '1' }, 'pre-commit.mjs', root);

  assert.equal(green.code, 0, green.out + green.err);
  assert.equal(red.code, 1, red.out + red.err);
  assert.deepEqual(checkCalls(root), ['--since HEAD', '--since HEAD']);
});

const refusal = /^pre-commit: the working tree has changes outside this commit, and check would test them too:\n/;
const wayOut = /\nAdd them to the commit, or set them aside with `git stash --include-untracked` and commit again\.\n$/;

test('a staged file changed again on disk is refused before check runs', () => {
  const root = stageMeteorChange(aCommittingProject());
  writeInto(root, 'src/main/kof/sifuture/game/Meteor.kf', 'main() {\n    println(2)\n}\n');

  const report = runSensorWith(process.env, 'pre-commit.mjs', root);

  assert.equal(report.code, 1);
  assert.match(report.err, refusal);
  assert.match(report.err, /\n {2}src\/main\/kof\/sifuture\/game\/Meteor\.kf \(changes not staged\)\n/);
  assert.match(report.err, wayOut);
  assert.deepEqual(checkCalls(root), []);
});

test('another file changed without git add and a new file not added are both listed by their whole names', () => {
  const root = stageMeteorChange(aCommittingProject());
  writeInto(root, 'src/main/kof/sifuture/game/Background.kf', 'main() {\n    println(3)\n}\n');
  writeInto(root, 'notes about meteors.txt', 'draft\n');

  const report = runSensorWith(process.env, 'pre-commit.mjs', root);

  assert.equal(report.code, 1);
  assert.match(report.err, refusal);
  assert.match(report.err, /\n {2}src\/main\/kof\/sifuture\/game\/Background\.kf \(changes not staged\)\n/);
  assert.match(report.err, /\n {2}notes about meteors\.txt \(new file not added\)\n/);
  assert.doesNotMatch(report.err, /Meteor\.kf/);
  assert.deepEqual(checkCalls(root), []);
});

test('files ignored by .gitignore do not keep the commit from running check', () => {
  const root = stageMeteorChange(aCommittingProject());
  writeInto(root, 'build/output.txt', 'generated\n');

  const report = runSensorWith(process.env, 'pre-commit.mjs', root);

  assert.equal(report.code, 0, report.out + report.err);
  assert.deepEqual(checkCalls(root), ['--since HEAD']);
});
