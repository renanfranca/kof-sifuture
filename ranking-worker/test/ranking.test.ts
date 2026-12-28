import { env, exports } from 'cloudflare:workers';
import { expect, test } from 'vitest';

const worker = exports.default;

const list = () => worker.fetch('http://worker/ranking');

test('an empty ranking is an empty array', async () => {
  const response = await list();

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual([]);
});

const sendFrom = (connection: string, name: string, score: number) =>
  worker.fetch('http://worker/ranking', { method: 'POST', headers: { 'CF-Connecting-IP': connection }, body: JSON.stringify({ name, score }) });
const send = (name: string, score: number) => sendFrom('203.0.113.1', name, score);

test('a sent entry is answered in the updated ranking and is listed afterwards', async () => {
  const sent = await send('ANA', 3300);
  const listed = await list();

  expect(sent.status).toBe(200);
  expect(await sent.json()).toEqual([{ name: 'ANA', score: 3300 }]);
  expect(await listed.json()).toEqual([{ name: 'ANA', score: 3300 }]);
});

test('only the ten best are listed, highest score first, and a tie keeps arrival order', async () => {
  const arrivals: [string, number][] = [
    ['C', 300], ['LOWEST', 50], ['ZOE', 700], ['A', 100], ['I', 900], ['ANA', 700],
    ['B', 200], ['J', 1000], ['E', 500], ['D', 400], ['H', 800],
  ];
  for (const [name, score] of arrivals) await sendFrom(`connection of ${name}`, name, score);

  const response = await list();

  expect(await response.json()).toEqual([
    { name: 'J', score: 1000 },
    { name: 'I', score: 900 },
    { name: 'H', score: 800 },
    { name: 'ZOE', score: 700 },
    { name: 'ANA', score: 700 },
    { name: 'E', score: 500 },
    { name: 'D', score: 400 },
    { name: 'C', score: 300 },
    { name: 'B', score: 200 },
    { name: 'A', score: 100 },
  ]);
});

test.each([
  ['reading', list],
  ['sending', () => send('ANA', 3300)],
])('%s without the table answers that the storage is unavailable', async (_action, request) => {
  await env.DB.exec('DROP TABLE entries');

  const response = await request();

  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ error: 'storage unavailable' });
});

test('an entry answered as not stored is really not stored, so sending it again does not repeat it', async () => {
  await env.DB.exec('DROP TABLE entries; CREATE TABLE entries (name TEXT, score INTEGER)');

  const response = await send('ANA', 3300);
  const stored = await env.DB.prepare('SELECT name, score FROM entries').all();

  expect(response.status).toBe(500);
  expect(stored.results).toEqual([]);
});

test('entries sent at the same time are all stored', async () => {
  const names = ['A', 'B', 'C', 'D', 'E'];

  const responses = await Promise.all(names.map((name) => send(name, 100)));
  const listed = await (await list()).json<{ name: string }[]>();

  expect(responses.map((response) => response.status)).toEqual([200, 200, 200, 200, 200]);
  expect(listed.map((entry) => entry.name).sort()).toEqual(names);
});
