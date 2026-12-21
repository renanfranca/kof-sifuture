import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { existsSync, readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { test } from 'node:test';

import { startRankingLocal } from '../../scripts/ranking-local.ts';
import { aSpace, writeInto } from './kof-project-harness.ts';

async function freePort(): Promise<number> {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = (server.address() as AddressInfo).port;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

async function ready(url: string): Promise<Response> {
  let failure: unknown;
  for (let attempt = 0; attempt < 50; attempt++) {
    try {
      return await fetch(url);
    } catch (error) {
      failure = error;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }
  throw failure;
}

test('ranking-local builds on, serves the game and Worker, prints both addresses, and stops the Worker on close', async (t) => {
  const space = aSpace(t);
  const outputDirectory = path.join(space, 'web');
  const workerPort = await freePort();
  const gamePort = await freePort();
  const marker = path.join(space, 'worker-signal');
  const worker = writeInto(space, 'worker.mjs', `
import { createServer } from 'node:http';
import { writeFileSync } from 'node:fs';
const server = createServer((_request, response) => response.end('worker'));
server.listen(Number(process.argv[2]), '127.0.0.1');
process.once('SIGTERM', () => {
  writeFileSync(process.argv[3], 'SIGTERM');
  server.close(() => process.exit(0));
});
`);
  let rankingEnabled = false;
  const lines: string[] = [];
  const session = await startRankingLocal({
    outputDirectory,
    gamePort,
    workerPort,
    workerCommand: process.execPath,
    workerArgs: [worker, String(workerPort), marker],
    buildGame(output, ranking) {
      rankingEnabled = ranking;
      writeInto(output, 'index.html', '<!doctype html>ranking');
      return 0;
    },
    print: (line) => lines.push(line),
  });
  const page = await fetch(session.gameAddress);
  const response = await ready(session.rankingAddress);

  await session.close();

  assert.equal(rankingEnabled, true);
  assert.equal(await page.text(), '<!doctype html>ranking');
  assert.equal(await response.text(), 'worker');
  assert.match(lines[0]!, /^Game: http:\/\/127\.0\.0\.1:\d+\/$/);
  assert.equal(lines[1], `Ranking: http://127.0.0.1:${workerPort}/ranking`);
  assert.equal(readFileSync(marker, 'utf8'), 'SIGTERM');
  await assert.rejects(fetch(session.gameAddress));
  await assert.rejects(fetch(session.rankingAddress));
});

test('ranking-local does not start a Worker or serve when the game build fails', async (t) => {
  const space = aSpace(t);
  const outputDirectory = path.join(space, 'web');
  const marker = path.join(space, 'worker-started');
  const worker = writeInto(space, 'worker.mjs', `import { writeFileSync } from 'node:fs'; writeFileSync(${JSON.stringify(marker)}, 'started');`);

  await assert.rejects(startRankingLocal({
    outputDirectory,
    workerCommand: process.execPath,
    workerArgs: [worker],
    buildGame: () => 3,
    print: () => undefined,
  }), /ranking build failed with exit status 3/);

  assert.equal(existsSync(marker), false);
  assert.equal(existsSync(outputDirectory), false);
});

test('ranking-local closes the game server when the Worker exits by itself', async (t) => {
  const space = aSpace(t);
  const outputDirectory = path.join(space, 'web');
  const gamePort = await freePort();
  const worker = writeInto(space, 'worker.mjs', 'process.exit(7);');
  const session = await startRankingLocal({
    outputDirectory,
    gamePort,
    workerCommand: process.execPath,
    workerArgs: [worker],
    buildGame(output) {
      writeInto(output, 'index.html', 'game');
      return 0;
    },
    print: () => undefined,
  });

  const result = await session.finished;

  assert.equal(result.code, 7);
  await assert.rejects(fetch(session.gameAddress));
});
