import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { aFakeKof, aKofProject, aSpace, recordOf, runKofProject, writeInto } from './kof-project-harness.ts';

const accepted = JSON.stringify({ success: true, filesChecked: 1, errorCount: 0, diagnostics: [] });

const nestedSources = {
  'kof.toml': '[project]\nname = "sifuture"\n',
  'src/main/kof/sifuture/Main.kf': 'package sifuture\nmain() { println(rules()) }\n',
  'src/main/kof/sifuture/game/Rules.kf': 'package sifuture.game\n// ação\nInt rules() { return 1 }\n',
  'src/main/kof/sifuture/game/notes.txt': 'not a Kof source\n',
  'src/main/kof/sifuture/ui/screen/Screen.kf': 'package sifuture.ui.screen\n',
};

function treeFiles(directory: string): string[] {
  return readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(directory, path.join(entry.parentPath, entry.name)))
    .sort();
}

test('check hands Kof a fresh tree without kof.toml whose entry imports every production package and that is gone afterwards', (t) => {
  const space = aSpace(t);
  const root = aKofProject(space, nestedSources);
  const kof = aFakeKof(space, { payload: accepted });

  const run = runKofProject(root, ['check', '--json', '--kof', kof]);

  assert.equal(run.code, 0, run.err);
  const tree = path.join(recordOf(space), 'tree');
  assert.deepEqual(treeFiles(tree), ['Main.kf', 'sifuture/Main.kf', 'sifuture/game/Rules.kf', 'sifuture/ui/screen/Screen.kf']);
  assert.equal(readFileSync(path.join(tree, 'Main.kf'), 'utf8'), 'import sifuture.*\nimport sifuture.game.*\nimport sifuture.ui.screen.*\n');
  for (const name of ['sifuture/Main.kf', 'sifuture/game/Rules.kf', 'sifuture/ui/screen/Screen.kf']) {
    assert.deepEqual(readFileSync(path.join(tree, name)), readFileSync(path.join(root, 'src/main/kof', name)), name);
  }
  const received = JSON.parse(readFileSync(path.join(recordOf(space), 'argv.json'), 'utf8'));
  assert.equal(existsSync(path.dirname(received[1])), false);
});

test('a Kof executable that cannot run is a preparation error for check and build', (t) => {
  const space = aSpace(t);
  const root = aKofProject(space);
  const missing = path.join(space, 'no-such-kof');

  const checked = runKofProject(root, ['check', '--kof', missing]);
  const built = runKofProject(root, ['build', '--output', path.join(space, 'web'), '--kof', missing]);

  for (const run of [checked, built]) {
    assert.match(run.err, /^error: cannot run Kof: /m);
    assert.equal(run.code, 1);
  }
});

test('the Kof executable comes from --kof before or after the subcommand, then KOF, then kof on PATH', (t) => {
  const space = aSpace(t);
  const root = aKofProject(space);
  const argument = aFakeKof(space, { payload: accepted }, 'argument-kof');
  const other = aFakeKof(space, { payload: accepted }, 'other-kof');
  const environment = aFakeKof(space, { payload: accepted }, 'environment-kof');
  aFakeKof(path.join(space, 'bin'), { payload: accepted }, 'kof');
  const onPath = { ...process.env, PATH: `${path.join(space, 'bin')}${path.delimiter}${process.env.PATH}` };
  const ranOnly = (name: string) => {
    const ran = ['argument-kof', 'other-kof', 'environment-kof', 'bin/kof'].filter((candidate) => existsSync(recordOf(space, candidate)));
    for (const candidate of ran) rmSync(recordOf(space, candidate), { recursive: true });
    return assert.deepEqual(ran, [name]);
  };

  runKofProject(root, ['--kof', argument, 'check'], { ...onPath, KOF: environment });
  ranOnly('argument-kof');
  runKofProject(root, ['check', '--kof', argument], { ...onPath, KOF: environment });
  ranOnly('argument-kof');
  runKofProject(root, ['--kof', other, 'check', '--kof', argument], onPath);
  ranOnly('argument-kof');
  runKofProject(root, ['check'], { ...onPath, KOF: environment });
  ranOnly('environment-kof');
  runKofProject(root, ['check'], { ...onPath, KOF: '' });
  ranOnly('bin/kof');
});

test('a TMPDIR inside the project is refused before Kof runs and is left empty', (t) => {
  const space = aSpace(t);
  const root = aKofProject(space, { ...nestedSources });
  const inside = path.join(root, 'tmp');
  mkdirSync(inside);
  const kof = aFakeKof(space, { payload: accepted });

  const run = runKofProject(root, ['check', '--kof', kof], { ...process.env, TMPDIR: inside });

  assert.match(run.err, /^error: .*TMPDIR/m);
  assert.equal(run.code, 1);
  assert.deepEqual(readdirSync(inside), []);
  assert.equal(existsSync(recordOf(space)), false);
});

test('a TMPDIR below another Kof project is refused before Kof runs and is left empty', (t) => {
  const space = aSpace(t);
  const root = aKofProject(space);
  const elsewhere = path.join(space, 'other-project', 'tmp');
  mkdirSync(elsewhere, { recursive: true });
  writeFileSync(path.join(space, 'other-project', 'kof.toml'), '[project]\nname = "other"\n');
  const kof = aFakeKof(space, { payload: accepted });

  const run = runKofProject(root, ['check', '--kof', kof], { ...process.env, TMPDIR: elsewhere });

  assert.match(run.err, /^error: temporary source has an ancestral kof\.toml; set TMPDIR outside a Kof project$/m);
  assert.equal(run.code, 1);
  assert.deepEqual(readdirSync(elsewhere), []);
  assert.equal(existsSync(recordOf(space)), false);
});

