import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { aSpace, repositoryRoot, writeInto } from './kof-project-harness.ts';

const launcher = (name: string) => path.join(repositoryRoot, 'scripts', 'kof-sensors', name);

function launch(name: string, args: string[], env: NodeJS.ProcessEnv) {
  const result = spawnSync(process.execPath, [launcher(name), ...args], { encoding: 'utf8', env });
  return { code: result.status, out: result.stdout, err: result.stderr };
}

function anExecutable(directory: string, name: string, body: string): string {
  const file = writeInto(directory, name, `#!/bin/sh\n${body}\n`);
  chmodSync(file, 0o755);
  return file;
}

function onlyOnPath(bin: string): NodeJS.ProcessEnv {
  const { KOF: _kof, KOF_JAR: _jar, ...rest } = process.env;
  return { ...rest, PATH: `${bin}${path.delimiter}/usr/bin${path.delimiter}/bin` };
}

test('run and test refuse to start without a Kof executable', (t) => {
  const bin = path.join(aSpace(t), 'bin');
  mkdirSync(bin);

  for (const name of ['run', 'test']) {
    const run = launch(name, ['.'], onlyOnPath(bin));

    assert.equal(run.err, 'Kof executable unavailable; select KOF or PATH\n', name);
    assert.equal(run.code, 1, name);
  }
});

test('run and test refuse to start without the Kof jar beside the real launcher or at KOF_JAR', (t) => {
  const space = aSpace(t);
  const kof = anExecutable(path.join(space, 'kof-install', 'bin'), 'kof', 'echo "kof 0.0.0"');
  const bin = path.join(space, 'bin');
  mkdirSync(bin);
  const missingJar = path.join(space, 'elsewhere', 'kof.jar');

  for (const name of ['run', 'test']) {
    const beside = launch(name, ['.'], { ...onlyOnPath(bin), KOF: kof });
    const selected = launch(name, ['.'], { ...onlyOnPath(bin), KOF: kof, KOF_JAR: missingJar });

    assert.equal(beside.err, `Official Kof jar unavailable: ${path.join(space, 'kof-install', 'lib', 'kof.jar')}\n`, name);
    assert.equal(beside.code, 1, name);
    assert.equal(selected.err, `Official Kof jar unavailable: ${missingJar}\n`, name);
    assert.equal(selected.code, 1, name);
  }
});

test('run refuses to package a changed analyser without the JDK jar tool on PATH', (t) => {
  const space = aSpace(t);
  const module = path.join(space, 'kof-sensors');
  readdirSync(launcher('.'))
    .filter((name) => ['run', 'pom.xml'].includes(name) || name.endsWith('.ts'))
    .forEach((name) => cpSync(launcher(name), path.join(module, name)));
  cpSync(launcher('src/main'), path.join(module, 'src', 'main'), { recursive: true });
  anExecutable(path.join(space, 'kof-install', 'bin'), 'kof', 'echo "kof 0.0.0"');
  writeInto(space, 'kof-install/lib/kof.jar', '');
  const bin = path.join(space, 'bin');
  anExecutable(bin, 'mvn', 'exit 0');

  const result = spawnSync(process.execPath, [path.join(module, 'run'), '--findings', '.', 'src/main/kof/Probe.kf'],
    { encoding: 'utf8', env: { ...process.env, KOF: path.join(space, 'kof-install', 'bin', 'kof'), PATH: bin } });

  assert.equal(result.stderr, 'jar unavailable on PATH; install the JDK to package the Kof analyser\n');
  assert.equal(result.stdout, '');
  assert.equal(result.status, 1);
});

test('verify-kofmut refuses a missing KofMut, an installation without image.json and a dirty checkout', (t) => {
  const space = aSpace(t);
  const empty = path.join(space, 'empty-bin');
  mkdirSync(empty);
  const bare = path.join(space, 'bare-bin');
  const bareKofMut = anExecutable(bare, 'kof-mut', 'echo "KofMut 0.0.0"');
  const installed = path.join(space, 'installed-bin');
  anExecutable(installed, 'kof-mut', 'echo "KofMut 0.0.0"');
  writeFileSync(path.join(installed, 'image.json'), JSON.stringify({ id: 'probe', runtimeSources: [] }));
  const checkout = path.join(space, 'kof-mut-checkout');
  mkdirSync(checkout);
  spawnSync('git', ['init', '-q', checkout]);
  writeFileSync(path.join(checkout, 'untracked.txt'), 'dirty\n');
  const out = path.join(space, 'out');

  const missing = launch('verify-kofmut', [checkout, out], onlyOnPath(empty));
  const withoutImage = launch('verify-kofmut', [checkout, out], onlyOnPath(bare));
  const dirty = launch('verify-kofmut', [checkout, out], onlyOnPath(installed));

  assert.equal(missing.err, 'kof-mut unavailable on PATH; install KofMut with ./install.sh\n');
  assert.equal(missing.code, 1);
  assert.equal(withoutImage.err, `kof-mut on PATH is not a KofMut installation: ${bareKofMut} has no image.json beside it; install KofMut with ./install.sh\n`);
  assert.equal(withoutImage.code, 1);
  assert.equal(dirty.err, `KofMut checkout is dirty: ${checkout}\n`);
  assert.equal(dirty.code, 1);
});

test('verify-kofmut exits 1 and names the failed expectation when KofMut does not announce one report', (t) => {
  const space = aSpace(t);
  const installed = path.join(space, 'installed-bin');
  anExecutable(installed, 'kof-mut', 'if [ "$1" = "--version" ]; then echo "KofMut 0.0.0"; fi');
  anExecutable(installed, 'kof', 'echo "kof 0.0.0"');
  writeFileSync(path.join(installed, 'image.json'), JSON.stringify({ id: 'probe', runtimeSources: [] }));
  const checkout = path.join(space, 'kof-mut-checkout');
  writeInto(checkout, 'fixtures/detected/scope.json', '["src/math/Calc.kf"]\n');
  const git = (...args: string[]) => spawnSync('git', ['-C', checkout, '-c', 'user.email=probe@example.invalid', '-c', 'user.name=probe', ...args]);
  git('init', '-q');
  git('add', '-A');
  git('commit', '-q', '-m', 'fixtures');

  const run = launch('verify-kofmut', [checkout, path.join(space, 'out')], onlyOnPath(installed));

  assert.match(run.err, /^verify-kofmut: expected one reportPath announcement, found 0\n/);
  assert.equal(run.code, 1);
});
