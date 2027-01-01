import assert from 'node:assert/strict';
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { aKofProject, aSpace, repositoryRoot, runKofProject, twoFileSources, writeInto } from './kof-project-harness.ts';

type Diagnostic = { code: string; file: string; severity: string; message: string };

function aCopyOfTheGame(space: string): string {
  const root = aKofProject(space, { 'kof.toml': '[project]\nname = "sifuture"\n' });
  cpSync(path.join(repositoryRoot, 'src/main/kof'), path.join(root, 'src/main/kof'), { recursive: true });
  return root;
}

const errorsOf = (out: string): Diagnostic[] => JSON.parse(out).diagnostics.filter((item: Diagnostic) => item.severity === 'ERROR');

test('a real compile failure exits non-zero and publishes nothing', (t) => {
  const space = aSpace(t);
  const root = aCopyOfTheGame(space);
  const main = path.join(root, 'src/main/kof/sifuture/Main.kf');
  writeFileSync(main, `${readFileSync(main, 'utf8')}\ninvalid syntax @@@\n`);
  const output = path.join(space, 'failed-web');

  const run = runKofProject(root, ['build', '--output', output]);

  assert.notEqual(run.code, 0);
  assert.equal(existsSync(output), false);
});

test('a fixture check reports a package that nothing the fixture uses imports, while the wildcard check of the same sources passes', (t) => {
  const space = aSpace(t);
  const root = aCopyOfTheGame(space);
  const fixture = writeInto(space, 'guide.kf', 'import sifuture.ControlsGuide\nimport kof.ui.*\n\nmain() {\n    var guide = ControlsGuide()\n    println(guide.discardClick)\n}\n');
  const guide = path.join(root, 'src/main/kof/sifuture/ControlsGuide.kf');
  writeInto(root, 'src/main/kof/sifuture/lessons/Hint.kf', 'package sifuture.lessons\n\nclass Hint {\n    public constructor() { }\n}\n');
  writeFileSync(guide, `${readFileSync(guide, 'utf8')}\nHint firstHint() { return Hint() }\n`);

  const withFixture = runKofProject(root, ['check', '--target', 'js', '--json', '--fixture', fixture]);
  const wildcard = runKofProject(root, ['check', '--target', 'js', '--json']);

  assert.notEqual(withFixture.code, 0);
  assert.ok(errorsOf(withFixture.out).some((item) => item.message.includes('Hint')), withFixture.out);
  assert.equal(wildcard.code, 0, wildcard.out + wildcard.err);
});

test('a fixture check accepts the boss browser fixture against the complete game', (t) => {
  const root = aCopyOfTheGame(aSpace(t));

  const run = runKofProject(root, ['check', '--target', 'js', '--json', '--fixture', path.join(repositoryRoot, 'tests/boss.kf')]);

  assert.equal(run.code, 0, run.out + run.err);
});

function withIsolatedProbe(root: string, declaration: string): void {
  writeInto(root, 'src/main/kof/sifuture/probe/Probe.kf', `package sifuture.probe\n\nprobe() {\n    ${declaration}\n}\n`);
}

test('check reports a type error in a production module that nothing imports, on JVM and JS', (t) => {
  const root = aCopyOfTheGame(aSpace(t));
  withIsolatedProbe(root, 'Int x = "texto"');

  for (const target of ['jvm', 'js']) {
    const run = runKofProject(root, ['check', '--target', target, '--json']);

    assert.notEqual(run.code, 0, target);
    assert.ok(errorsOf(run.out).some((item) => item.file.endsWith('Probe.kf')), `${target}: ${run.out}`);
  }
});

test('check accepts a well-typed production module that nothing imports and the unchanged game, on JVM and JS', (t) => {
  const space = aSpace(t);
  const unchanged = aCopyOfTheGame(path.join(space, 'unchanged'));
  const probed = aCopyOfTheGame(path.join(space, 'probed'));
  withIsolatedProbe(probed, 'Int x = 7');

  for (const root of [unchanged, probed]) {
    for (const target of ['jvm', 'js']) {
      const run = runKofProject(root, ['check', '--target', target, '--json']);

      assert.equal(run.code, 0, `${root} ${target}: ${run.out}${run.err}`);
    }
  }
});

test('check on a real two-file project passes, reports an undefined name in a file already removed, and passes again once restored', (t) => {
  const root = aKofProject(aSpace(t));
  const answer = path.join(root, 'src/main/kof/sifuture/Answer.kf');

  for (const target of ['jvm', 'js']) {
    const good = runKofProject(root, ['check', '--target', target, '--json']);
    writeFileSync(answer, 'package sifuture\nInt answer() { return missingSensorProbe }\n');
    const bad = runKofProject(root, ['check', '--target', target, '--json']);
    writeFileSync(answer, twoFileSources['src/main/kof/sifuture/Answer.kf']);
    const restored = runKofProject(root, ['check', '--target', target, '--json']);

    assert.equal(good.code, 0, good.out + good.err);
    assert.equal(JSON.parse(good.out).filesChecked, 1);
    assert.notEqual(bad.code, 0, target);
    const diagnostics: Diagnostic[] = JSON.parse(bad.out).diagnostics;
    assert.ok(diagnostics.some((item) => item.code === 'SEM011' && item.file.endsWith('Answer.kf') && item.message.includes('missingSensorProbe')), bad.out);
    assert.equal(existsSync(diagnostics[0].file), false);
    assert.equal(restored.code, 0, restored.out + restored.err);
  }
});
