import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import type { Server } from 'node:http';
import { once } from 'node:events';
import path from 'node:path';

import { build } from './kof-project.ts';
import { buildServer } from './serve-build.ts';

const ROOT = path.resolve(import.meta.dirname, '..');

export type RankingLocalOptions = {
  outputDirectory?: string;
  gamePort?: number;
  workerPort?: number;
  workerCommand?: string;
  workerArgs?: string[];
  buildGame?: (outputDirectory: string, ranking: boolean) => number;
  print?: (line: string) => void;
};

export type RankingLocalSession = {
  gameAddress: string;
  rankingAddress: string;
  finished: Promise<{ code: number | null; signal: NodeJS.Signals | null; stopping: boolean }>;
  close(): Promise<void>;
};

function listen(server: Server, port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve();
    });
  });
}

function stopWorker(worker: ChildProcess): void {
  if (worker.pid === undefined) return;
  try {
    if (process.platform === 'win32') worker.kill('SIGTERM');
    else process.kill(-worker.pid, 'SIGTERM');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
  }
}

export async function startRankingLocal(options: RankingLocalOptions = {}): Promise<RankingLocalSession> {
  const outputDirectory = path.resolve(options.outputDirectory ?? path.join(ROOT, '.agent/tmp/ranking-web'));
  const gamePort = options.gamePort ?? 8766;
  const workerPort = options.workerPort ?? 8787;
  const buildGame = options.buildGame ?? ((output, ranking) => build({ output, ranking }));
  const print = options.print ?? ((line) => process.stdout.write(`${line}\n`));
  mkdirSync(path.dirname(outputDirectory), { recursive: true });
  const status = buildGame(outputDirectory, true);
  if (status !== 0) throw new Error(`ranking build failed with exit status ${status}`);

  const server = buildServer(outputDirectory);
  await listen(server, gamePort);
  const gameAddress = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
  const rankingAddress = `http://127.0.0.1:${workerPort}/ranking`;
  const worker = spawn(options.workerCommand ?? 'npm', options.workerArgs ?? ['run', 'dev', '--prefix', 'ranking-worker'], {
    cwd: ROOT,
    detached: process.platform !== 'win32',
    stdio: 'inherit',
  });
  let stopping = false;
  let serverClosed = false;
  const closeServer = async () => {
    if (serverClosed) return;
    serverClosed = true;
    server.closeAllConnections();
    if (server.listening) await new Promise<void>((resolve) => server.close(() => resolve()));
  };
  const finished = once(worker, 'exit').then(async ([code, signal]) => {
    await closeServer();
    return { code: code as number | null, signal: signal as NodeJS.Signals | null, stopping };
  });
  const session: RankingLocalSession = {
    gameAddress,
    rankingAddress,
    finished,
    async close() {
      stopping = true;
      await closeServer();
      stopWorker(worker);
      await finished;
    },
  };
  await once(worker, 'spawn');
  print(`Game: ${gameAddress}`);
  print(`Ranking: ${rankingAddress}`);
  return session;
}

async function main(): Promise<void> {
  let session: RankingLocalSession;
  try {
    session = await startRankingLocal();
  } catch (error) {
    process.stderr.write(`error: ${(error as Error).message}\n`);
    process.exitCode = 1;
    return;
  }
  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    await session.close();
    process.exitCode = 0;
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  void session.finished.then(({ code, stopping: requested }) => {
    if (!requested) process.exitCode = code === 0 ? 1 : code ?? 1;
  });
}

if (import.meta.main) await main();
