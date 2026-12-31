import { env, exports } from 'cloudflare:workers';
import { afterEach, expect, test, vi } from 'vitest';

import ranking from '../src/index.ts';
import { postSubmission, requestSeed, validReplay } from './submission-fixture.ts';

const AUTH = { Authorization: `Bearer ${env.VERIFIER_TOKEN}` };

afterEach(() => {
  vi.useRealTimers();
});

async function submit(name: string, score: number, ip = '203.0.113.1'): Promise<string> {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(1_000_000);
  const { token } = await requestSeed();
  vi.setSystemTime(1_001_000);
  const response = await postSubmission(
    { name, score, token, replay: validReplay(10) },
    { 'CF-Connecting-IP': ip },
  );
  if (response.status !== 200) throw new Error(`unexpected submit status ${response.status}`);
  return token;
}

test.each([
  ['missing header', undefined],
  ['wrong token', { Authorization: 'Bearer wrong-token' }],
  ['wrong scheme', { Authorization: `Basic ${env.VERIFIER_TOKEN}` }],
  ['shorter token', { Authorization: 'Bearer short' }],
])('private routes reject %s with 401', async (_label, headers) => {
  const pending = await exports.default.fetch('http://worker/ranking/pending', { headers });
  const verdict = await exports.default.fetch('http://worker/ranking/verdict', {
    method: 'POST',
    headers,
    body: JSON.stringify({ entryId: 1, verdict: 'valid' }),
  });

  expect(pending.status).toBe(401);
  expect(await pending.json()).toEqual({ error: 'unauthorized' });
  expect(verdict.status).toBe(401);
  expect(await verdict.json()).toEqual({ error: 'unauthorized' });
});

test('private routes fail closed when VERIFIER_TOKEN is empty', async () => {
  const pending = await ranking.fetch(
    new Request('http://worker/ranking/pending', { headers: { Authorization: 'Bearer ' } }),
    { ...env, VERIFIER_TOKEN: '' },
  );
  const verdict = await ranking.fetch(
    new Request('http://worker/ranking/verdict', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' },
      body: JSON.stringify({ entryId: 1, verdict: 'valid' }),
    }),
    { ...env, VERIFIER_TOKEN: '' },
  );

  expect(pending.status).toBe(500);
  expect(await pending.json()).toEqual({ error: 'storage_unavailable' });
  expect(verdict.status).toBe(500);
  expect(await verdict.json()).toEqual({ error: 'storage_unavailable' });
});

test('GET /ranking/pending returns at most 10 oldest pending replays with metadata', async () => {
  for (let index = 1; index <= 12; index++) {
    await submit(`P${index}`, 100 + index, `203.0.113.${index}`);
  }

  const response = await exports.default.fetch('http://worker/ranking/pending', { headers: AUTH });
  const rows = await response.json<{ entryId: number; name: string; declaredScore: number; steps: number; rulesVersion: string }[]>();

  expect(response.status).toBe(200);
  expect(rows).toHaveLength(10);
  expect(rows[0]!.name).toBe('P1');
  expect(rows[9]!.name).toBe('P10');
  expect(rows[0]!.declaredScore).toBe(101);
  expect(rows[0]!.steps).toBe(10);
  expect(rows[0]!.rulesVersion).toBe(env.RULES_VERSION);
});

test('GET /ranking/pending answers 500 when storage is unavailable', async () => {
  await env.DB.exec('DROP TABLE pending_replays');

  const response = await exports.default.fetch('http://worker/ranking/pending', { headers: AUTH });

  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ error: 'storage_unavailable' });
});

test.each([
  ['invalid JSON', '{'],
  ['missing entryId', JSON.stringify({ verdict: 'valid' })],
  ['zero entryId', JSON.stringify({ entryId: 0, verdict: 'valid' })],
  ['non-integer entryId', JSON.stringify({ entryId: 1.5, verdict: 'valid' })],
  ['invalid verdict', JSON.stringify({ entryId: 1, verdict: 'unknown' })],
])('POST /ranking/verdict rejects %s', async (_label, body) => {
  const response = await exports.default.fetch('http://worker/ranking/verdict', {
    method: 'POST',
    headers: AUTH,
    body,
  });

  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: 'invalid_verdict' });
});

test('valid verdict removes pending_replays row while keeping entries and used_sessions', async () => {
  await submit('ANA', 500);
  const [{ entryId }] = await (await exports.default.fetch('http://worker/ranking/pending', { headers: AUTH })).json<{ entryId: number }[]>();

  const response = await exports.default.fetch('http://worker/ranking/verdict', {
    method: 'POST',
    headers: AUTH,
    body: JSON.stringify({ entryId, verdict: 'valid' }),
  });

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ok: true });
  expect((await env.DB.prepare('SELECT COUNT(*) AS count FROM pending_replays').first<{ count: number }>())?.count).toBe(0);
  expect((await env.DB.prepare('SELECT COUNT(*) AS count FROM entries').first<{ count: number }>())?.count).toBe(1);
  expect((await env.DB.prepare('SELECT COUNT(*) AS count FROM used_sessions').first<{ count: number }>())?.count).toBe(1);
});

test('invalid verdict deletes entry, cascades pending_replays, and keeps sessionId blocked', async () => {
  const token = await submit('CHEATER', 900);
  const [{ entryId }] = await (await exports.default.fetch('http://worker/ranking/pending', { headers: AUTH })).json<{ entryId: number }[]>();

  const verdict = await exports.default.fetch('http://worker/ranking/verdict', {
    method: 'POST',
    headers: AUTH,
    body: JSON.stringify({ entryId, verdict: 'invalid' }),
  });
  const replayAttempt = await postSubmission({ name: 'CHEATER', score: 900, token, replay: validReplay(10) });

  expect(verdict.status).toBe(200);
  expect(await verdict.json()).toEqual({ ok: true });
  expect((await env.DB.prepare('SELECT COUNT(*) AS count FROM entries').first<{ count: number }>())?.count).toBe(0);
  expect((await env.DB.prepare('SELECT COUNT(*) AS count FROM pending_replays').first<{ count: number }>())?.count).toBe(0);
  expect((await env.DB.prepare('SELECT COUNT(*) AS count FROM used_sessions').first<{ count: number }>())?.count).toBe(1);
  expect(replayAttempt.status).toBe(400);
  expect(await replayAttempt.json()).toEqual({ error: 'used_session' });
});

test('POST /ranking/verdict answers 500 when storage is unavailable', async () => {
  await env.DB.exec('DROP TABLE pending_replays');

  const response = await exports.default.fetch('http://worker/ranking/verdict', {
    method: 'POST',
    headers: AUTH,
    body: JSON.stringify({ entryId: 1, verdict: 'valid' }),
  });

  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ error: 'storage_unavailable' });
});
