import { env, exports } from 'cloudflare:workers';
import { afterEach, expect, test, vi } from 'vitest';

import ranking from '../src/index.ts';
import { SESSION_TTL_MS } from '../src/session.ts';
import { postRanking, postSubmission, requestSeed, validReplay } from './submission-fixture.ts';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function issuedAt(timestamp: number) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(timestamp);
  return requestSeed();
}

test('POST /ranking/seeds returns five independent signed seeds without touching D1', async () => {
  await env.DB.exec('DROP TABLE pending_replays; DROP TABLE used_sessions; DROP TABLE entries');

  const response = await exports.default.fetch('http://worker/ranking/seeds', { method: 'POST' });
  const tickets = await response.json<{ seed: number; token: string }[]>();

  expect(response.status).toBe(200);
  expect(tickets).toHaveLength(5);
  expect(new Set(tickets.map((ticket) => ticket.token)).size).toBe(5);
  for (const { seed, token } of tickets) {
    expect(Number.isInteger(seed) && seed >= 0 && seed < 2147483647).toBe(true);
    const parts = token.split('.');
    expect(parts).toHaveLength(5);
    expect(parts[4]).toMatch(/^[0-9a-f]{64}$/);
  }
});

test('POST /ranking/seeds imports HMAC key as non-extractable', async () => {
  const spy = vi.spyOn(crypto.subtle, 'importKey');

  const response = await exports.default.fetch('http://worker/ranking/seeds', { method: 'POST' });

  expect(response.status).toBe(200);
  expect(spy).toHaveBeenCalled();
  expect(spy.mock.calls[0]?.[3]).toBe(false);
});

test('POST /ranking/seeds keeps generated seed below RANDOM_SEED_BOUND', async () => {
  vi.spyOn(crypto, 'getRandomValues').mockImplementation((array) => {
    (array as Uint32Array)[0] = 0xffffffff;
    return array;
  });

  const response = await exports.default.fetch('http://worker/ranking/seeds', { method: 'POST' });
  const tickets = await response.json<{ seed: number; token: string }[]>();

  expect(response.status).toBe(200);
  expect(tickets[0]!.seed).toBe(0xffffffff % 2147483647);
});

test.each([
  ['missing SESSION_SECRET', { SESSION_SECRET: '' }],
  ['missing RULES_VERSION', { RULES_VERSION: '' }],
])('POST /ranking/seeds fails closed when %s', async (_label, override) => {
  const response = await ranking.fetch(
    new Request('http://worker/ranking/seeds', { method: 'POST' }),
    { ...env, ...override },
  );

  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ error: 'storage_unavailable' });
});

test.each([
  ['missing token', undefined],
  ['numeric token', 123],
  ['four-part token', 'a.b.c.d'],
  ['six-part token', 'a.b.c.d.e.f'],
  ['wrong signature length', 'a.b.c.d.short'],
])('POST /ranking rejects %s', async (_label, token) => {
  const response = await postRanking(JSON.stringify({ name: 'ANA', score: 100, token, replay: validReplay(10) }));

  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: 'invalid_entry' });
});

test('POST /ranking rejects tampered signature or tampered payload', async () => {
  const { token } = await issuedAt(1_000_000);
  const parts = token.split('.');
  const flipped = `${parts[4]!.slice(0, -1)}${parts[4]!.endsWith('0') ? '1' : '0'}`;
  const tamperedSig = [...parts.slice(0, 4), flipped].join('.');
  const tamperedSeed = [parts[0], String(Number(parts[1]) + 1), ...parts.slice(2)].join('.');

  vi.setSystemTime(1_001_000);
  const badSig = await postSubmission({ name: 'ANA', score: 100, token: tamperedSig, replay: validReplay(10) });
  const badSeed = await postSubmission({ name: 'ANA', score: 100, token: tamperedSeed, replay: validReplay(10) });
  const extraPart = await postSubmission({ name: 'ANA', score: 100, token: `${token}.extra`, replay: validReplay(10) });

  expect(badSig.status).toBe(400);
  expect(await badSig.json()).toEqual({ error: 'invalid_entry' });
  expect(badSeed.status).toBe(400);
  expect(await badSeed.json()).toEqual({ error: 'invalid_entry' });
  expect(extraPart.status).toBe(400);
  expect(await extraPart.json()).toEqual({ error: 'invalid_entry' });
});

