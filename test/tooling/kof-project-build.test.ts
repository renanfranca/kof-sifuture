import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { build } from '../../scripts/kof-project.ts';
import { aFakeKof, aKofProject, aSpace, recordOf, runKofProject, twoFileSources, writeInto } from './kof-project-harness.ts';

test('build publishes only when Kof produced the required artifacts, keeps other files and passes a failing exit through', (t) => {
  const space = aSpace(t);
  const root = aKofProject(space);
  const output = path.join(space, 'web');
  writeInto(output, 'index.html', 'old');
  writeInto(output, 'keep.txt', 'keep');

  const nothingProduced = runKofProject(root, ['build', '--output', output, '--kof', aFakeKof(space, {}, 'silent-kof')]);
  const indexAfterNothing = readFileSync(path.join(output, 'index.html'), 'utf8');
  const produced = runKofProject(root, ['build', '--output', output, '--kof', aFakeKof(space, { artifacts: 'new' }, 'producing-kof')]);
  const indexAfterProduced = readFileSync(path.join(output, 'index.html'), 'utf8');
  const failed = runKofProject(root, ['build', '--output', output, '--kof', aFakeKof(space, { artifacts: 'newer', code: 7 }, 'failing-kof')]);

  assert.match(nothingProduced.err, /^error: Kof build returned success without required artifacts: index\.html, Default\.mjs$/m);
  assert.equal(nothingProduced.code, 1);
  assert.equal(indexAfterNothing, 'old');
  assert.equal(produced.code, 0, produced.err);
  assert.equal(indexAfterProduced, 'new');
  assert.equal(readFileSync(path.join(output, 'Default.mjs'), 'utf8'), 'new');
  assert.equal(readFileSync(path.join(output, 'keep.txt'), 'utf8'), 'keep');
  assert.equal(failed.code, 7);
  assert.equal(readFileSync(path.join(output, 'index.html'), 'utf8'), 'new');
});

test('build hands Kof a fresh tree without kof.toml whose entry imports the sifuture package and that is gone afterwards', (t) => {
  const space = aSpace(t);
  const root = aKofProject(space, {
    'kof.toml': '[project]\nname = "sifuture"\n',
    'src/main/kof/sifuture/Main.kf': 'package sifuture\nmain() { println(rules()) }\n',
    'src/main/kof/sifuture/game/Rules.kf': 'package sifuture.game\n// ação\nInt rules() { return 1 }\n',
  });

  const run = runKofProject(root, ['build', '--output', path.join(space, 'web'), '--kof', aFakeKof(space, { artifacts: 'new' })]);

  assert.equal(run.code, 0, run.err);
  const tree = path.join(recordOf(space), 'tree');
  assert.equal(readFileSync(path.join(tree, 'Main.kf'), 'utf8'), 'import sifuture.*\n');
  assert.equal(existsSync(path.join(tree, 'kof.toml')), false);
  for (const name of ['sifuture/Main.kf', 'sifuture/game/Rules.kf']) {
    assert.deepEqual(readFileSync(path.join(tree, name)), readFileSync(path.join(root, 'src/main/kof', name)), name);
  }
  const received = JSON.parse(readFileSync(path.join(recordOf(space), 'argv.json'), 'utf8'));
  assert.equal(existsSync(received[1]), false);
});

test('build copies every project asset into the published assets directory, which exists even without assets', (t) => {
  const space = aSpace(t);
  const withAssets = aKofProject(path.join(space, 'with'), { ...twoFileSources, 'assets/ship.png': new Uint8Array([137, 80, 78, 71, 0, 255]), 'assets/.hidden': 'h' });
  const withoutAssets = aKofProject(path.join(space, 'without'));
  const kof = aFakeKof(space, { artifacts: 'new' });

  const copied = runKofProject(withAssets, ['build', '--output', path.join(space, 'web-with'), '--kof', kof]);
  const empty = runKofProject(withoutAssets, ['build', '--output', path.join(space, 'web-without'), '--kof', kof]);

  assert.equal(copied.code, 0, copied.err);
  assert.deepEqual(readdirSync(path.join(space, 'web-with', 'assets')).sort(), ['.hidden', 'ship.png']);
  assert.deepEqual(readFileSync(path.join(space, 'web-with', 'assets', 'ship.png')), readFileSync(path.join(withAssets, 'assets', 'ship.png')));
  assert.equal(empty.code, 0, empty.err);
  assert.deepEqual(readdirSync(path.join(space, 'web-without', 'assets')), []);
});

test('the exported build compiles a fixture as the root entry of the project sources', (t) => {
  const space = aSpace(t);
  const root = aKofProject(space);
  const fixture = writeInto(space, 'fixtures/boss.kf', 'import sifuture.*\n\nmain() {\n    println(answer())\n}\n');

  const code = build({ output: path.join(space, 'web'), root, fixture, kof: aFakeKof(space, { artifacts: 'new' }) });

  assert.equal(code, 0);
  const tree = path.join(recordOf(space), 'tree');
  assert.deepEqual(readFileSync(path.join(tree, 'Main.kf')), readFileSync(fixture));
  assert.equal(readFileSync(path.join(space, 'web', 'index.html'), 'utf8'), 'new');
});

test('the exported build with modelOnly hands Kof only the game model sources beside the entry', (t) => {
  const space = aSpace(t);
  const root = aKofProject(space, {
    'src/main/kof/sifuture/Main.kf': 'package sifuture\nmain() { println(rules()) }\n',
    'src/main/kof/sifuture/ui/Screen.kf': 'package sifuture.ui\nInt screen() { return 2 }\n',
    'src/main/kof/sifuture/game/Rules.kf': 'package sifuture.game\nInt rules() { return 1 }\n',
    'src/main/kof/sifuture/game/model/Ship.kf': 'package sifuture.game.model\nInt ship() { return 3 }\n',
  });
  const fixture = writeInto(space, 'fixtures/meteor.kf', 'import sifuture.game.*\n\nmain() {\n    println(rules())\n}\n');

  const code = build({ output: path.join(space, 'web'), root, fixture, modelOnly: true, kof: aFakeKof(space, { artifacts: 'new' }) });

  assert.equal(code, 0);
  const tree = path.join(recordOf(space), 'tree');
  assert.deepEqual(readdirSync(tree, { recursive: true, encoding: 'utf8' }).sort(), [
    'Main.kf', 'sifuture', 'sifuture/game', 'sifuture/game/Rules.kf', 'sifuture/game/model', 'sifuture/game/model/Ship.kf',
  ]);
  assert.deepEqual(readFileSync(path.join(tree, 'Main.kf')), readFileSync(fixture));
});

test('the exported build with assets publishes exactly the listed files in the assets directory', (t) => {
  const space = aSpace(t);
  const root = aKofProject(space, { ...twoFileSources, 'assets/a.png': 'a', 'assets/b.png': 'b', 'assets/c.png': 'c' });

  const code = build({ output: path.join(space, 'web'), root, assets: [path.join(root, 'assets/a.png'), path.join(root, 'assets/c.png')], kof: aFakeKof(space, { artifacts: 'new' }) });

  assert.equal(code, 0);
  assert.deepEqual(readdirSync(path.join(space, 'web', 'assets')).sort(), ['a.png', 'c.png']);
  assert.equal(readFileSync(path.join(space, 'web', 'assets', 'c.png'), 'utf8'), 'c');
});
