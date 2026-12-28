import { env, exports } from 'cloudflare:workers';
import { afterEach, expect, test, vi } from 'vitest';

const worker = exports.default;
const GAME = 'http://127.0.0.1:8766';

afterEach(() => {
  vi.useRealTimers();
});

const post = (connection: string, body: string) =>
  worker.fetch('http://worker/ranking', { method: 'POST', headers: { 'CF-Connecting-IP': connection, Origin: GAME }, body });

async function statusesOf(count: number, send: () => Promise<Response>): Promise<number[]> {
  const statuses: number[] = [];
  for (let sent = 0; sent < count; sent++) statuses.push((await send()).status);
  return statuses;
}

const storedScores = async () => (await env.DB.prepare('SELECT score FROM entries ORDER BY id').all<{ score: number }>()).results.map(({ score }) => score);

test('the eleventh entry a connection sends within a minute is refused, not stored, and the game can read why', async () => {
  const accepted = await statusesOf(10, () => post('203.0.113.1', '{"name":"ANA","score":100}'));

  const refused = await post('203.0.113.1', '{"name":"ANA","score":9900}');

  expect(accepted).toEqual(Array(10).fill(200));
  expect(refused.status).toBe(429);
  expect(await refused.json()).toEqual({ error: 'too many entries' });
  expect(refused.headers.get('Access-Control-Allow-Origin')).toBe(GAME);
  expect(await storedScores()).toEqual(Array(10).fill(100));
});

test('a connection at its limit does not hold back another connection', async () => {
  await statusesOf(10, () => post('203.0.113.1', '{"name":"ANA","score":100}'));

  const fromLimited = await post('203.0.113.1', '{"name":"ANA","score":100}');
  const fromAnother = await post('203.0.113.2', '{"name":"BIA","score":200}');

  expect([fromLimited.status, fromAnother.status]).toEqual([429, 200]);
  expect(await storedScores()).toEqual([...Array(10).fill(100), 200]);
});

test('invalid entries count towards the limit', async () => {
  const invalid = await statusesOf(10, () => post('203.0.113.1', '{'));

  const valid = await post('203.0.113.1', '{"name":"ANA","score":100}');

  expect(invalid).toEqual(Array(10).fill(400));
  expect(valid.status).toBe(429);
  expect(await storedScores()).toEqual([]);
});

test('a connection at its limit still reads the ranking, and reading never uses up the limit', async () => {
  const read = () => worker.fetch('http://worker/ranking', { headers: { 'CF-Connecting-IP': '203.0.113.1' } });

  const readings = await statusesOf(11, read);
  const accepted = await statusesOf(10, () => post('203.0.113.1', '{"name":"ANA","score":100}'));
  const refused = await post('203.0.113.1', '{"name":"ANA","score":100}');
  const listed = await read();

  expect(readings).toEqual(Array(11).fill(200));
  expect(accepted).toEqual(Array(10).fill(200));
  expect(refused.status).toBe(429);
  expect(await listed.json()).toHaveLength(10);
});

test('each accepted send stops counting one minute later, and refused sends do not extend the wait', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout'] });
  const send = () => post('203.0.113.1', '{"name":"ANA","score":100}');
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
