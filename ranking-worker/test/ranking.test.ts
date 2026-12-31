import { env, exports } from 'cloudflare:workers';
import { afterEach, expect, test, vi } from 'vitest';

import { postSubmission, requestSeed, validReplay } from './submission-fixture.ts';

const worker = exports.default;
const list = () => worker.fetch('http://worker/ranking');

afterEach(() => {
  vi.useRealTimers();
});

async function sendFrom(connection: string, name: string, score: number, issuedAt = 1_000_000): Promise<Response> {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(issuedAt);
  const { token } = await requestSeed();
  vi.setSystemTime(issuedAt + 1_000);
  return postSubmission(
    { name, score, token, replay: validReplay(10) },
    { 'CF-Connecting-IP': connection },
  );
}

const send = (name: string, score: number) => sendFrom('203.0.113.1', name, score);

test('an empty ranking is an empty array', async () => {
  const response = await list();

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual([]);
});

test('a sent entry is answered in the updated ranking, listed afterwards, and queued with its session', async () => {
  const sent = await send('ANA', 3000);
  const listed = await list();
  const usedCount = await env.DB.prepare('SELECT COUNT(*) AS count FROM used_sessions').first<{ count: number }>();
  const pendingCount = await env.DB.prepare('SELECT COUNT(*) AS count FROM pending_replays').first<{ count: number }>();

  expect(sent.status).toBe(200);
  expect(await sent.json()).toEqual([{ name: 'ANA', score: 3000 }]);
  expect(await listed.json()).toEqual([{ name: 'ANA', score: 3000 }]);
  expect(usedCount?.count).toBe(1);
  expect(pendingCount?.count).toBe(1);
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
  ['sending', () => send('ANA', 3000)],
])('%s without the table answers that the storage is unavailable', async (_action, request) => {
  await env.DB.exec('DROP TABLE pending_replays; DROP TABLE entries');

  const response = await request();

  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ error: 'storage_unavailable' });
});

test('a failed submission batch rolls back used_sessions and entries together', async () => {
  await env.DB.exec('DROP TABLE pending_replays');

  const response = await send('ANA', 3000);
  const storedEntries = await env.DB.prepare('SELECT name, score FROM entries').all();
  const usedSessions = await env.DB.prepare('SELECT session_id FROM used_sessions').all();

  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ error: 'storage_unavailable' });
  expect(storedEntries.results).toEqual([]);
  expect(usedSessions.results).toEqual([]);
});

test('entries sent at the same time with distinct seeds are all stored', async () => {
  const names = ['A', 'B', 'C', 'D', 'E'];
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(1_000_000);
  const tickets = await Promise.all(names.map(() => requestSeed()));
  vi.setSystemTime(1_001_000);

  const responses = await Promise.all(
    names.map((name, index) => postSubmission({ name, score: 100, token: tickets[index]!.token, replay: validReplay(10) })),
  );
  const listed = await (await list()).json<{ name: string }[]>();

  expect(responses.map((response) => response.status)).toEqual([200, 200, 200, 200, 200]);
  expect(listed.map((entry) => entry.name).sort()).toEqual(names);
});

test('storing a submission prunes only used_sessions strictly older than 24 hours', async () => {
  const now = 200_000_000;
  const expiredAt = now - 86_400_000 - 1;
  const boundaryAt = now - 86_400_000;
  await env.DB.prepare('INSERT INTO used_sessions (session_id, used_at) VALUES (?, ?), (?, ?)')
    .bind('expired', expiredAt, 'boundary', boundaryAt)
    .run();

  const response = await sendFrom('203.0.113.1', 'ANA', 100, now - 1_000);
  const remaining = await env.DB.prepare('SELECT session_id FROM used_sessions ORDER BY session_id').all<{ session_id: string }>();

  expect(response.status).toBe(200);
  expect(remaining.results.map(({ session_id }) => session_id)).not.toContain('expired');
  expect(remaining.results.map(({ session_id }) => session_id)).toContain('boundary');
});
