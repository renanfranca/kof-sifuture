import { env, exports } from 'cloudflare:workers';
import { afterEach, expect, test, vi } from 'vitest';

import { postRanking, requestSeeds, validReplay } from './submission-fixture.ts';

const worker = exports.default;
const GAME = 'http://127.0.0.1:8766';

afterEach(() => {
  vi.useRealTimers();
});

async function statusesOf(count: number, send: () => Promise<Response>): Promise<number[]> {
  const statuses: number[] = [];
  for (let sent = 0; sent < count; sent++) statuses.push((await send()).status);
  return statuses;
}

const storedScores = async () =>
  (await env.DB.prepare('SELECT score FROM entries ORDER BY id').all<{ score: number }>()).results.map(({ score }) => score);

async function makeBodies(count: number, score: number, fakeTimers = true): Promise<string[]> {
  if (fakeTimers) vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(1_000_000);
  const tickets = [];
  while (tickets.length < count) tickets.push(...(await requestSeeds()));
  vi.setSystemTime(1_001_000);
  return tickets.slice(0, count).map(({ token }) => JSON.stringify({ name: 'ANA', score, token, replay: validReplay(10) }));
}

const postSeeds = (connection: string) =>
  worker.fetch('http://worker/ranking/seeds', { method: 'POST', headers: { 'CF-Connecting-IP': connection, Origin: GAME } });

const postEntry = (connection: string, body: string) =>
  postRanking(body, { 'CF-Connecting-IP': connection, Origin: GAME });

test('the eleventh entry a connection sends within a minute is refused, not stored, and the game can read why', async () => {
  const bodies = await makeBodies(11, 100);
  const accepted = await Promise.all(bodies.slice(0, 10).map((body) => postEntry('203.0.113.1', body)));

  const refused = await postEntry('203.0.113.1', bodies[10]!);

  expect(accepted.map((response) => response.status)).toEqual(Array(10).fill(200));
  expect(refused.status).toBe(429);
  expect(await refused.json()).toEqual({ error: 'too_many_entries' });
  expect(refused.headers.get('Access-Control-Allow-Origin')).toBe(GAME);
  expect(await storedScores()).toEqual(Array(10).fill(100));
});

test('a connection at its entry limit does not hold back another connection', async () => {
  const bodies = await makeBodies(12, 100);
  for (const body of bodies.slice(0, 10)) await postEntry('203.0.113.1', body);

  const fromLimited = await postEntry('203.0.113.1', bodies[10]!);
  const fromAnother = await postEntry('203.0.113.2', bodies[11]!);

  expect([fromLimited.status, fromAnother.status]).toEqual([429, 200]);
  expect(await storedScores()).toHaveLength(11);
});

test('invalid entries count towards the entry limit', async () => {
  const invalid = await statusesOf(10, () => postEntry('203.0.113.1', '{'));

  const valid = await postEntry('203.0.113.1', (await makeBodies(1, 100))[0]!);

  expect(invalid).toEqual(Array(10).fill(400));
  expect(valid.status).toBe(429);
  expect(await storedScores()).toEqual([]);
});

test('seeds limit is 30 per minute and completely independent from entry limit', async () => {
  const bodies = await makeBodies(10, 100);
  const seedStatuses = await statusesOf(30, () => postSeeds('203.0.113.1'));
  const seedRefused = await postSeeds('203.0.113.1');
  const entryStatuses = await Promise.all(bodies.map((body) => postEntry('203.0.113.1', body)));

  expect(seedStatuses).toEqual(Array(30).fill(200));
  expect(seedRefused.status).toBe(429);
  expect(await seedRefused.json()).toEqual({ error: 'too_many_requests' });
  expect(seedRefused.headers.get('Access-Control-Allow-Origin')).toBe(GAME);
  expect(entryStatuses.map((response) => response.status)).toEqual(Array(10).fill(200));
});

test('reading never uses up the entry limit', async () => {
  const read = () => worker.fetch('http://worker/ranking', { headers: { 'CF-Connecting-IP': '203.0.113.1' } });
  const bodies = await makeBodies(11, 100);

  const readings = await statusesOf(11, read);
  const accepted = await Promise.all(bodies.slice(0, 10).map((body) => postEntry('203.0.113.1', body)));
  const refused = await postEntry('203.0.113.1', bodies[10]!);

  expect(readings).toEqual(Array(11).fill(200));
  expect(accepted.map((response) => response.status)).toEqual(Array(10).fill(200));
  expect(refused.status).toBe(429);
  expect(await (await read()).json()).toHaveLength(10);
});

test('each accepted send stops counting one minute later, and refused sends do not extend the wait', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'Date'] });
  vi.setSystemTime(1_000_000);
  const bodies = await makeBodies(22, 100, false);
  let next = 0;
  const send = () => postEntry('203.0.113.1', bodies[next++]!);

  await send();
  vi.advanceTimersByTime(30_000);
  await statusesOf(9, send);

  vi.advanceTimersByTime(29_999);
  const justBefore = await send();
  vi.advanceTimersByTime(1);
  const oneIsFree = await statusesOf(2, send);
  vi.advanceTimersByTime(30_000);
  const nineAreFree = await statusesOf(10, send);

  expect(justBefore.status).toBe(429);
  expect(oneIsFree).toEqual([200, 429]);
  expect(nineAreFree).toEqual([...Array(9).fill(200), 429]);
});
