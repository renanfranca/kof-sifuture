import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { decoded } from '../test/journeys/image.ts';
import { launch } from '../test/journeys/journey-browser.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const JOURNEYS = path.join(ROOT, 'test/journeys');
const EVIDENCE = path.join(ROOT, '.agent/tmp');

function journeys(): string[] {
  return readdirSync(JOURNEYS).filter((name) => /^browser.*\.ts$/.test(name)).map((name) => name.replace(/\.ts$/, '')).sort();
}

async function browserVersion(): Promise<string> {
  const browser = await launch();
  try {
    return browser.version();
  } finally {
    await browser.close();
  }
}

class CaptureRefused extends Error {}

function exitCodeOf(journey: string, log: string): number | null {
  const descriptor = openSync(log, 'w');
  try {
    return spawnSync(process.execPath, [path.join(JOURNEYS, `${journey}.ts`)], { cwd: ROOT, stdio: ['ignore', descriptor, descriptor] }).status;
  } finally {
    closeSync(descriptor);
  }
}

function writtenSince(started: number, destination: string): string[] {
  if (!existsSync(EVIDENCE)) return [];
  return readdirSync(EVIDENCE, { recursive: true, encoding: 'utf8' })
    .map((name) => path.join(EVIDENCE, name))
    .filter((file) => file.endsWith('.png') && file !== destination && !file.startsWith(destination + path.sep))
    .filter((file) => {
      const status = statSync(file);
      return status.isFile() && status.mtimeMs >= started;
    });
}

async function capture(target: string): Promise<number> {
  const destination = path.resolve(target);
  if (existsSync(destination)) throw new CaptureRefused(`capture: ${destination} already exists`);
  mkdirSync(destination, { recursive: true });
  const summary = [`browser=${await browserVersion()}`];
  const started = Date.now();
  let failed = false;
  for (const journey of journeys()) {
    const code = exitCodeOf(journey, path.join(destination, `${journey}.log`));
    failed = failed || code !== 0;
    summary.push(`test/journeys/${journey}.ts exit=${code}`);
  }
  const written = writtenSince(started, destination);
  for (const file of written) {
    const copy = path.join(destination, 'png', path.relative(EVIDENCE, file));
    mkdirSync(path.dirname(copy), { recursive: true });
    copyFileSync(file, copy);
    const { atime, mtime } = statSync(file);
    utimesSync(copy, atime, mtime);
  }
  summary.push(`png=${written.length}`);
  writeFileSync(path.join(destination, 'summary.txt'), `${summary.join('\n')}\n`);
  console.log(summary.join('\n'));
  return failed ? 1 : 0;
}

function captures(run: string): Set<string> {
  const png = path.join(run, 'png');
  if (!existsSync(png)) return new Set();
  return new Set(readdirSync(png, { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.png')).map((name) => name.split(path.sep).join('/')));
}

function pixels(run: string, name: string): string {
  const picture = decoded(readFileSync(path.join(run, 'png', name)));
  return `${picture.width}x${picture.height}:${createHash('sha256').update(picture.rgbBytes()).digest('hex')}`;
}

function byParts(first: string, second: string): number {
  const [left, right] = [first.split('/'), second.split('/')];
  for (let index = 0; index < Math.min(left.length, right.length); index++) {
    if (left[index] !== right[index]) return left[index]! < right[index]! ? -1 : 1;
  }
  return left.length - right.length;
}

function compare(runs: string[]): number {
  const names = runs.map(captures);
  const common = [...names[0]!].filter((name) => names.every((run) => run.has(name)));
  const onlySome = [...new Set(names.flatMap((run) => [...run]))].filter((name) => !common.includes(name)).sort(byParts);
  const unstable = common.filter((name) => new Set(runs.map((run) => pixels(run, name))).size > 1).sort(byParts);
  console.log(`runs=${runs.length} common=${common.length} only_some=${onlySome.length} unstable=${unstable.length}`);
  for (const name of onlySome) console.log('only_some', name);
  for (const name of unstable) console.log('unstable', name);
  return unstable.length > 0 || onlySome.length > 0 ? 1 : 0;
}

const USAGE = `usage: journey-pixels.ts [-h] {capture,compare} ...
       journey-pixels.ts capture destination
       journey-pixels.ts compare runs [runs ...]
`;

class UsageError extends Error {}

function parsedCommandLine(argv: string[]) {
  let parsed;
  try {
    parsed = parseArgs({ args: argv, allowPositionals: true, options: { help: { type: 'boolean', short: 'h' } } });
  } catch (error) {
    throw new UsageError((error as Error).message);
  }
  if (parsed.values.help) return { help: true as const };
  const [command, ...operands] = parsed.positionals;
  if (command === undefined) throw new UsageError('the following arguments are required: command');
  if (command !== 'capture' && command !== 'compare') throw new UsageError(`argument command: invalid choice: '${command}' (choose from capture, compare)`);
  if (operands.length === 0) throw new UsageError(`the following arguments are required: ${command === 'capture' ? 'destination' : 'runs'}`);
  if (command === 'capture' && operands.length > 1) throw new UsageError(`unrecognized arguments: ${operands.slice(1).join(' ')}`);
  if (command === 'compare' && operands.length < 2) throw new UsageError('compare needs at least two runs');
  return { help: false as const, command, operands };
}

async function main(argv: string[]): Promise<number> {
  let commandLine;
  try {
    commandLine = parsedCommandLine(argv);
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    process.stderr.write(`${USAGE}journey-pixels.ts: error: ${error.message}\n`);
    return 2;
  }
  if (commandLine.help) {
    process.stdout.write(USAGE);
    return 0;
  }
  if (commandLine.command === 'capture') return capture(commandLine.operands[0]!);
  return compare(commandLine.operands);
}

if (import.meta.main) {
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch (error) {
    if (!(error instanceof CaptureRefused)) throw error;
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
