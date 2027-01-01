import assert from 'node:assert/strict';
import { test } from 'node:test';

import { aProject, assertKofChecks, git, runSensor, writeInto } from './project.mjs';

const deciding = (name, operators) =>
  `Bool ${name}(Int a) {\n    return a > 0${Array.from({ length: operators }, (_, i) => ` && a != ${i + 1}`).join('')}\n}\n`;

test('lint sensor reports an explicit Kof file over the complexity limit with location, ID and guide', () => {
  const root = aProject({ 'src/main/kof/Rules.kf': deciding('classify', 10) });
  assertKofChecks(root, 'src/main/kof/Rules.kf');

  const report = runSensor('lint-sensor.mjs', root, 'src/main/kof/Rules.kf');

  assert.equal(report.code, 1, report.err);
  assert.match(report.out, /^SENSOR lint: FAIL \(1 finding\)/);
  assert.match(report.out, /src\/main\/kof\/Rules\.kf:1:1 ERROR high-complexity/);
  assert.match(report.out, /`classify` has complexity 11; the limit is 10\./);
  assert.match(report.out, /HIGH-COMPLEXITY\n {2}Every branch is a path/);
});

test('lint sensor without paths analyses whole Kof files changed against main and leaves unchanged ones out', () => {
  const root = aProject({ 'src/main/kof/Old.kf': deciding('old', 10), 'src/main/kof/Touched.kf': 'Int touched() { return 1 }\n' });
  git(root, 'commit', '-q', '-m', 'base');
  git(root, 'switch', '-q', '-c', 'feature');
  writeInto(root, 'src/main/kof/Touched.kf', `Int touched() { return 1 }\n${deciding('committed', 10)}`);
  git(root, 'commit', '-q', '-am', 'touch');
  writeInto(root, 'src/main/kof/New.kf', deciding('untracked', 10));
  ['Old.kf', 'Touched.kf', 'New.kf'].forEach((name) => assertKofChecks(root, `src/main/kof/${name}`));

  const report = runSensor('lint-sensor.mjs', root);

  assert.equal(report.code, 1, report.err);
  assert.match(report.out, /^SENSOR lint: FAIL \(2 findings\)/);
  assert.match(report.out, /src\/main\/kof\/Touched\.kf:2:1 ERROR high-complexity/);
  assert.match(report.out, /src\/main\/kof\/New\.kf:1:1 ERROR high-complexity/);
  assert.doesNotMatch(report.out, /Old\.kf/);
});

test('lint sensor says it skipped when no Kof file changed against main, instead of passing', () => {
  const root = aProject({ 'src/main/kof/Old.kf': deciding('old', 10) });
  git(root, 'commit', '-q', '-m', 'base');
  writeInto(root, 'README.md', '# Only prose changed\n');

  const report = runSensor('lint-sensor.mjs', root);

  assert.equal(report.code, 0, report.err);
  assert.equal(report.out, 'SENSOR lint: SKIP (no Kof files changed against main)\n');
});

test('lint sensor since HEAD analyses only Kof files not committed yet', () => {
  const root = aProject({ 'src/main/kof/Old.kf': 'Int old() { return 1 }\n', 'src/main/kof/Touched.kf': 'Int touched() { return 1 }\n' });
  git(root, 'commit', '-q', '-m', 'base');
  git(root, 'switch', '-q', '-c', 'feature');
  writeInto(root, 'src/main/kof/Old.kf', `Int old() { return 1 }\n${deciding('committed', 10)}`);
  git(root, 'commit', '-q', '-am', 'committed on the branch');
  writeInto(root, 'src/main/kof/Touched.kf', `Int touched() { return 1 }\n${deciding('pending', 10)}`);
  ['Old.kf', 'Touched.kf'].forEach((name) => assertKofChecks(root, `src/main/kof/${name}`));

  const sinceHead = runSensor('lint-sensor.mjs', root, '--since', 'HEAD');
  git(root, 'commit', '-q', '-am', 'everything committed');
  const nothingPending = runSensor('lint-sensor.mjs', root, '--since', 'HEAD');

  assert.equal(sinceHead.code, 1, sinceHead.err);
  assert.match(sinceHead.out, /^SENSOR lint: FAIL \(1 finding\)/);
  assert.match(sinceHead.out, /src\/main\/kof\/Touched\.kf:2:1 ERROR high-complexity/);
  assert.doesNotMatch(sinceHead.out, /Old\.kf/);
  assert.equal(nothingPending.out, 'SENSOR lint: SKIP (no Kof files changed against HEAD)\n');
});

