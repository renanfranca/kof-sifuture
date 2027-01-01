import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { gameVersion, isSemver } from './game-version.ts';
import { PACK_NAME, picturePack } from './picture-pack.ts';
import { rulesVersion } from './rules-version.ts';

const ROOT = path.resolve(import.meta.dirname, '..');

const OUTPUT_LIMIT = 256 * 1024 * 1024;

export class PreparationError extends Error {}

function kofSources(source: string): string[] {
  return readdirSync(source, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(source, entry.name);
    if (entry.isDirectory()) return kofSources(file);
    return entry.name.endsWith('.kf') ? [file] : [];
  });
}

function listedKofSources(main: string): string[] {
  try {
    return kofSources(main).sort();
  } catch (error) {
    throw new PreparationError(`cannot read Kof sources: ${(error as Error).message}`);
  }
}

function existingKofSources(main: string): string[] {
  if (!statSync(main, { throwIfNoEntry: false })?.isDirectory()) throw new PreparationError(`source directory is missing: ${main}`);
  const files = listedKofSources(main);
  if (files.length === 0) throw new PreparationError(`no Kof sources in ${main}`);
  return files;
}

function productionEntry(main: string, files: string[]): string {
  const packages = new Set(files.map((file) => path.relative(main, path.dirname(file)).split(path.sep).join('.')));
  packages.delete('');
  return [...packages].sort().map((name) => `import ${name}.*\n`).join('');
}

function ancestors(directory: string): string[] {
  const parent = path.dirname(directory);
  return parent === directory ? [directory] : [directory, ...ancestors(parent)];
}

function checkTemporaryRoot(source: string, root: string): void {
  const directory = realpathSync(source);
  if (ancestors(directory).includes(realpathSync(root))) {
    throw new PreparationError('temporary source is inside the project; set TMPDIR outside the project');
  }
  if (ancestors(directory).some((ancestor) => existsSync(path.join(ancestor, 'kof.toml')))) {
    throw new PreparationError('temporary source has an ancestral kof.toml; set TMPDIR outside a Kof project');
  }
}

type Entry = (main: string, files: string[]) => string;

const sifutureEntry: Entry = () => 'import sifuture.*\n';

