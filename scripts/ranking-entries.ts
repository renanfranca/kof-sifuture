import { spawnSync } from 'node:child_process';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const WORKER = path.join(ROOT, 'ranking-worker');
const WRANGLER = path.join(WORKER, 'node_modules/wrangler/bin/wrangler.js');

const USAGE = 'usage: ranking-entries.ts list | remove ID [--online]';

type StoredEntry = { id: number; name: string; score: number };

export type RankingEntriesOptions = {
  storage?: string;
  wrangler?: string;
  print?: (line: string) => void;
  printError?: (line: string) => void;
};

type Request = { online: boolean } & ({ action: 'list' } | { action: 'remove'; id: string });

class RankingError extends Error {}

function requested(argv: string[]): Request | undefined {
  const [action, id, ...extra] = argv.filter((argument) => argument !== '--online');
  const online = argv.includes('--online');
  if (extra.length > 0) return undefined;
  if (action === 'list' && id === undefined) return { online, action };
  if (action === 'remove' && id !== undefined && /^[1-9]\d{0,14}$/.test(id)) return { online, action, id };
  return undefined;
}

function answered(sql: string, wrangler: string, target: string[]): StoredEntry[] {
  const run = spawnSync(
    process.execPath,
    [wrangler, 'd1', 'execute', 'DB', '--json', '--command', sql, ...target],
    { cwd: WORKER, encoding: 'utf8', env: { ...process.env, CI: 'true' } },
  );
  if (run.status !== 0) throw new RankingError(`wrangler failed: ${run.error?.message ?? run.stdout + run.stderr}`);
  const [{ results }] = JSON.parse(run.stdout) as [{ results: StoredEntry[] }];
  return results;
}

function asLine({ id, name, score }: StoredEntry): string {
  return `${id}\t${score}\t${name}`;
}

type Ranking = (sql: string) => StoredEntry[];

function listed(ranking: Ranking): string[] {
  return ranking('SELECT id, name, score FROM entries ORDER BY score DESC, id ASC').map(asLine);
}

function removed(ranking: Ranking, id: string): string[] {
  const [entry] = ranking(`DELETE FROM entries WHERE id = ${id} RETURNING id, name, score`);
  if (entry === undefined) throw new RankingError(`no entry with id ${id}`);
  return [`Removed: ${asLine(entry)}`];
}

export function rankingEntries(argv: string[], options: RankingEntriesOptions = {}): number {
  const print = options.print ?? ((line) => process.stdout.write(`${line}\n`));
  const printError = options.printError ?? ((line) => process.stderr.write(`${line}\n`));
  const request = requested(argv);
  if (request === undefined) {
    printError(USAGE);
    return 2;
  }
  const storage = options.storage ?? path.join(ROOT, '.agent/tmp/ranking-d1');
  const target = request.online ? ['--remote', '--env', 'production'] : ['--local', '--persist-to', storage];
  const ranking: Ranking = (sql) => answered(sql, options.wrangler ?? WRANGLER, target);

  print(`Ranking: ${request.online ? 'online' : 'local'}`);
  try {
    const lines = request.action === 'list' ? listed(ranking) : removed(ranking, request.id);
    lines.forEach((line) => print(line));
    return 0;
  } catch (error) {
    if (!(error instanceof RankingError)) throw error;
    printError(`error: ${error.message}`);
    return 1;
  }
}

if (import.meta.main) process.exitCode = rankingEntries(process.argv.slice(2));
