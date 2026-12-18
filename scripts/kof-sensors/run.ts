import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import path from 'node:path';

import { type KofInstallation, kofInstallation, launch, Refusal } from './launcher.ts';

const module = import.meta.dirname;
const target = path.join(module, 'target');
const runnerBuild = path.join(target, 'runner');
const analyserJar = path.join(target, 'analyser.jar');
const analyserClasspath = path.join(target, 'analyser.classpath');
const analyserStamp = path.join(target, 'analyser.stamp');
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

function archive(destination: string, classes: string): void {
  const result = spawnSync('jar', ['--create', '--file', destination, '-C', classes, '.'], { stdio: ['ignore', process.stderr, 'inherit'] });
  if ((result.error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT') throw new Refusal('jar unavailable on PATH; install the JDK to package the Kof analyser');
  if (result.error) throw new Refusal(`jar could not package the Kof analyser (${result.error.message})`);
  if (result.status !== 0) throw new Refusal(`jar could not package the Kof analyser (exit ${result.status ?? result.signal})`);
}

function buildAnalyser(jar: string, fingerprint: string): void {
  const classpathFile = path.join(runnerBuild, 'classpath.txt');
  const result = spawnSync('mvn', ['-q', '-f', path.join(module, 'pom.xml'), `-Dkof.jar=${jar}`, `-Dsensors.build=${runnerBuild}`,
    'compile', 'dependency:build-classpath', `-Dmdep.outputFile=${classpathFile}`], { stdio: ['inherit', process.stderr, 'inherit'] });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Refusal(`Maven could not build the Kof analyser (exit ${result.status ?? result.signal})`);
  const classes = path.join(runnerBuild, 'classes');
  publish(analyserJar, (temporary) => archive(temporary, classes));
  publish(analyserClasspath, (temporary) => copyFileSync(classpathFile, temporary));
  publish(analyserStamp, (temporary) => writeFileSync(temporary, fingerprint));
}

async function holdingBuildLock(action: () => void): Promise<void> {
  const name = `\0sifuture-analyser-${createHash('sha256').update(target).digest('hex')}`;
  const server = createServer();
  for (;;) {
    const taken = await new Promise<boolean>((resolve, reject) => {
      server.once('error', (error: NodeJS.ErrnoException) => {
        if (error.code === 'EADDRINUSE') resolve(false);
        else reject(new Refusal(`The analyser build lock needs Linux abstract sockets (${error.code ?? error.message})`));
      });
      server.listen(name, () => resolve(true));
    });
    if (taken) break;
    await new Promise((resolve) => setTimeout(resolve, WAIT_MS));
  }
  try {
    action();
  } finally {
    server.close();
  }
}

async function ensureAnalyser({ jar }: KofInstallation): Promise<void> {
  const fingerprint = analyserFingerprint(jar);
  mkdirSync(target, { recursive: true });
  if (isCurrent(fingerprint)) return;
  await holdingBuildLock(() => {
    if (!isCurrent(fingerprint)) buildAnalyser(jar, fingerprint);
  });
}

await launch(async () => {
  const installation = kofInstallation();
  const version = execFileSync(installation.kof, ['version'], { encoding: 'utf8' }).trim();
  await ensureAnalyser(installation);
  const classpath = [analyserJar, readFileSync(analyserClasspath, 'utf8').trim(), installation.jar].join(path.delimiter);
  const result = spawnSync('java', [`-Dkof.version=${version}`, '-cp', classpath, 'sifuture.sensors.Main', ...process.argv.slice(2)], { stdio: 'inherit' });
  if (result.error) throw result.error;
  return result.status ?? 1;
});
