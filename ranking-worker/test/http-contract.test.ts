import { env, exports } from 'cloudflare:workers';
import { expect, test } from 'vitest';

import ranking from '../src/index.ts';

const worker = exports.default;

test('a path other than /ranking is not found', async () => {
  const response = await worker.fetch('http://worker/other');

  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ error: 'not found' });
});

test.each(['PUT', 'DELETE'])('%s on /ranking is not allowed and the answer names the allowed methods', async (method) => {
  const response = await worker.fetch('http://worker/ranking', { method });

  expect(response.status).toBe(405);
  expect(response.headers.get('Allow')).toBe('GET, POST, OPTIONS');
  expect(await response.json()).toEqual({ error: 'method not allowed' });
});

test('OPTIONS on /ranking answers 204 with an empty body', async () => {
  const response = await worker.fetch('http://worker/ranking', { method: 'OPTIONS' });

  expect(response.status).toBe(204);
  expect(await response.text()).toBe('');
});

const GAME = 'http://127.0.0.1:8766';

test('a preflight from the game is allowed to send every method and a Content-Type', async () => {
  const response = await worker.fetch('http://worker/ranking', { method: 'OPTIONS', headers: { Origin: GAME } });

  expect(response.headers.get('Access-Control-Allow-Origin')).toBe(GAME);
  expect(response.headers.get('Access-Control-Allow-Methods')).toBe('GET, POST, OPTIONS');
  expect(response.headers.get('Access-Control-Allow-Headers')).toBe('Content-Type');
  expect(response.headers.get('Vary')).toBe('Origin');
});

const allowHeaders = (response: Response) => [...response.headers.keys()].filter((name) => name.startsWith('access-control-'));

const requests: [string, number, RequestInit][] = [
  ['GET', 200, {}],
  ['an accepted POST', 200, { method: 'POST', body: '{"name":"ANA","score":3300}' }],
  ['a refused POST', 400, { method: 'POST', body: '{' }],
  ['OPTIONS', 204, { method: 'OPTIONS' }],
];

test.each(requests)('%s answers %i allowing the game to read it', async (_request, status, init) => {
  const response = await worker.fetch('http://worker/ranking', { ...init, headers: { Origin: GAME } });

  expect(response.status).toBe(status);
  expect(response.headers.get('Access-Control-Allow-Origin')).toBe(GAME);
  expect(response.headers.get('Vary')).toBe('Origin');
});

test.each(requests)('%s answers %i without any allow header to another origin or to no origin', async (_request, status, init) => {
  const fromAnother = await worker.fetch('http://worker/ranking', { ...init, headers: { Origin: 'http://evil.example' } });
  const fromNone = await worker.fetch('http://worker/ranking', init);

  expect([fromAnother.status, fromNone.status]).toEqual([status, status]);
  expect([allowHeaders(fromAnother), allowHeaders(fromNone)]).toEqual([[], []]);
  expect(fromAnother.headers.get('Vary')).toBe('Origin');
});

test('the game can read that the storage is unavailable', async () => {
  await env.DB.exec('DROP TABLE entries');

  const response = await worker.fetch('http://worker/ranking', { headers: { Origin: GAME } });

  expect(response.status).toBe(500);
  expect(response.headers.get('Access-Control-Allow-Origin')).toBe(GAME);
});

test('the allowed origin is the configured one, not a fixed address', async () => {
  const configured = { ...env, GAME_ORIGIN: 'https://game.example' };
  const preflightFrom = (origin: string) => ranking.fetch(new Request('http://worker/ranking', { method: 'OPTIONS', headers: { Origin: origin } }), configured);

  const fromConfigured = await preflightFrom('https://game.example');
  const fromDefault = await preflightFrom(GAME);

  expect(fromConfigured.headers.get('Access-Control-Allow-Origin')).toBe('https://game.example');
  expect(allowHeaders(fromDefault)).toEqual([]);
});
