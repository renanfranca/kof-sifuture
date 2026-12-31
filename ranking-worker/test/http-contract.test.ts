import { env, exports } from 'cloudflare:workers';
import { afterEach, expect, test, vi } from 'vitest';

import ranking from '../src/index.ts';
import { requestSeed, validReplay } from './submission-fixture.ts';

const worker = exports.default;
const GAME = 'http://127.0.0.1:8766';
const allowHeaders = (response: Response) => [...response.headers.keys()].filter((name) => name.startsWith('access-control-'));

afterEach(() => {
  vi.useRealTimers();
});

test('an unknown path is not found', async () => {
  const response = await worker.fetch('http://worker/other');

  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ error: 'not_found' });
});

test.each(['PUT', 'DELETE'])('%s on /ranking is not allowed and the answer names the allowed methods', async (method) => {
  const response = await worker.fetch('http://worker/ranking', { method });

  expect(response.status).toBe(405);
  expect(response.headers.get('Allow')).toBe('GET, POST, OPTIONS');
  expect(await response.json()).toEqual({ error: 'method_not_allowed' });
});

test.each(['GET', 'PUT', 'DELETE'])('%s on /ranking/seeds is not allowed and names POST, OPTIONS', async (method) => {
  const response = await worker.fetch('http://worker/ranking/seeds', { method });

  expect(response.status).toBe(405);
  expect(response.headers.get('Allow')).toBe('POST, OPTIONS');
  expect(await response.json()).toEqual({ error: 'method_not_allowed' });
});

test('OPTIONS on /ranking and /ranking/seeds answer 204 with empty bodies', async () => {
  const rankingOptions = await worker.fetch('http://worker/ranking', { method: 'OPTIONS' });
  const seedsOptions = await worker.fetch('http://worker/ranking/seeds', { method: 'OPTIONS' });

  expect(rankingOptions.status).toBe(204);
  expect(await rankingOptions.text()).toBe('');
  expect(seedsOptions.status).toBe(204);
  expect(await seedsOptions.text()).toBe('');
});

test('preflights from the game allow expected methods and Content-Type', async () => {
  const rankingPreflight = await worker.fetch('http://worker/ranking', { method: 'OPTIONS', headers: { Origin: GAME } });
  const seedsPreflight = await worker.fetch('http://worker/ranking/seeds', { method: 'OPTIONS', headers: { Origin: GAME } });

  expect(rankingPreflight.headers.get('Access-Control-Allow-Origin')).toBe(GAME);
  expect(rankingPreflight.headers.get('Access-Control-Allow-Methods')).toBe('GET, POST, OPTIONS');
  expect(rankingPreflight.headers.get('Access-Control-Allow-Headers')).toBe('Content-Type');
  expect(rankingPreflight.headers.get('Vary')).toBe('Origin');
  expect(seedsPreflight.headers.get('Access-Control-Allow-Origin')).toBe(GAME);
  expect(seedsPreflight.headers.get('Access-Control-Allow-Methods')).toBe('POST, OPTIONS');
  expect(seedsPreflight.headers.get('Access-Control-Allow-Headers')).toBe('Content-Type');
  expect(seedsPreflight.headers.get('Vary')).toBe('Origin');
});

async function validBody(): Promise<string> {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(1_000_000);
  const { token } = await requestSeed();
  vi.setSystemTime(1_000_000 + 1000);
  return JSON.stringify({ name: 'ANA', score: 330, token, replay: validReplay(10) });
}

test('public responses allow the game origin and omit allow headers for other or missing origins', async () => {
  const requests: [string, string, number, () => Promise<RequestInit>][] = [
    ['GET /ranking', 'http://worker/ranking', 200, async () => ({})],
    ['accepted POST /ranking', 'http://worker/ranking', 200, async () => ({ method: 'POST', body: await validBody() })],
    ['refused POST /ranking', 'http://worker/ranking', 400, async () => ({ method: 'POST', body: '{' })],
    ['OPTIONS /ranking', 'http://worker/ranking', 204, async () => ({ method: 'OPTIONS' })],
    ['POST /ranking/seeds', 'http://worker/ranking/seeds', 200, async () => ({ method: 'POST' })],
    ['OPTIONS /ranking/seeds', 'http://worker/ranking/seeds', 204, async () => ({ method: 'OPTIONS' })],
  ];

  for (const [_label, url, status, init] of requests) {
    const fromGame = await worker.fetch(url, { ...(await init()), headers: { Origin: GAME } });
    const fromAnother = await worker.fetch(url, { ...(await init()), headers: { Origin: 'http://evil.example' } });
    const fromNone = await worker.fetch(url, await init());

    expect(fromGame.status).toBe(status);
    expect(fromGame.headers.get('Access-Control-Allow-Origin')).toBe(GAME);
    expect(fromGame.headers.get('Vary')).toBe('Origin');
    expect([fromAnother.status, fromNone.status]).toEqual([status, status]);
    expect([allowHeaders(fromAnother), allowHeaders(fromNone)]).toEqual([[], []]);
    expect(fromAnother.headers.get('Vary')).toBe('Origin');
  }
});

test('the game can read that the storage is unavailable', async () => {
  await env.DB.exec('DROP TABLE pending_replays; DROP TABLE entries');

  const response = await worker.fetch('http://worker/ranking', { headers: { Origin: GAME } });

  expect(response.status).toBe(500);
  expect(response.headers.get('Access-Control-Allow-Origin')).toBe(GAME);
});

test('the allowed origin is the configured one, not a fixed address', async () => {
  const configured = { ...env, GAME_ORIGIN: 'https://game.example' };
  const preflightFrom = (origin: string) =>
    ranking.fetch(new Request('http://worker/ranking', { method: 'OPTIONS', headers: { Origin: origin } }), configured);

  const fromConfigured = await preflightFrom('https://game.example');
  const fromDefault = await preflightFrom(GAME);

  expect(fromConfigured.headers.get('Access-Control-Allow-Origin')).toBe('https://game.example');
  expect(allowHeaders(fromDefault)).toEqual([]);
});

test('private verifier routes never emit CORS allow headers even for the game origin', async () => {
  const auth = { Origin: GAME, Authorization: `Bearer ${env.VERIFIER_TOKEN}` };
  const pending = await worker.fetch('http://worker/ranking/pending', { headers: auth });
  const pendingDenied = await worker.fetch('http://worker/ranking/pending', { headers: { Origin: GAME } });
  const verdict = await worker.fetch('http://worker/ranking/verdict', {
    method: 'POST',
    headers: auth,
    body: JSON.stringify({ entryId: 1, verdict: 'valid' }),
  });
  const pendingWrongMethod = await worker.fetch('http://worker/ranking/pending', { method: 'POST', headers: auth });
  const verdictWrongMethod = await worker.fetch('http://worker/ranking/verdict', { method: 'GET', headers: auth });

  expect(pending.status).toBe(200);
  expect(pendingDenied.status).toBe(401);
  expect(verdict.status).toBe(200);
  expect(pendingWrongMethod.status).toBe(405);
  expect(pendingWrongMethod.headers.get('Allow')).toBe('GET');
  expect(await pendingWrongMethod.json()).toEqual({ error: 'method_not_allowed' });
  expect(verdictWrongMethod.status).toBe(405);
  expect(verdictWrongMethod.headers.get('Allow')).toBe('POST');
  expect(await verdictWrongMethod.json()).toEqual({ error: 'method_not_allowed' });
  for (const response of [pending, pendingDenied, verdict, pendingWrongMethod, verdictWrongMethod]) {
    expect(allowHeaders(response)).toEqual([]);
  }
});
