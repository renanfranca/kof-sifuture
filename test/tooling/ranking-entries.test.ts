import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test, type TestContext } from 'node:test';

import { rankingEntries } from '../../scripts/ranking-entries.ts';
import { aSpace, writeInto } from './kof-project-harness.ts';

const WORKER = path.resolve(import.meta.dirname, '../../ranking-worker');
const WRANGLER = path.join(WORKER, 'node_modules/wrangler/bin/wrangler.js');

function onStorage(storage: string, args: string[]): string {
  const run = spawnSync(process.execPath, [WRANGLER, 'd1', ...args, '--local', '--persist-to', storage], { cwd: WORKER, encoding: 'utf8', env: { ...process.env, CI: 'true' } });
  assert.equal(run.status, 0, run.stderr);
  return run.stdout;
}

function aRankingWith(t: TestContext, entries: [string, number][]): string {
  const storage = path.join(aSpace(t), 'ranking');
  onStorage(storage, ['migrations', 'apply', 'DB']);
  const rows = entries.map(([name, score]) => `('${name}', ${score})`).join(', ');
  onStorage(storage, ['execute', 'DB', '--command', `INSERT INTO entries (name, score) VALUES ${rows}`]);
  return storage;
}

function run(args: string[], storage: string, wrangler?: string) {
  const out: string[] = [];
  const err: string[] = [];
  const code = rankingEntries(args, { storage, ...(wrangler === undefined ? {} : { wrangler }), print: (line) => out.push(line), printError: (line) => err.push(line) });
  return { code, out, err };
}

test('list shows every entry with its id, best score first, beyond the ten the game shows', (t) => {
  const storage = aRankingWith(t, [['LAST', 1], ['BEST', 900], ...Array.from({ length: 10 }, (_, index): [string, number] => [`P${index}`, 100])]);

  const listed = run(['list'], storage);

  assert.deepEqual(listed, {
    code: 0,
    out: ['Ranking: local', '2\t900\tBEST', ...Array.from({ length: 10 }, (_, index) => `${index + 3}\t100\tP${index}`), '1\t1\tLAST'],
    err: [],
  });
});

const ELEVEN: [string, number][] = Array.from({ length: 11 }, (_, index) => [`P${index + 1}`, 1100 - index * 100]);

test('remove shows the entry it deleted, deletes only that one, and the eleventh best takes a place among the ten', (t) => {
  const storage = aRankingWith(t, ELEVEN);

  const removed = run(['remove', '3'], storage);
  const listed = run(['list'], storage);

  assert.deepEqual(removed, { code: 0, out: ['Ranking: local', 'Removed: 3\t900\tP3'], err: [] });
  assert.deepEqual(listed.out.slice(1).map((line) => line.split('\t')[2]), ['P1', 'P2', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10', 'P11']);
});

test('remove with an unknown id or something that is not an id fails and deletes nothing', (t) => {
  const storage = aRankingWith(t, [['ANA', 200], ['BIA', 100]]);
  const before = run(['list'], storage);

  const unknown = run(['remove', '999'], storage);
  const refused = [['remove', 'abc'], ['remove', '1 OR 1=1'], ['remove', '0'], ['remove'], ['remove', '1', '2'], ['list', '1'], ['clear'], [], ['remove', '1', '--onlin']].map((args) => run(args, storage));
  const after = run(['list'], storage);

  assert.deepEqual(unknown, { code: 1, out: ['Ranking: local'], err: ['error: no entry with id 999'] });
  for (const { code, out, err } of refused) {
    assert.equal(code, 2);
    assert.deepEqual(out, []);
    assert.deepEqual(err, ['usage: ranking-entries.ts list | remove ID [--online]']);
  }
  assert.deepEqual(after, before);
});

test('only --online reaches the online ranking, and the first line always names the one in use', (t) => {
  const space = aSpace(t);
  const received = path.join(space, 'received.json');
  const wrangler = writeInto(space, 'wrangler.mjs', `
import { writeFileSync } from 'node:fs';
writeFileSync(${JSON.stringify(received)}, JSON.stringify(process.argv.slice(2)));
console.log('[{"results":[{"id":12,"name":"ANA","score":100}]}]');
`);
  const sent = () => JSON.parse(readFileSync(received, 'utf8')) as string[];

  const local = run(['remove', '12'], '/local/storage', wrangler);
  const sentLocal = sent();
  const online = run(['remove', '12', '--online'], '/local/storage', wrangler);
  const sentOnline = sent();

  assert.deepEqual(local.out, ['Ranking: local', 'Removed: 12\t100\tANA']);
  assert.deepEqual(sentLocal.slice(-3), ['--local', '--persist-to', '/local/storage']);
  assert.equal(sentLocal.includes('--remote'), false);
  assert.deepEqual(online.out, ['Ranking: online', 'Removed: 12\t100\tANA']);
  assert.deepEqual(sentOnline.slice(-3), ['--remote', '--env', 'production']);
  assert.equal(sentOnline.includes('--local'), false);
});

test('remove cascades deletion to pending_replays while keeping used_sessions', (t) => {
  const storage = aRankingWith(t, [['CHEATER', 900]]);
  onStorage(storage, [
    'execute', 'DB', '--command',
    "INSERT INTO used_sessions (session_id, used_at) VALUES ('sess-1', 1000); INSERT INTO pending_replays (entry_id, session_id, seed, rules_version, declared_score, steps, inputs_json, created_at) VALUES (1, 'sess-1', 7, 'v1', 900, 10, '{\"steps\":10,\"events\":[]}', 1000);",
  ]);

  const removed = run(['remove', '1'], storage);
  const pending = JSON.parse(onStorage(storage, ['execute', 'DB', '--json', '--command', 'SELECT COUNT(*) AS count FROM pending_replays'])) as [{ results: [{ count: number }] }];
  const used = JSON.parse(onStorage(storage, ['execute', 'DB', '--json', '--command', 'SELECT COUNT(*) AS count FROM used_sessions'])) as [{ results: [{ count: number }] }];

  assert.deepEqual(removed, { code: 0, out: ['Ranking: local', 'Removed: 1\t900\tCHEATER'], err: [] });
  assert.equal(pending[0].results[0].count, 0);
  assert.equal(used[0].results[0].count, 1);
});

test('a failing wrangler is reported with its own message and never looks like an empty ranking or a missing id', (t) => {
  const wrangler = writeInto(aSpace(t), 'wrangler.mjs', "console.log('not logged in'); process.exit(1);");

  const listed = run(['list', '--online'], '/unused', wrangler);
  const removed = run(['remove', '12', '--online'], '/unused', wrangler);

  for (const { code, out, err } of [listed, removed]) {
    assert.equal(code, 1);
    assert.deepEqual(out, ['Ranking: online']);
    assert.match(err.join('\n'), /^error: wrangler failed: .*not logged in/);
  }
});
