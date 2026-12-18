import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { launch, Refusal, resolved, which } from './launcher.ts';

type RuntimeSource = { path: string; hash: string };
type Image = { id: string; runtimeSources: RuntimeSource[] };

const sha256 = (bytes: string | Buffer): string => createHash('sha256').update(bytes).digest('hex');
const output = (command: string, args: string[]): string => execFileSync(command, args, { encoding: 'utf8' });
const isFile = (file: string): boolean => statSync(file, { throwIfNoEntry: false })?.isFile() ?? false;

function hashes(project: string): Record<string, string> {
  const names = readdirSync(project, { recursive: true, encoding: 'utf8' }).filter((name) => isFile(path.join(project, name))).sort();
  return Object.fromEntries(names.map((name) => [name, sha256(readFileSync(path.join(project, name)))]));
}

function installedImage(): { kofMut: string; image: Image } {
  const kofMut = which('kof-mut');
  if (kofMut === undefined) throw new Refusal('kof-mut unavailable on PATH; install KofMut with ./install.sh');
  const receipt = path.join(path.dirname(realpathSync(kofMut)), 'image.json');
  if (!isFile(receipt)) {
    throw new Refusal(`kof-mut on PATH is not a KofMut installation: ${realpathSync(kofMut)} has no image.json beside it; install KofMut with ./install.sh`);
  }
  return { kofMut, image: JSON.parse(readFileSync(receipt, 'utf8')) };
}

function checkedCheckout(tool: string, image: Image): string {
  if (output('git', ['-C', tool, 'status', '--porcelain'])) throw new Refusal(`KofMut checkout is dirty: ${tool}`);
  const revision = output('git', ['-C', tool, 'rev-parse', 'HEAD']).trim();
  const stale = image.runtimeSources
    .filter((source) => !isFile(path.join(tool, source.path)) || sha256(readFileSync(path.join(tool, source.path))) !== source.hash)
    .map((source) => source.path);
  if (stale.length > 0) {
    throw new Refusal(`Installed KofMut image ${image.id} is stale relative to ${tool} at ${revision}; reinstall with ./install.sh. Differing runtime sources: ${stale.join(', ')}`);
  }
  return revision;
}

const FIXTURES = [
  { fixture: 'detected', expectedExit: 0, state: 'Killed' },
  { fixture: 'survived', expectedExit: 1, state: 'Survived' },
];

function verify(argv: string[]): number {
  const tool = resolved(argv[0] ?? '/home/renanfranca/projects/kof-mut');
  const out = resolved(argv[1] ?? '.agent/tmp/sensors-m1');
  const { kofMut, image } = installedImage();
  const revision = checkedCheckout(tool, image);
  const toolVersion = output(kofMut, ['--version']).trim().replace(/^KofMut /, '');
  const kofVersion = output('kof', ['version']).trim().replace(/^kof /, '');
  mkdirSync(out, { recursive: true });
  const summary = [];
  for (const { fixture, expectedExit, state } of FIXTURES) {
    const temporary = mkdtempSync(path.join(tmpdir(), 'sifuture-mut-proof-'));
    try {
      const project = path.join(temporary, fixture);
      cpSync(path.join(tool, 'fixtures', fixture), project, { recursive: true });
      const before = hashes(project);
      const runId = randomUUID();
      const command = [kofMut, 'run', '--project', project, '--files', path.join(project, 'scope.json'), '--report-dir', path.join(out, 'mutation-reports'), '--run-id', runId];
      const result = spawnSync(command[0], command.slice(1), { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
      writeFileSync(path.join(out, `${fixture}-${runId}.stdout`), result.stdout ?? '');
      writeFileSync(path.join(out, `${fixture}-${runId}.stderr`), result.stderr ?? '');
      const announcements = (result.stdout ?? '').split('\n').filter((line) => line.startsWith('reportPath=')).map((line) => JSON.parse(line.slice('reportPath='.length)));
      assert.equal(announcements.length, 1, `expected one reportPath announcement, found ${announcements.length}\n${result.stdout}${result.stderr}`);
      const reportPath: string = announcements[0];
      const projectId = sha256(realpathSync(project));
      assert.ok(path.isAbsolute(reportPath), `reportPath is not absolute: ${reportPath}`);
      assert.equal(path.dirname(path.dirname(reportPath)), path.join(out, 'mutation-reports', projectId));
      const report = JSON.parse(readFileSync(reportPath, 'utf8'));
      assert.equal(report.schemaVersion, 1);
      assert.equal(report.toolVersion, toolVersion);
      assert.equal(report.runId, runId);
      assert.equal(report.status, 'complete');
      assert.deepEqual(report.scope, ['src/math/Calc.kf']);
      assert.equal(report.kofVersion, kofVersion);
      assert.equal(report.baseline.status, 'passed');
      assert.equal(report.baseline.check.exitCode, 0);
      assert.equal(report.baseline.check.filesChecked, 1);
      assert.equal(report.baseline.test.exitCode, 0);
      assert.equal(report.baseline.test.executedTests, 1);
      assert.equal(report.baseline.test.failedTests, 0);
      const counts = { candidates: 1, executed: 1, killed: Number(state === 'Killed'), survived: Number(state === 'Survived'), compileError: 0, timeout: 0, testError: 0, pending: 0 };
      assert.equal(result.status, expectedExit);
      assert.deepEqual(report.counts, counts);
      assert.equal(report.mutants.length, 1);
      assert.equal(report.mutants[0].status, state);
      assert.deepEqual(report.discardedCandidates, []);
      assert.deepEqual(report.limitations, []);
      assert.deepEqual(hashes(project), before);
      summary.push({ fixture, command, exit: result.status, report: reportPath, runId, kofMut, imageId: image.id, revision, hashes: before, preserved: true, counts });
    } finally {
      rmSync(temporary, { recursive: true, force: true });
    }
  }
  const summaryPath = path.join(out, `mutation-summary-${randomUUID()}.json`);
  writeFileSync(summaryPath, `${JSON.stringify(summary, null, 2)}\n`);
  process.stdout.write(`${summaryPath}\n`);
  return 0;
}

await launch(() => {
  try {
    return verify(process.argv.slice(2));
  } catch (error) {
    if (!(error instanceof assert.AssertionError)) throw error;
    throw new Refusal(`verify-kofmut: ${error.message}`);
  }
});
