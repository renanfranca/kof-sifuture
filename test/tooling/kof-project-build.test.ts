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

test('build keeps the ranking off unless --ranking is passed and only rewrites the prepared source', (t) => {
  const space = aSpace(t);
  const root = aKofProject(space, {
    ...twoFileSources,
    'src/main/kof/sifuture/RankingSetting.kf': 'package sifuture\nclass RankingSetting { static final Bool ON = false }\n',
  });
  const offKof = aFakeKof(space, { artifacts: 'new' }, 'off-kof');
  const onKof = aFakeKof(space, { artifacts: 'new' }, 'on-kof');

  const normal = runKofProject(root, ['build', '--output', path.join(space, 'web-off'), '--kof', offKof]);
  const enabled = runKofProject(root, ['build', '--output', path.join(space, 'web-on'), '--ranking', '--kof', onKof]);

  assert.equal(normal.code, 0, normal.err);
  assert.match(readFileSync(path.join(recordOf(space, 'off-kof'), 'tree/sifuture/RankingSetting.kf'), 'utf8'), /ON = false/);
  assert.equal(enabled.code, 0, enabled.err);
  assert.match(readFileSync(path.join(recordOf(space, 'on-kof'), 'tree/sifuture/RankingSetting.kf'), 'utf8'), /ON = true/);
  assert.match(readFileSync(path.join(root, 'src/main/kof/sifuture/RankingSetting.kf'), 'utf8'), /ON = false/);
});

test('ranking build rejects a missing or repeated setting without invoking Kof', (t) => {
  const space = aSpace(t);
  const kof = aFakeKof(space, { artifacts: 'new' });
  for (const source of ['', 'static final Bool ON = false\nstatic final Bool ON = false\n']) {
    const root = aKofProject(space, {
      ...twoFileSources,
      'src/main/kof/sifuture/RankingSetting.kf': `package sifuture\n${source}`,
    });
    const result = runKofProject(root, ['build', '--output', path.join(space, `web-${source.length}`), '--ranking', '--kof', kof]);

    assert.equal(result.code, 1);
    assert.match(result.err, /error: .*RankingSetting\.kf/);
    assert.equal(existsSync(recordOf(space)), false);
  }
});

const localSetting = 'package sifuture\nclass RankingSetting {\n    static final Bool ON = false\n    static final String ADDRESS = "http://127.0.0.1:8787/ranking"\n}\n';

test('ranking build uses the local address unless another one is given, and only in the prepared source', (t) => {
  const space = aSpace(t);
  const root = aKofProject(space, { ...twoFileSources, 'src/main/kof/sifuture/RankingSetting.kf': localSetting });
  const localKof = aFakeKof(space, { artifacts: 'new' }, 'local-kof');
  const onlineKof = aFakeKof(space, { artifacts: 'new' }, 'online-kof');

  const local = runKofProject(root, ['build', '--output', path.join(space, 'web-local'), '--ranking', '--kof', localKof]);
  const online = runKofProject(root, ['build', '--output', path.join(space, 'web-online'), '--ranking', '--ranking-address', 'https://ranking.example/ranking', '--kof', onlineKof]);

  assert.deepEqual([local.code, online.code], [0, 0], local.err + online.err);
  assert.equal(readFileSync(path.join(recordOf(space, 'local-kof'), 'tree/sifuture/RankingSetting.kf'), 'utf8'), localSetting.replace('ON = false', 'ON = true'));
  assert.equal(
    readFileSync(path.join(recordOf(space, 'online-kof'), 'tree/sifuture/RankingSetting.kf'), 'utf8'),
    'package sifuture\nclass RankingSetting {\n    static final Bool ON = true\n    static final String ADDRESS = "https://ranking.example/ranking"\n}\n',
  );
  assert.equal(readFileSync(path.join(root, 'src/main/kof/sifuture/RankingSetting.kf'), 'utf8'), localSetting);
});

test('build refuses a ranking address the game could not use, before invoking Kof', (t) => {
  const space = aSpace(t);
  const root = aKofProject(space, { ...twoFileSources, 'src/main/kof/sifuture/RankingSetting.kf': localSetting });
  const kof = aFakeKof(space, { artifacts: 'new' });
  const refused = [
    ['--ranking', '--ranking-address', ''],
    ['--ranking', '--ranking-address', 'ranking.example/ranking'],
    ['--ranking', '--ranking-address', 'https://ranking.example/'],
    ['--ranking', '--ranking-address', 'https://ranking.example/ranking"'],
    ['--ranking', '--ranking-address', 'https://${host}/ranking'],
    ['--ranking-address', 'https://ranking.example/ranking'],
  ];

  for (const options of refused) {
    const run = runKofProject(root, ['build', '--output', path.join(space, 'web'), ...options, '--kof', kof]);

    assert.equal(run.code, 2, options.join(' '));
    assert.match(run.err, /error: argument --ranking-address: /, options.join(' '));
  }
  assert.equal(existsSync(recordOf(space)), false);
});

test('check does not accept the build-only ranking option', (t) => {
  const space = aSpace(t);
  const root = aKofProject(space);

  const result = runKofProject(root, ['check', '--ranking', '--kof', aFakeKof(space)]);

  assert.equal(result.code, 2);
  assert.match(result.err, /unrecognized arguments: --ranking/);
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

const generatedPage = '<div id="kof-root"></div><script type="module" src="Default.mjs"></script>';

const pageFiles = { ...twoFileSources, 'web/index.html': '<div id="kof-root"></div><script type="module" src="page.mjs"></script>', 'web/page.mjs': "import './Default.mjs';" };

test('build publishes the project page and its files in place of the page that Kof generated', (t) => {
  const space = aSpace(t);
  const root = aKofProject(space, pageFiles);
  const output = path.join(space, 'web');

  const run = runKofProject(root, ['build', '--output', output, '--kof', aFakeKof(space, { artifacts: generatedPage })]);

  assert.equal(run.code, 0, run.err);
  assert.equal(readFileSync(path.join(output, 'index.html'), 'utf8'), pageFiles['web/index.html']);
  assert.equal(readFileSync(path.join(output, 'page.mjs'), 'utf8'), pageFiles['web/page.mjs']);
  assert.equal(readFileSync(path.join(output, 'Default.mjs'), 'utf8'), generatedPage);
});

test('build names what the generated page lost when the project page can no longer replace it, and keeps the previous output', (t) => {
  const space = aSpace(t);
  const root = aKofProject(space, pageFiles);
  const output = path.join(space, 'web');
  writeInto(output, 'index.html', 'old');

  const withoutRoot = runKofProject(root, ['build', '--output', output, '--kof', aFakeKof(space, { artifacts: '<script type="module" src="Default.mjs"></script>' }, 'rootless-kof')]);
  const withoutScript = runKofProject(root, ['build', '--output', output, '--kof', aFakeKof(space, { artifacts: '<div id="kof-root"></div>' }, 'scriptless-kof')]);

  assert.equal(withoutRoot.code, 1);
  assert.match(withoutRoot.err, /^error: the page generated by Kof has no id="kof-root"; web\/index\.html needs a review$/m);
  assert.equal(withoutScript.code, 1);
  assert.match(withoutScript.err, /^error: the page generated by Kof has no src="Default\.mjs"; web\/index\.html needs a review$/m);
  assert.equal(readFileSync(path.join(output, 'index.html'), 'utf8'), 'old');
});
