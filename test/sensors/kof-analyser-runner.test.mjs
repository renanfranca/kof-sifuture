import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';

import { aProject, assertKofChecks, repositoryRoot } from './project.mjs';

const realModule = path.join(repositoryRoot, 'scripts', 'kof-sensors');
const probe = 'src/main/kof/Probe.kf';

function realCommand(name) {
  return spawnSync('sh', ['-c', `command -v ${name}`], { encoding: 'utf8' }).stdout.trim();
}

const realMvn = realCommand('mvn');
const realJava = realCommand('java');

function waitFor(file) {
  return `i=0; while [ ! -e "${file}" ] && [ $i -lt 600 ]; do sleep 0.1; i=$((i + 1)); done`;
}

function writeStub(bin, name, body) {
  const file = path.join(bin, name);
  writeFileSync(file, `#!/bin/sh\n${body}\n`);
  chmodSync(file, 0o755);
}

function anAnalyserCopy() {
  const scratch = mkdtempSync(path.join(tmpdir(), 'sifuture-analyser-'));
  const module = path.join(scratch, 'kof-sensors');
  mkdirSync(module);
  readdirSync(realModule)
    .filter((name) => ['run', 'pom.xml'].includes(name) || name.endsWith('.ts'))
    .forEach((name) => cpSync(path.join(realModule, name), path.join(module, name)));
  cpSync(path.join(realModule, 'src', 'main'), path.join(module, 'src', 'main'), { recursive: true });

  const bin = path.join(scratch, 'bin');
  mkdirSync(bin);
  const mvnLog = path.join(scratch, 'mvn.log');
  writeStub(bin, 'mvn', [
    `echo "$*" >> "${mvnLog}"`,
    'if [ -n "$EMPTY_BUILD_THEN" ]; then',
    '  pom=; previous=',
    '  for argument in "$@"; do [ "$previous" = "-f" ] && pom=$argument; previous=$argument; done',
    '  find "$(dirname "$pom")/target" -name "*.class" -delete',
    '  touch "$EMPTY_BUILD_THEN/release"',
    `  ${waitFor('$EMPTY_BUILD_THEN/done')}`,
    'fi',
    `exec "${realMvn}" "$@"`,
  ].join('\n'));
  writeStub(bin, 'java', [
    'case " $* " in *" sifuture.sensors.Main "*)',
    '  if [ -n "$HOLD_JAVA" ]; then',
    '    touch "$HOLD_JAVA/started"',
    `    ${waitFor('$HOLD_JAVA/release')}`,
    '  fi;;',
    'esac',
    `exec "${realJava}" "$@"`,
  ].join('\n'));

  const root = aProject({ [probe]: 'Int probe() { return 1 }\n' });
  assertKofChecks(root, probe);

  return {
    module,
    root,
    sources: path.join(module, 'src', 'main', 'java', 'sifuture', 'sensors'),
    mavenCalls: () => (existsSync(mvnLog) ? readFileSync(mvnLog, 'utf8').split('\n').filter(Boolean).length : 0),
    forgetMavenCalls: () => rmSync(mvnLog, { force: true }),
    analyse(env = {}, started = () => {}) {
      return new Promise((resolve) => {
        const child = spawn(process.execPath, [path.join(module, 'run'), '--findings', root, probe], {
          env: { ...process.env, ...env, PATH: `${bin}${path.delimiter}${process.env.PATH}` },
          detached: true,
        });
        started(child);
        let out = '';
        let err = '';
        child.stdout.on('data', (chunk) => (out += chunk));
        child.stderr.on('data', (chunk) => (err += chunk));
        child.on('close', (code) => resolve({ code, out, err }));
      });
    },
  };
}

function report(run) {
  try {
    return JSON.parse(run.out);
  } catch {
    return null;
  }
}

function assertAnalysed(run) {
  assert.equal(run.code, 0, run.err);
  assert.equal(report(run)?.success, true, run.out);
}