test('POST /ranking rejects token signed for an outdated rulesVersion', async () => {
  const stale = await ranking.fetch(
    new Request('http://worker/ranking/seeds', { method: 'POST' }),
    { ...env, RULES_VERSION: 'old-version' },
  );
  const [{ token }] = await stale.json<{ seed: number; token: string }[]>();

  const response = await postSubmission({ name: 'ANA', score: 100, token, replay: validReplay(10) });

  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: 'outdated_version' });
});

test('POST /ranking enforces 4-hour token TTL at the exact boundary', async () => {
  const start = 1_000_000;
  const expired = await issuedAt(start);
  const boundary = await issuedAt(start);

  vi.setSystemTime(start + SESSION_TTL_MS + 1);
  const refused = await postSubmission({ name: 'ANA', score: 100, token: expired.token, replay: validReplay(10) });

  vi.setSystemTime(start + SESSION_TTL_MS);
  const accepted = await postSubmission({ name: 'BIA', score: 100, token: boundary.token, replay: validReplay(10) });

  expect(refused.status).toBe(400);
  expect(await refused.json()).toEqual({ error: 'expired_session' });
  expect(accepted.status).toBe(200);
});

test('POST /ranking rejects reused sessionId even after entry deletion', async () => {
  const ticket = await issuedAt(1_000_000);
  vi.setSystemTime(1_001_000);
  const first = await postSubmission({ name: 'ANA', score: 100, token: ticket.token, replay: validReplay(10) });
  await env.DB.prepare('DELETE FROM entries').run();
  const second = await postSubmission({ name: 'ANA', score: 100, token: ticket.token, replay: validReplay(10) });

  expect(first.status).toBe(200);
  expect(second.status).toBe(400);
  expect(await second.json()).toEqual({ error: 'used_session' });
});

test('POST /ranking enforces 1 MB maximum body size at the exact boundary', async () => {
  const ticket = await issuedAt(1_000_000);
  vi.setSystemTime(1_001_000);
  const base = JSON.stringify({ name: 'ANA', score: 100, token: ticket.token, replay: validReplay(10) });
  const exact = `${base}${' '.repeat(1_048_576 - base.length)}`;
  const tooLarge = `${exact} `;

  const refused = await postRanking(tooLarge);
  const accepted = await postRanking(exact);

  expect(refused.status).toBe(413);
  expect(await refused.json()).toEqual({ error: 'payload_too_large' });
  expect(accepted.status).toBe(200);
});

test('POST /ranking enforces real-time elapsed guard at the exact boundary', async () => {
  const start = 1_000_000;
  const earlyTicket = await issuedAt(start);
  const exactTicket = await issuedAt(start);
  const steps = 100;
  const minElapsed = steps * 30 * 0.85;

  vi.setSystemTime(start + minElapsed - 1);
  const refused = await postSubmission({ name: 'ANA', score: 100, token: earlyTicket.token, replay: validReplay(steps) });

  vi.setSystemTime(start + minElapsed);
  const accepted = await postSubmission({ name: 'BIA', score: 100, token: exactTicket.token, replay: validReplay(steps) });

  expect(refused.status).toBe(400);
  expect(await refused.json()).toEqual({ error: 'invalid_entry' });
  expect(accepted.status).toBe(200);
});