test('lint sensor during a merge with the merge head leaves out a finding that only came from main', () => {
  const root = aProject({ 'src/main/kof/Old.kf': 'Int old() { return 1 }\n', 'src/main/kof/Touched.kf': 'Int touched() { return 1 }\n' });
  git(root, 'commit', '-q', '-m', 'base');
  git(root, 'branch', 'feature');
  writeInto(root, 'src/main/kof/Old.kf', `Int old() { return 1 }\n${deciding('fromMain', 10)}`);
  writeInto(root, 'src/main/kof/Touched.kf', 'Int touched() { return 2 }\n');
  git(root, 'commit', '-q', '-am', 'on main');
  git(root, 'switch', '-q', 'feature');
  writeInto(root, 'src/main/kof/Touched.kf', 'Int touched() { return 3 }\n');
  git(root, 'commit', '-q', '-am', 'on the branch');
  git(root, 'merge', '-q', 'main');
  writeInto(root, 'src/main/kof/Touched.kf', `Int touched() { return 2 }\n${deciding('resolved', 10)}`);
  git(root, 'add', '-A');
  ['Old.kf', 'Touched.kf'].forEach((name) => assertKofChecks(root, `src/main/kof/${name}`));

  const merging = runSensor('lint-sensor.mjs', root, '--since', 'HEAD', '--merge-head', 'MERGE_HEAD');

  assert.equal(merging.code, 1, merging.err);
  assert.match(merging.out, /^SENSOR lint: FAIL \(1 finding\)/);
  assert.match(merging.out, /src\/main\/kof\/Touched\.kf:2:1 ERROR high-complexity/);
  assert.doesNotMatch(merging.out, /Old\.kf/);
});

test('lint sensor reports a wildcard import of the project and teaches to name the files', () => {
  const root = aProject({
    'src/main/kof/demo/game/Rules.kf': 'package demo.game\n\nInt rules() { return 1 }\n',
    'src/main/kof/demo/Play.kf': 'package demo\n\nimport demo.game.*\n\nInt play() { return rules() }\n',
    'src/main/kof/Main.kf': 'import demo.Play\n\nmain() { println(play()) }\n',
  });
  assertKofChecks(root, 'src/main/kof/Main.kf');

  const report = runSensor('lint-sensor.mjs', root, 'src/main/kof/demo/Play.kf');

  assert.equal(report.code, 1, report.err);
  assert.match(report.out, /demo\/Play\.kf:3:1 ERROR wildcard-import\n {2}`import demo\.game\.\*` brings every file of the package, tests included\./);
  assert.match(report.out, /WILDCARD-IMPORT\n {2}Import each file by name/);
});

const careless = `class Fixture {
    static Int shared = 0
}

void setup() {
    Fixture.shared = 41
}

test "prints only" {
    println(Fixture.shared)
}

test "branches and loops" {
    for (var i = 0; i < 2; i = i + 1) {
        if (i > 0) {
            assert(i == 1)
        }
    }
}

test "long arrange" {
${Array.from({ length: 9 }, (_, i) => `    var v${i} = ${i}\n`).join('')}    assert(v0 == 0)
}
`;

test('lint sensor reports the five test-design rules with Kof guides', () => {
  const root = aProject({ 'src/test/kof/CarelessTest.kf': careless });
  assertKofChecks(root, 'src/test/kof/CarelessTest.kf');

  const report = runSensor('lint-sensor.mjs', root, 'src/test/kof/CarelessTest.kf');

  assert.equal(report.code, 1, report.err);
  assert.match(report.out, /CarelessTest\.kf:6:5 ERROR mystery-guest\n {2}`Fixture\.shared` is filled in by a hook/);
  assert.match(report.out, /CarelessTest\.kf:9:1 ERROR assertion-free-test\n {2}`prints only` asserts nothing/);
  assert.match(report.out, /CarelessTest\.kf:14:5 ERROR looping-test\n {2}`branches and loops` loops here/);
  assert.match(report.out, /CarelessTest\.kf:15:9 ERROR branching-test\n {2}`branches and loops` branches here/);
  assert.match(report.out, /CarelessTest\.kf:21:1 ERROR unnamed-arrange\n {2}9 statements before `long arrange` asserts anything; the limit is 8\./);
  assert.match(report.out, /LOOPING-TEST\n.*\n {2}Use `testRows` from `kof\.test`/);
  assert.match(report.out, /MYSTERY-GUEST\n {2}Mystery Guest\./);
  assert.doesNotMatch(report.out, /it\.each|beforeEach|`let`/);
});

const commented = `// first line of a paragraph
// second line of the paragraph
Int one() { return 1 }
// var speed = 4
Int two() { return 2 }
// TODO speed it up, see \`oldSpeed()\`
main() {
    println("// TODO not a comment" + one() + two())
}
`;

test('lint sensor reports the four comment rules with guides, and ignores comment-like strings', () => {
  const root = aProject({ 'src/main/kof/Commented.kf': commented });
  assertKofChecks(root, 'src/main/kof/Commented.kf');

  const report = runSensor('lint-sensor.mjs', root, 'src/main/kof/Commented.kf');

  assert.equal(report.code, 1, report.err);
  assert.match(report.out, /^SENSOR lint: FAIL \(4 findings\)/);
  assert.match(report.out, /Commented\.kf:1:1 ERROR long-comment\n {2}This comment is 2 lines\./);
  assert.match(report.out, /Commented\.kf:4:1 ERROR commented-out-code\n {2}This comment is commented-out code/);
  assert.match(report.out, /Commented\.kf:6:1 ERROR deferred-work\n {2}`TODO` marks deferred work/);
  assert.match(report.out, /Commented\.kf:6:1 ERROR stale-comment\n {2}`oldSpeed\(\)` is not in this file/);
  assert.match(report.out, /LONG-COMMENT\n(.*\n)*.*AGENTS\.md/);
  assert.doesNotMatch(report.out, /Commented\.kf:8/);
});
