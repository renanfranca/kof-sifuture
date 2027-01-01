import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { sensorArguments } from './sensor-arguments.mjs';

const TEST_ROOT = 'src/test/kof';
const ENTRY = 'KofTestsEntry';
const MAX_MODULES_PER_JVM_BATCH = 20;

function testFiles(root) {
  return readdirSync(path.join(root, TEST_ROOT), { recursive: true })
    .filter((file) => file.endsWith('.kf') && !file.startsWith(ENTRY))
    .sort();
}

function moduleName(file) {
  return file.slice(0, -'.kf'.length).split(path.sep).join('.');
}

function isHelperFile(root, file) {
  return !/^\s*test\s+"/m.test(readFileSync(path.join(root, TEST_ROOT, file), 'utf8'));
}

function batchesOf(modules, limit) {
  const batches = [];
  for (let i = 0; i < modules.length; i += limit) {
    batches.push(modules.slice(i, i + limit));
  }
  return batches;
}

function entryPath(root) {
  return path.join(root, TEST_ROOT, `${ENTRY}${randomBytes(6).toString('hex')}.kf`);
}

function executedTests(output) {
  return [...output.matchAll(/\d+ failed of (\d+) tests/g)].reduce((total, match) => total + Number(match[1]), 0);
}

function noTests() {
  process.stderr.write(`kof-tests: no Kof tests ran in ${TEST_ROOT}\n`);
  return 1;
}

function runEntry(root, modules, target) {
  const entry = entryPath(root);
  try {
    writeFileSync(entry, modules.map((module) => `import ${module}\n`).join(''));
    const result = spawnSync(process.env.KOF ?? 'kof', ['test', entry, '--target', target], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['inherit', 'pipe', 'pipe'],
      maxBuffer: 64 * 1024 * 1024,
    });
    process.stdout.write(result.stdout ?? '');
    process.stderr.write(result.stderr ?? '');
    return { status: result.status ?? 1, executed: executedTests(result.stdout ?? '') };
  } finally {
    rmSync(entry, { force: true });
  }
}

function runIsolatedBatch(root, files, target) {
  const tempRoot = mkdtempSync(path.join(tmpdir(), 'sifuture-kof-tests-'));
  try {
    const manifest = path.join(root, 'kof.toml');
    if (existsSync(manifest)) copyFileSync(manifest, path.join(tempRoot, 'kof.toml'));
    const validationCases = path.join(root, 'ranking-worker', 'validation-cases.json');
    if (existsSync(validationCases)) {
      const targetCases = path.join(tempRoot, 'ranking-worker', 'validation-cases.json');
      mkdirSync(path.dirname(targetCases), { recursive: true });
      copyFileSync(validationCases, targetCases);
    }
    const mainSources = path.join(root, 'src/main/kof');
    if (existsSync(mainSources)) cpSync(mainSources, path.join(tempRoot, 'src/main/kof'), { recursive: true });
    for (const file of files) {
      const targetFile = path.join(tempRoot, TEST_ROOT, file);
      mkdirSync(path.dirname(targetFile), { recursive: true });
      copyFileSync(path.join(root, TEST_ROOT, file), targetFile);
    }
    return runEntry(tempRoot, files.map(moduleName), target);
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
}

function runKofTests(root, target) {
  const files = testFiles(root);
  if (files.length === 0) return noTests();

  const helpers = files.filter((file) => isHelperFile(root, file));
  const suites = files.filter((file) => !isHelperFile(root, file));
  const fitsInOneRun = target !== 'jvm' || files.length <= MAX_MODULES_PER_JVM_BATCH;
  if (suites.length === 0 || fitsInOneRun) {
    const { status, executed } = runEntry(root, files.map(moduleName), target);
    if (executed === 0) return noTests();
    return status;
  }

  let totalExecuted = 0;
  let failedStatus = 0;
  for (const batch of batchesOf(suites, MAX_MODULES_PER_JVM_BATCH)) {
    const { status, executed } = runIsolatedBatch(root, [...helpers, ...batch], target);
    totalExecuted += executed;
    if (status !== 0 && failedStatus === 0) failedStatus = status;
  }
  if (totalExecuted === 0) return noTests();
  if (failedStatus !== 0) return failedStatus;
  return 0;
}

function targetOf(args) {
  const at = args.indexOf('--target');
  return at === -1 ? 'jvm' : args[at + 1];
}

const { root, paths } = sensorArguments();
process.exitCode = runKofTests(root, targetOf(paths));