test('POST /ranking enforces proportional score guard at the exact boundary', async () => {
  const steps = 100;
  const maxScore = 3000 + steps * 2;
  const first = await issuedAt(1_000_000);
  const second = await issuedAt(1_000_000);
  vi.setSystemTime(1_005_000);

  const refused = await postSubmission({ name: 'ANA', score: maxScore + 1, token: first.token, replay: validReplay(steps) });
  const accepted = await postSubmission({ name: 'BIA', score: maxScore, token: second.token, replay: validReplay(steps) });

  expect(refused.status).toBe(400);
  expect(await refused.json()).toEqual({ error: 'invalid_entry' });
  expect(accepted.status).toBe(200);
});

test.each([
  ['null replay', null],
  ['string replay', 'bad'],
  ['missing events', { steps: 10 }],
  ['zero steps', { steps: 0, events: [] }],
  ['steps above 30000', { steps: 30001, events: [] }],
  ['non-integer steps', { steps: 10.5, events: [] }],
  ['negative delta', { steps: 10, events: [-1, 3] }],
  ['non-integer delta', { steps: 10, events: [0.5, 3] }],
  ['cumulative delta exceeds steps', { steps: 10, events: [6, 3, 5, 3] }],
  ['kind 0', { steps: 10, events: [0, 0] }],
  ['kind 9', { steps: 10, events: [0, 9] }],
  ['non-integer kind', { steps: 10, events: [0, 1.5] }],
  ['missing kind', { steps: 10, events: [0] }],
  ['truncated drag event', { steps: 10, events: [0, 1, 50] }],
  ['drag tx below 0', { steps: 10, events: [0, 1, -0.001, 100] }],
  ['drag tx above 138', { steps: 10, events: [0, 1, 138.001, 100] }],
  ['drag ty below 30', { steps: 10, events: [0, 1, 50, 29.999] }],
  ['drag ty above 204', { steps: 10, events: [0, 1, 50, 204.001] }],
  ['drag coord as string', { steps: 10, events: [0, 1, '50', 100] }],
  ['truncated key event', { steps: 10, events: [0, 2, 0] }],
  ['key dir below 0', { steps: 10, events: [0, 2, -1, 1] }],
  ['key dir above 3', { steps: 10, events: [0, 2, 4, 1] }],
  ['key pressed below 0', { steps: 10, events: [0, 2, 0, -1] }],
  ['key pressed above 1', { steps: 10, events: [0, 2, 0, 2] }],
  ['non-integer key dir', { steps: 10, events: [0, 2, 1.5, 1] }],
])('POST /ranking rejects malformed replay: %s', async (_label, replay) => {
  const { token } = await issuedAt(1_000_000);
  vi.setSystemTime(2_000_000);

  const response = await postRanking(JSON.stringify({ name: 'ANA', score: 100, token, replay }));

  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: 'invalid_entry' });
});

test('POST /ranking accepts all event kinds 1..8 and preserves raw Double drag targets verbatim', async () => {
  const events = [
    0, 1, 0, 30,
    0, 1, 138, 204,
    1, 1, 69.123456789, 117.987654321,
    1, 2, 0, 1,
    0, 2, 3, 0,
    1, 3,
    1, 4,
    1, 5,
    1, 6,
    1, 7,
    3, 8,
  ];
  const { token } = await issuedAt(1_000_000);
  vi.setSystemTime(1_001_000);

  const response = await postSubmission({ name: 'ANA', score: 500, token, replay: { steps: 10, events } });
  const stored = await env.DB.prepare('SELECT steps, inputs_json FROM pending_replays').first<{ steps: number; inputs_json: string }>();

  expect(response.status).toBe(200);
  expect(stored).toEqual({ steps: 10, inputs_json: JSON.stringify({ steps: 10, events }) });
});

test('POST /ranking accepts steps 1 and 30000 at exact bounds', async () => {
  const one = await issuedAt(1_000_000);
  const max = await issuedAt(1_000_000);
  vi.setSystemTime(2_000_000);

  const resOne = await postSubmission({ name: 'A', score: 10, token: one.token, replay: validReplay(1) });
  const resMax = await postSubmission({ name: 'B', score: 10, token: max.token, replay: validReplay(30000) });

  expect([resOne.status, resMax.status]).toEqual([200, 200]);
});
