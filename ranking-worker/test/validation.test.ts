import { env, exports } from 'cloudflare:workers';
import { expect, test } from 'vitest';

import cases from '../validation-cases.json';

const post = (body: string) => exports.default.fetch('http://worker/ranking', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body });
const storedEntries = async () => (await env.DB.prepare('SELECT name, username, score FROM entries').all()).results;

test.each(cases.filter((shared) => shared.accepted))('accepted and stored: $description', async ({ body, storedName, storedUsername, storedScore }) => {
  const response = await post(body);

  expect(response.status).toBe(200);
  expect(await storedEntries()).toEqual([{ name: storedName, username: storedUsername, score: storedScore }]);
});

test.each(cases.filter((shared) => !shared.accepted))('refused and not stored: $description', async ({ body }) => {
  const response = await post(body);

  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: 'invalid entry' });
  expect(await storedEntries()).toEqual([]);
});

test.each([
  ['text/plain', { 'Content-Type': 'text/plain' }],
  ['application/json', { 'Content-Type': 'application/json' }],
  ['no Content-Type', undefined],
])('the body is read as JSON with %s', async (_kind, headers) => {
  const body = new TextEncoder().encode('{"name":"ANA","score":3300}');

  const response = await exports.default.fetch('http://worker/ranking', { method: 'POST', headers, body });

  expect(response.status).toBe(200);
  expect(await storedEntries()).toEqual([{ name: 'ANA', username: '', score: 3300 }]);
});