test('missing Kof sources never reach Kof and leave no temporary tree', (t) => {
  const space = aSpace(t);
  const temporary = path.join(space, 'temporary');
  mkdirSync(temporary);
  const withoutSources = aKofProject(path.join(space, 'without'), { 'src/main/kof/sifuture/notes.txt': 'no Kof here\n' });
  const withoutDirectory = aKofProject(path.join(space, 'missing'), { 'README.md': 'nothing else\n' });
  const kof = aFakeKof(space, { payload: accepted });

  const empty = runKofProject(withoutSources, ['check', '--kof', kof], { ...process.env, TMPDIR: temporary });
  const missing = runKofProject(withoutDirectory, ['check', '--kof', kof], { ...process.env, TMPDIR: temporary });

  assert.match(empty.err, /^error: no Kof sources in .*src\/main\/kof$/m);
  assert.equal(empty.code, 1);
  assert.match(missing.err, /^error: source directory is missing: .*src\/main\/kof$/m);
  assert.equal(missing.code, 1);
  assert.equal(existsSync(recordOf(space)), false);
  assert.deepEqual(readdirSync(temporary), []);
});

test('a Kof source the system refuses to read never reaches Kof and leaves no temporary tree', { skip: process.getuid?.() === 0 && 'root reads files with mode 000' }, (t) => {
  const space = aSpace(t);
  const temporary = path.join(space, 'temporary');
  mkdirSync(temporary);
  const root = aKofProject(space, nestedSources);
  const unreadable = path.join(root, 'src/main/kof/sifuture/game/Rules.kf');
  const original = readFileSync(unreadable);
  chmodSync(unreadable, 0);
  const kof = aFakeKof(space, { payload: accepted });

  const run = runKofProject(root, ['check', '--kof', kof], { ...process.env, TMPDIR: temporary });

  assert.match(run.err, /^error: cannot read Kof source .*Rules\.kf: /m);
  assert.equal(run.code, 1);
  assert.equal(existsSync(recordOf(space)), false);
  assert.deepEqual(readdirSync(temporary), []);
  chmodSync(unreadable, 0o644);
  assert.deepEqual(readFileSync(unreadable), original);
});

test('a source directory the system refuses to list never reaches Kof', { skip: process.getuid?.() === 0 && 'root lists directories with mode 000' }, (t) => {
  const space = aSpace(t);
  const root = aKofProject(space, nestedSources);
  const unlisted = path.join(root, 'src/main/kof/sifuture/ui');
  chmodSync(unlisted, 0);
  const kof = aFakeKof(space, { payload: accepted });

  const run = runKofProject(root, ['check', '--kof', kof]);
  chmodSync(unlisted, 0o755);

  assert.match(run.err, /^error: cannot read Kof sources: /m);
  assert.equal(run.code, 1);
  assert.equal(existsSync(recordOf(space)), false);
});

test('check with --fixture hands Kof the fixture as the root entry, next to the production sources', (t) => {
  const space = aSpace(t);
  const root = aKofProject(space, nestedSources);
  const fixture = writeInto(space, 'fixtures/guide.kf', 'import sifuture.game.*\n\nmain() {\n    println(rules())\n}\n');

  const run = runKofProject(root, ['check', '--target', 'js', '--json', '--fixture', fixture, '--kof', aFakeKof(space, { payload: accepted })]);

  assert.equal(run.code, 0, run.err);
  const tree = path.join(recordOf(space), 'tree');
  assert.deepEqual(readFileSync(path.join(tree, 'Main.kf')), readFileSync(fixture));
  assert.deepEqual(treeFiles(tree), ['Main.kf', 'sifuture/Main.kf', 'sifuture/game/Rules.kf', 'sifuture/ui/screen/Screen.kf']);
  assert.deepEqual(JSON.parse(readFileSync(path.join(recordOf(space), 'argv.json'), 'utf8')).slice(2), ['--target', 'js', '--json']);
});

test('a command line the project command does not accept exits 2 with its usage and never runs Kof', (t) => {
  const space = aSpace(t);
  const root = aKofProject(space);
  const kof = aFakeKof(space, { payload: accepted, artifacts: 'new' });
  const output = path.join(space, 'web');
  const refused = [
    [],
    ['--kof', kof],
    ['publish', '--kof', kof],
    ['check', 'extra', '--kof', kof],
    ['check', '--target', 'native', '--kof', kof],
    ['check', '--target', '--kof', kof],
    ['check', '--output', output, '--kof', kof],
    ['check', '--unknown', '--kof', kof],
    ['check', '--json=yes', '--kof', kof],
    ['--json', 'check', '--kof', kof],
    ['build', '--kof', kof],
    ['build', '--target', 'js', '--output', output, '--kof', kof],
    ['--output', output, 'build', '--kof', kof],
  ];

  for (const args of refused) {
    const run = runKofProject(root, args);

    assert.equal(run.code, 2, `${args.join(' ')}: ${run.err}`);
    assert.match(run.err, /^usage: kof-project\.ts /, args.join(' '));
    assert.match(run.err, /^kof-project\.ts: error: /m, args.join(' '));
  }
  assert.equal(existsSync(recordOf(space)), false);
  assert.equal(existsSync(output), false);
});

test('--help prints the usage of the project command and exits 0', (t) => {
  const root = aKofProject(aSpace(t));

  const run = runKofProject(root, ['--help']);

  assert.match(run.out, /^usage: kof-project\.ts /);
  assert.equal(run.code, 0, run.err);
});