function withTemporaryDirectory<T>(prefix: string, use: (directory: string) => T): T {
  const directory = mkdtempSync(path.join(tmpdir(), prefix));
  try {
    return use(directory);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

function copySources(main: string, files: string[], source: string): void {
  for (const file of files) {
    const target = path.join(source, path.relative(main, file));
    mkdirSync(path.dirname(target), { recursive: true });
    try {
      copyFileSync(file, target);
    } catch (error) {
      throw new PreparationError(`cannot read Kof source ${file}: ${(error as Error).message}`);
    }
  }
}

const MODEL = 'sifuture/game';
const REPLAY = 'sifuture/replay';
const GAME_ENTRY = 'sifuture/Main.kf';
const LOCAL_RANKING_ADDRESS = 'http://127.0.0.1:8787/ranking';
const DEFAULT_RULES_VERSION = 'static final String RULES_VERSION = "dev"';
const DEFAULT_GAME_VERSION = 'static final String NUMBER = "1.0.0"';

type RankingOptions = { ranking?: boolean; rankingAddress?: string };

type Replace = (contents: string, from: string, to: string) => string;

function rewriteSource(file: string, edit: (contents: string, replaceOnce: Replace) => string): void {
  const name = path.basename(file);
  let contents: string;
  try {
    contents = readFileSync(file, 'utf8');
  } catch (error) {
    throw new PreparationError(`cannot read ${name}: ${(error as Error).message}`);
  }
  writeFileSync(file, edit(contents, (current, from, to) => {
    if (current.split(from).length !== 2) throw new PreparationError(`expected exactly one '${from}' in ${name}`);
    return current.replace(from, to);
  }));
}

function setGameVersion(versionFile: string, version: string): void {
  rewriteSource(versionFile, (contents, replaceOnce) => replaceOnce(contents, DEFAULT_GAME_VERSION, `static final String NUMBER = "${version}"`));
}

function turnRankingOn(setting: string, address: string | undefined, root: string): void {
  rewriteSource(setting, (contents, replaceOnce) => {
    const enabled = replaceOnce(contents, 'static final Bool ON = false', 'static final Bool ON = true');
    const addressed = address === undefined ? enabled : replaceOnce(enabled, LOCAL_RANKING_ADDRESS, address);
    return addressed.includes(DEFAULT_RULES_VERSION)
      ? replaceOnce(addressed, DEFAULT_RULES_VERSION, `static final String RULES_VERSION = "${rulesVersion(root)}"`)
      : addressed;
  });
}

function replaceGameEntry(source: string, fixture: string): void {
  rmSync(path.join(source, GAME_ENTRY), { force: true });
  copyFileSync(fixture, path.join(source, 'Main.kf'));
}

type Preparation = RankingOptions & { root: string; entry: Entry; fixture: string | undefined; modelOnly?: boolean; replayOnly?: boolean; version?: string };

function withPreparedSources<T>({ root, entry, fixture, modelOnly = false, replayOnly = false, ranking = false, rankingAddress, version }: Preparation, use: (source: string) => T): T {
  return withTemporaryDirectory('sifuture-kof-', (temporary) => {
    const source = path.join(temporary, 'source');
    mkdirSync(source);
    checkTemporaryRoot(source, root);
    const main = path.join(root, 'src/main/kof');
    let files: string[];
    if (replayOnly) {
      const gameFiles = existingKofSources(path.join(main, MODEL));
      const replayFiles = existingKofSources(path.join(main, REPLAY));
      copySources(path.join(main, MODEL), gameFiles, path.join(source, MODEL));
      copySources(path.join(main, REPLAY), replayFiles, path.join(source, REPLAY));
      files = [...gameFiles, ...replayFiles];
    } else {
      const copied = modelOnly ? path.join(main, MODEL) : main;
      files = existingKofSources(copied);
      copySources(copied, files, modelOnly ? path.join(source, MODEL) : source);
    }
    if (ranking) turnRankingOn(path.join(source, 'sifuture/RankingSetting.kf'), rankingAddress, root);
    if (!modelOnly && !replayOnly) {
      const versionFile = path.join(source, 'sifuture/GameVersion.kf');
      if (version !== undefined) setGameVersion(versionFile, version);
      else if (existsSync(versionFile)) setGameVersion(versionFile, gameVersion(root));
    }
    if (fixture === undefined) writeFileSync(path.join(source, 'Main.kf'), entry(main, files));
    else replaceGameEntry(source, fixture);
    return use(source);
  });
}

type Report = { success: boolean; filesChecked: bigint; errorCount: bigint; diagnostics: Array<Record<string, unknown>> };

const LARGEST_INT = 2147483647n;
const SEVERITIES = ['ERROR', 'WARNING', 'NOTE', 'INFO'];

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

function parsedWithIntegers(output: string): unknown {
  try {
    return JSON.parse(output, (_key, value: unknown, context?: { source?: string }) =>
      typeof value === 'number' && /^-?\d+$/.test(context?.source ?? '') ? BigInt(context?.source ?? '') : value);
  } catch {
    throw new PreparationError('Kof check returned invalid JSON');
  }
}

function checkedReport(output: string, code: number | null): Report {
  const report = parsedWithIntegers(output);
  if (!isRecord(report) || typeof report.success !== 'boolean') throw new PreparationError('Kof check requires an object with boolean success');
  for (const [name, minimum] of [['filesChecked', 1n], ['errorCount', 0n]] as const) {
    const value = report[name];
    if (typeof value !== 'bigint' || value < minimum || value > LARGEST_INT) throw new PreparationError(`Kof check has invalid ${name}`);
  }
  const diagnostics = report.diagnostics;
  if (!Array.isArray(diagnostics)) throw new PreparationError('Kof check requires diagnostics array');
  for (const item of diagnostics) {
    if (!isRecord(item)) throw new PreparationError('Kof check has invalid diagnostic');
    for (const name of ['code', 'file', 'severity', 'message']) {
      if (typeof item[name] !== 'string') throw new PreparationError(`Kof check diagnostic has invalid ${name}`);
    }
    if (!SEVERITIES.includes(item.severity as string)) throw new PreparationError('Kof check diagnostic has invalid severity');
    for (const name of ['line', 'column', 'length']) {
      const value = item[name];
      if (typeof value !== 'bigint' || value < 0n) throw new PreparationError(`Kof check diagnostic has invalid ${name}`);
    }
  }
  const errors = BigInt(diagnostics.filter((item) => item.severity === 'ERROR').length);
  if (errors !== report.errorCount) throw new PreparationError('Kof check errorCount contradicts diagnostics');
  if (report.success) {
    if (code !== 0 || errors) throw new PreparationError('Kof check success contradicts exit or errors');
  } else if (code !== 1 || errors === 0n) {
    throw new PreparationError('Kof check rejection requires exit 1 and positive ERROR diagnostics');
  }
  return report as Report;
}

type CheckOptions = { target?: string; json?: boolean; kof?: string; root?: string; fixture?: string };

function printed(report: Report): string {
  const lines = report.diagnostics.map((item) => `${item.file}:${item.line}:${item.column}: ${item.severity} ${item.code}: ${item.message}\n`);
  if (report.success) lines.push(`checked ${report.filesChecked} entry file(s), including resolved imports\n`);
  return lines.join('');
}

const kofExecutable = (override?: string): string => override || process.env.KOF || 'kof';

export function check({ target = 'jvm', json = false, kof, root = ROOT, fixture }: CheckOptions = {}): number {
  return withPreparedSources({ root, entry: productionEntry, fixture }, (source) => {
    const result = spawnSync(kofExecutable(kof), ['check', path.join(source, 'Main.kf'), '--target', target, '--json'], { encoding: 'utf8', maxBuffer: OUTPUT_LIMIT });
    if (result.error) throw new PreparationError(`cannot run Kof: ${result.error.message}`);
    process.stderr.write(result.stderr);
    const report = checkedReport(result.stdout, result.status);
    process.stdout.write(json ? result.stdout : printed(report));
    return result.status ?? 1;
  });
}

const REQUIRED_ARTIFACTS = ['index.html', 'Default.mjs'];

function filesBelow(directory: string): string[] {
  return readdirSync(directory, { recursive: true, encoding: 'utf8' })
    .filter((name) => statSync(path.join(directory, name)).isFile())
    .sort();
}

function publish(web: string, output: string): void {
  mkdirSync(output, { recursive: true });
  for (const name of filesBelow(web)) {
    mkdirSync(path.dirname(path.join(output, name)), { recursive: true });
    copyFileSync(path.join(web, name), path.join(output, name));
  }
}

const PAGE_CONTRACT = ['id="kof-root"', 'src="Default.mjs"'];

function replaceGeneratedPage(web: string, pageFiles: string[]): void {
  if (pageFiles.length === 0) return;
  const generated = readFileSync(path.join(web, 'index.html'), 'utf8');
  for (const part of PAGE_CONTRACT) {
    if (!generated.includes(part)) throw new PreparationError(`the page generated by Kof has no ${part}; web/index.html needs a review`);
  }
  copyInto(web, pageFiles);
}

function filesIn(directory: string): string[] {
  return existsSync(directory) ? readdirSync(directory).map((name) => path.join(directory, name)) : [];
}

function copyInto(destination: string, files: string[]): void {
  mkdirSync(destination, { recursive: true });
  for (const file of files) copyFileSync(file, path.join(destination, path.basename(file)));
}

const replayEntry: Entry = () => 'import sifuture.game.*\nimport sifuture.replay.*\n';
const REPLAY_EXPORTS = '\nexport { verifyReplay, verifyPayload, sifuture_replay_ReplayRecorder as ReplayRecorder, sifuture_replay_ReplayPayload as ReplayPayload, sifuture_replay_ReplayVerdict as ReplayVerdict, sifuture_game_Game as Game, sifuture_game_Direction as Direction, sifuture_game_MatchPhase as MatchPhase, sifuture_game_BossPhase as BossPhase, sifuture_game_SubchiefPhase as SubchiefPhase };\n';

export function buildReplayModule({ output, kof, root = ROOT }: { output: string; kof?: string; root?: string }): number {
  return withPreparedSources({ root, entry: replayEntry, fixture: undefined, replayOnly: true }, (source) =>
    withTemporaryDirectory('sifuture-replay-output-', (temporary) => {
      const built = path.join(temporary, 'js');
      const result = spawnSync(kofExecutable(kof), ['build', source, '--target', 'js', '--output', built], { stdio: 'inherit' });
      if (result.error) throw new PreparationError(`cannot run Kof: ${result.error.message}`);
      if (result.status !== 0) return result.status ?? 1;
      const entryModule = path.join(built, 'Default.mjs');
      if (!statSync(entryModule, { throwIfNoEntry: false })?.isFile()) {
        throw new PreparationError('Kof replay build returned success without Default.mjs');
      }
      writeFileSync(entryModule, readFileSync(entryModule, 'utf8') + REPLAY_EXPORTS);
      publish(built, path.resolve(output));
      return 0;
    }));
}

type BuildOptions = RankingOptions & { output: string; kof?: string; root?: string; fixture?: string; modelOnly?: boolean; assets?: string[]; version?: string };

export function build({ output, kof, root = ROOT, fixture, modelOnly, assets, ranking, rankingAddress, version }: BuildOptions): number {
  return withPreparedSources({ root, entry: sifutureEntry, fixture, modelOnly, ranking, rankingAddress, version }, (source) =>
    withTemporaryDirectory('sifuture-output-', (temporary) => {
      const web = path.join(temporary, 'web');
      const result = spawnSync(kofExecutable(kof), ['build', source, '--target', 'js', '--output', web], { stdio: 'inherit' });
      if (result.error) throw new PreparationError(`cannot run Kof: ${result.error.message}`);
      if (result.status !== 0) return result.status ?? 1;
      const missing = REQUIRED_ARTIFACTS.filter((name) => !statSync(path.join(web, name), { throwIfNoEntry: false })?.isFile());
      if (missing.length > 0) throw new PreparationError(`Kof build returned success without required artifacts: ${missing.join(', ')}`);
      replaceGeneratedPage(web, filesIn(path.join(root, 'web')));
      publish(web, path.resolve(output));
      const pictures = assets ?? filesIn(path.join(root, 'assets'));
      copyInto(path.join(output, 'assets'), pictures);
      writeFileSync(path.join(output, PACK_NAME), picturePack(pictures));
      return 0;
    }));
}

const USAGE = `usage: kof-project.ts [-h] [--kof KOF] {build,check} ...
       kof-project.ts [--kof KOF] build --output OUTPUT [--ranking [--ranking-address URL]] [--version X.Y.Z] [--kof KOF]
       kof-project.ts [--kof KOF] check [--target {jvm,js}] [--json] [--fixture FIXTURE] [--kof KOF]
`;

class UsageError extends Error {}

const RANKING_ADDRESS = /^https:\/\/[a-z0-9.-]+\/ranking$/;

const SUBCOMMAND_OPTIONS: Record<string, string[]> = { build: ['kof', 'output', 'ranking', 'ranking-address', 'version'], check: ['kof', 'target', 'json', 'fixture'] };

function parsedCommandLine(argv: string[]) {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      tokens: true,
      options: {
        help: { type: 'boolean', short: 'h' },
        kof: { type: 'string' },
        output: { type: 'string' },
        target: { type: 'string' },
        json: { type: 'boolean' },
        fixture: { type: 'string' },
        ranking: { type: 'boolean' },
        'ranking-address': { type: 'string' },
        version: { type: 'string' },
      },
    });
  } catch (error) {
    throw new UsageError((error as Error).message);
  }
  const { values, positionals, tokens } = parsed;
  if (values.help) return { help: true as const };
  const [subcommand, ...extra] = positionals;
  if (subcommand === undefined) throw new UsageError('the following arguments are required: command');
  const allowed = SUBCOMMAND_OPTIONS[subcommand];
  if (allowed === undefined) throw new UsageError(`argument command: invalid choice: '${subcommand}' (choose from build, check)`);
  if (extra.length > 0) throw new UsageError(`unrecognized arguments: ${extra.join(' ')}`);
  const subcommandIndex = tokens.find((token) => token.kind === 'positional')?.index ?? 0;
  for (const token of tokens) {
    if (token.kind !== 'option') continue;
    const permitted = token.index < subcommandIndex ? ['kof'] : allowed;
    if (!permitted.includes(token.name)) throw new UsageError(`unrecognized arguments: ${token.rawName}`);
  }
  if (subcommand === 'build' && values.output === undefined) throw new UsageError('the following arguments are required: --output');
  const address = values['ranking-address'];
  if (address !== undefined && !values.ranking) throw new UsageError('argument --ranking-address: requires --ranking');
  if (address !== undefined && !RANKING_ADDRESS.test(address)) {
    throw new UsageError(`argument --ranking-address: invalid address: '${address}' (expected https://HOST/ranking)`);
  }
  if (values.version !== undefined && !isSemver(values.version)) {
    throw new UsageError(`argument --version: invalid version: '${values.version}' (expected MAJOR.MINOR.PATCH)`);
  }
  if (values.target !== undefined && values.target !== 'jvm' && values.target !== 'js') {
    throw new UsageError(`argument --target: invalid choice: '${values.target}' (choose from jvm, js)`);
  }
  return { help: false as const, subcommand, values };
}

function main(argv: string[]): number {
  let commandLine;
  try {
    commandLine = parsedCommandLine(argv);
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    process.stderr.write(`${USAGE}kof-project.ts: error: ${error.message}\n`);
    return 2;
  }
  if (commandLine.help) {
    process.stdout.write(USAGE);
    return 0;
  }
  const { subcommand, values } = commandLine;
  if (subcommand === 'build') return build({ output: values.output ?? '', kof: values.kof, ranking: values.ranking, rankingAddress: values['ranking-address'], version: values.version });
  return check({ target: values.target, json: values.json, kof: values.kof, fixture: values.fixture });
}

if (import.meta.main) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    if (!(error instanceof PreparationError)) throw error;
    process.stderr.write(`error: ${error.message}\n`);
    process.exitCode = 1;
  }
}
