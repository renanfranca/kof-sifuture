import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { writeArchive } from './analyser-archive.ts';
import { type KofInstallation, kofInstallation, launch, Refusal } from './launcher.ts';

const module = import.meta.dirname;
const target = path.join(module, 'target');
const runnerBuild = path.join(target, 'runner');
const analyserJar = path.join(target, 'analyser.jar');
const analyserClasspath = path.join(target, 'analyser.classpath');
const analyserStamp = path.join(target, 'analyser.stamp');
const lock = path.join(target, 'analyser.lock.d');
const WAIT_MS = 100;

const isFile = (file: string): boolean => statSync(file, { throwIfNoEntry: false })?.isFile() ?? false;

function filesBelow(directory: string): string[] {
  return readdirSync(directory, { recursive: true, encoding: 'utf8' })
    .filter((name) => isFile(path.join(directory, name)))
    .map((name) => name.split(path.sep).join('/'));
}

function analyserFingerprint(jar: string): string {
  const digest = createHash('sha256').update(jar);
  const sources = ['pom.xml', ...filesBelow(path.join(module, 'src', 'main')).map((name) => `src/main/${name}`)].sort();
  for (const relative of sources) {
    digest.update(`${relative}\0`).update(readFileSync(path.join(module, relative)));
  }
  return digest.digest('hex');
}

function isCurrent(fingerprint: string): boolean {
  return isFile(analyserJar) && isFile(analyserClasspath) && isFile(analyserStamp) && readFileSync(analyserStamp, 'utf8') === fingerprint;
}

function publish(destination: string, write: (temporary: string) => void): void {
  const temporary = `${destination}.${process.pid}`;
  write(temporary);
  renameSync(temporary, destination);
}

function buildAnalyser(jar: string, fingerprint: string): void {
  const classpathFile = path.join(runnerBuild, 'classpath.txt');
  const result = spawnSync('mvn', ['-q', '-f', path.join(module, 'pom.xml'), `-Dkof.jar=${jar}`, `-Dsensors.build=${runnerBuild}`,
    'compile', 'dependency:build-classpath', `-Dmdep.outputFile=${classpathFile}`], { stdio: ['inherit', process.stderr, 'inherit'] });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Refusal(`Maven could not build the Kof analyser (exit ${result.status ?? result.signal})`);
  const classes = path.join(runnerBuild, 'classes');
  publish(analyserJar, (temporary) => writeArchive(temporary, classes, filesBelow(classes).sort()));
  publish(analyserClasspath, (temporary) => copyFileSync(classpathFile, temporary));
  publish(analyserStamp, (temporary) => writeFileSync(temporary, fingerprint));
}

function acquired(): boolean {
  const candidate = `${lock}.${process.pid}`;
  mkdirSync(candidate, { recursive: true });
  writeFileSync(path.join(candidate, 'pid'), String(process.pid));
  try {
    renameSync(candidate, lock);
    return true;
  } catch {
    rmSync(candidate, { recursive: true, force: true });
    return false;
  }
}

function ownerOf(directory: string): number | undefined {
  try {
    return Number(readFileSync(path.join(directory, 'pid'), 'utf8'));
  } catch {
    return undefined;
  }
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== 'ESRCH';
  }
}

function removeIfAbandoned(): void {
  const owner = ownerOf(lock);
  if (owner === undefined || isAlive(owner)) return;
  const abandoned = `${lock}.abandoned.${process.pid}`;
  try {
    renameSync(lock, abandoned);
  } catch {
    return;
  }
  if (ownerOf(abandoned) !== owner) restore(abandoned);
  rmSync(abandoned, { recursive: true, force: true });
}

function restore(taken: string): void {
  try {
    renameSync(taken, lock);
  } catch {
    return;
  }
}

function release(): void {
  if (ownerOf(lock) === process.pid) rmSync(lock, { recursive: true, force: true });
}

function pause(milliseconds: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}

function ensureAnalyser({ jar }: KofInstallation): void {
  const fingerprint = analyserFingerprint(jar);
  mkdirSync(target, { recursive: true });
  while (!isCurrent(fingerprint)) {
    if (acquired()) {
      try {
        if (!isCurrent(fingerprint)) buildAnalyser(jar, fingerprint);
      } finally {
        release();
      }
      return;
    }
    removeIfAbandoned();
    pause(WAIT_MS);
  }
}

launch(() => {
  const installation = kofInstallation();
  const version = execFileSync(installation.kof, ['version'], { encoding: 'utf8' }).trim();
  ensureAnalyser(installation);
  const classpath = [analyserJar, readFileSync(analyserClasspath, 'utf8').trim(), installation.jar].join(path.delimiter);
  const result = spawnSync('java', [`-Dkof.version=${version}`, '-cp', classpath, 'sifuture.sensors.Main', ...process.argv.slice(2)], { stdio: 'inherit' });
  if (result.error) throw result.error;
  return result.status ?? 1;
});
