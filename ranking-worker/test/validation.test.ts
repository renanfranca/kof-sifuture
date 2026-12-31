import { env } from 'cloudflare:workers';
import { afterEach, expect, test, vi } from 'vitest';

import { acceptedEntry, parseObject } from '../src/entry.ts';
import cases from '../validation-cases.json';
import { postRanking, requestSeed, validReplay } from './submission-fixture.ts';

afterEach(() => {
  vi.useRealTimers();
});

const storedEntries = async () => (await env.DB.prepare('SELECT name, score FROM entries').all()).results;

async function bodyWithTicket(body: string, steps = 10): Promise<string> {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(1_000_000);
  const { token } = await requestSeed();
  vi.setSystemTime(1_000_000 + Math.max(1_000, steps * 30));
  const parsed = parseObject(body);
  if (!parsed) return body;
  return JSON.stringify({ ...parsed, token, replay: validReplay(steps) });
}

test('parseObject accepts only plain JSON objects', () => {
  expect(parseObject('{"a":1}')).toEqual({ a: 1 });
  expect(parseObject('[]')).toBeUndefined();
  expect(parseObject('null')).toBeUndefined();
  expect(parseObject('"text"')).toBeUndefined();
  expect(parseObject('{')).toBeUndefined();
});

test.each(cases.filter((shared) => shared.accepted))(
  'entry parser accepts shared case: $description',
  ({ body, storedName, storedScore }) => {
    expect(acceptedEntry(parseObject(body) ?? {})).toEqual({ name: storedName, score: storedScore });
  },
);

test.each(cases.filter((shared) => !shared.accepted))(
  'entry parser refuses shared case: $description',
  ({ body }) => {
    expect(acceptedEntry(parseObject(body) ?? {})).toBeUndefined();
  },
);

test.each(cases.filter((shared) => shared.accepted && shared.storedScore <= 63000))(
  'POST /ranking accepts and stores shared case: $description',
  async ({ body, storedName, storedScore }) => {
    const response = await postRanking(await bodyWithTicket(body, 30000), { 'Content-Type': 'text/plain' });

    expect(response.status).toBe(200);
    expect(await storedEntries()).toEqual([{ name: storedName, score: storedScore }]);
  },
);

test('POST /ranking refuses score 999999 under the proportional score guard', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(1_000_000);
  const { token } = await requestSeed();
  vi.setSystemTime(2_000_000);
  const response = await postRanking(JSON.stringify({ name: 'ANA', score: 999999, token, replay: validReplay(30000) }));

  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: 'invalid_entry' });
  expect(await storedEntries()).toEqual([]);
});

test.each(cases.filter((shared) => !shared.accepted))(
  'POST /ranking refuses and does not store shared case: $description',
  async ({ body }) => {
    const response = await postRanking(await bodyWithTicket(body), { 'Content-Type': 'text/plain' });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'invalid_entry' });
    expect(await storedEntries()).toEqual([]);
  },
);

test.each([
  ['text/plain', { 'Content-Type': 'text/plain' }],
  ['application/json', { 'Content-Type': 'application/json' }],
  ['no Content-Type', undefined],
])('the body is read as JSON with %s', async (_kind, headers) => {
  const payload = new TextEncoder().encode(await bodyWithTicket('{"name":"ANA","score":3000}'));

  const response = await postRanking(new TextDecoder().decode(payload), headers);

  expect(response.status).toBe(200);
  expect(await storedEntries()).toEqual([{ name: 'ANA', score: 3000 }]);
});