function until(file) {
  return new Promise((resolve) => {
    const poll = setInterval(() => {
      if (existsSync(file)) {
        clearInterval(poll);
        resolve();
      }
    }, 50);
  });
}

describe('Kof analyser runner', { concurrency: true }, () => {
  test('Kof analyser with unchanged sources analyses again without starting Maven', async () => {
    const analyser = anAnalyserCopy();

    const first = await analyser.analyse();
    const second = await analyser.analyse();

    assertAnalysed(first);
    assertAnalysed(second);
    assert.equal(analyser.mavenCalls(), 1);
  });

  test('Kof analyser keeps an analysis running while a changed analyser is rebuilt', async () => {
    const analyser = anAnalyserCopy();
    assertAnalysed(await analyser.analyse());
    const sync = mkdtempSync(path.join(tmpdir(), 'sifuture-analyser-sync-'));
    const analyzer = path.join(analyser.sources, 'Analyzer.java');

    const running = analyser.analyse({ HOLD_JAVA: sync });
    await until(path.join(sync, 'started'));
    writeFileSync(analyzer, `\n${readFileSync(analyzer, 'utf8')}`);
    const rebuilding = analyser.analyse({ EMPTY_BUILD_THEN: sync });
    const held = await running;
    writeFileSync(path.join(sync, 'done'), '');
    const rebuilt = await rebuilding;

    assertAnalysed(held);
    assertAnalysed(rebuilt);
  });

  test('Kof analyser fails while its sources are broken and recovers once they are restored', async () => {
    const analyser = anAnalyserCopy();
    assertAnalysed(await analyser.analyse());
    const main = path.join(analyser.sources, 'Main.java');
    const original = readFileSync(main);

    writeFileSync(main, `${original}class Broken {`);
    const broken = await analyser.analyse();
    const stillBroken = await analyser.analyse();
    writeFileSync(main, original);
    const restored = await analyser.analyse();

    for (const run of [broken, stillBroken]) {
      assert.notEqual(run.code, 0);
      assert.equal(report(run), null, run.out);
      assert.match(run.err, /ERROR/);
    }
    assertAnalysed(restored);
  });

  test('Kof analyser compiles once when simultaneous analyses find a changed analyser', async () => {
    const analyser = anAnalyserCopy();
    const before = await analyser.analyse();
    assertAnalysed(before);
    assert.equal(report(before).schemaVersion, 1);
    const findings = path.join(analyser.sources, 'Findings.java');
    const original = readFileSync(findings, 'utf8');
    const changed = original.replace('report.put("schemaVersion", 1);', 'report.put("schemaVersion", 2);');
    assert.notEqual(changed, original, 'Findings.java no longer writes schemaVersion 1');
    writeFileSync(findings, changed);
    analyser.forgetMavenCalls();

    const runs = await Promise.all([1, 2, 3, 4].map(() => analyser.analyse()));

    runs.forEach(assertAnalysed);
    assert.equal(analyser.mavenCalls(), 1);
    runs.forEach((run) => assert.equal(report(run).schemaVersion, 2, run.out));
  });

  test('Kof analyser recovers from an analysis killed while it held the build lock and compiles once', async () => {
    const analyser = anAnalyserCopy();
    assertAnalysed(await analyser.analyse());
    const sync = mkdtempSync(path.join(tmpdir(), 'sifuture-analyser-sync-'));
    const analyzer = path.join(analyser.sources, 'Analyzer.java');
    writeFileSync(analyzer, `\n${readFileSync(analyzer, 'utf8')}`);

    let builder;
    const killed = analyser.analyse({ EMPTY_BUILD_THEN: sync }, (child) => (builder = child));
    await until(path.join(sync, 'release'));
    process.kill(-builder.pid, 'SIGKILL');
    await killed;
    analyser.forgetMavenCalls();
    const recovered = await analyser.analyse();

    assertAnalysed(recovered);
    assert.equal(analyser.mavenCalls(), 1);
  });
});
